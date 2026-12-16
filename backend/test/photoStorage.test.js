import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { loadEnv } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import {
  MAX_PHOTO_BYTES,
  PROFILE_PHOTO_BUCKET,
  SIGNED_URL_EXPIRES_IN,
  detectImageSignature,
  validateUploadedPhotoBuffer,
  parseStoragePhotoRef,
  isSupabaseSignedUrl,
  resolveProfilePhotoUrlsBatch,
} from "../src/services/photoStorage.js";

const USER_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FILE_UUID_1 = "11111111-1111-4111-8111-111111111111";
const FILE_UUID_2 = "22222222-2222-4222-8222-222222222222";
const FILE_UUID_MISSING = "99999999-9999-4999-8999-999999999999";
const RESUME_UUID_1 = "33333333-3333-4333-8333-333333333333";

const TOKEN_TO_USER = {
  "token-user-a": { id: USER_A_ID, email: "a@example.com", role: "authenticated" },
  "token-user-b": { id: USER_B_ID, email: "b@example.com", role: "authenticated" },
};

const VALID_PNG_BUF = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const VALID_JPEG_BUF = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const VALID_WEBP_BUF = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BUF.toString("base64")}`;

const TEST_CONFIG = loadEnv({
  NODE_ENV: "test",
  PORT: "4000",
  CORS_ORIGIN: "http://localhost:5173",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "test-anon-key",
  GEMINI_API_KEY: "test-gemini-key",
  GEMINI_MODEL: "gemini-2.5-flash",
  JSON_BODY_LIMIT: "1mb",
  RESUME_JSON_BODY_LIMIT: "4mb",
  RATE_LIMIT_WINDOW_MS: "60000",
  RATE_LIMIT_MAX: "200",
  AI_RATE_LIMIT_WINDOW_MS: "60000",
  AI_RATE_LIMIT_MAX: "50",
});

/**
 * In-memory fake Supabase client simulating BOTH PostgreSQL RLS (`resumes`)
 * and private Storage RLS (`storage.objects` SELECT + INSERT only; tracks `.remove()` calls).
 */
function createFakeSupabase({ initialResumes = [], initialObjects = {} } = {}) {
  const resumes = [...initialResumes];
  const objects = new Map(Object.entries(initialObjects));
  const uploadCalls = [];
  const signCalls = [];
  const batchSignCalls = [];
  const removeCalls = [];
  let seq = 1;
  let forceUploadError = null;
  let forceSignError = false;
  let nextSignOutcome = null;

  function makeClientForToken(token) {
    const actor = TOKEN_TO_USER[token];
    if (!actor) throw new Error("Unexpected unauthenticated token");

    return {
      storage: {
        from(bucketName) {
          return {
            async upload(path, buffer, options) {
              uploadCalls.push({ bucketName, path, size: buffer.length, options, actorId: actor.id });
              if (forceUploadError) {
                const err = forceUploadError;
                forceUploadError = null;
                return { data: null, error: err };
              }
              // Simulate Storage INSERT RLS: first folder segment must equal actor.id
              if (!path.startsWith(`${actor.id}/`)) {
                return { data: null, error: { statusCode: 403, message: "RLS violation" } };
              }
              if (options?.upsert === false && objects.has(path)) {
                return { data: null, error: { statusCode: 409, message: "Already exists" } };
              }
              objects.set(path, { buffer, contentType: options?.contentType });
              return { data: { path }, error: null };
            },

            async createSignedUrl(path, expiresIn) {
              signCalls.push({ bucketName, path, expiresIn, actorId: actor.id });
              if (nextSignOutcome) {
                const outcome = nextSignOutcome;
                nextSignOutcome = null;
                if (outcome.throwError) throw outcome.throwError;
                return { data: null, error: outcome.returnError };
              }
              if (forceSignError) {
                return { data: null, error: { status: 503, statusCode: "503", message: "Signing unavailable" } };
              }
              // Simulate Storage SELECT RLS
              if (!path.startsWith(`${actor.id}/`) || !objects.has(path)) {
                return { data: null, error: { status: 400, statusCode: "404", code: "NoSuchKey", message: "Object not found" } };
              }
              return {
                data: {
                  signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucketName}/${path}?token=sig-${seq++}`,
                },
                error: null,
              };
            },

            async createSignedUrls(paths, expiresIn) {
              batchSignCalls.push({ bucketName, paths: [...paths], expiresIn, actorId: actor.id });
              if (forceSignError) {
                return { data: null, error: { message: "Batch signing unavailable" } };
              }
              const data = paths.map((path) => {
                if (!path.startsWith(`${actor.id}/`) || !objects.has(path)) {
                  return { path, signedUrl: null, error: "Object not found" };
                }
                return {
                  path,
                  signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucketName}/${path}?token=batch-${seq++}`,
                  error: null,
                };
              });
              return { data, error: null };
            },

            async remove(paths) {
              removeCalls.push({ bucketName, paths, actorId: actor.id });
              return { data: [], error: null };
            },
          };
        },
      },

      from(table) {
        if (table !== "resumes") throw new Error(`Unexpected table: ${table}`);
        const state = { op: null, payload: null, filters: [], mode: "many" };
        const exec = async () => {
          const matchesAll = (row) =>
            row.user_id === actor.id &&
            state.filters.every(([col, val]) => String(row[col]) === String(val));

          if (state.op === "select") {
            const result = resumes.filter(matchesAll);
            if (state.mode === "maybeSingle") return { data: result[0] ?? null, error: null };
            return { data: result, error: null };
          }
          if (state.op === "insert") {
            const created = {
              id: `44444444-4444-4444-8444-${String(seq++).padStart(12, "0")}`,
              created_at: new Date().toISOString(),
              ...state.payload,
            };
            resumes.push(created);
            return { data: created, error: null };
          }
          if (state.op === "update") {
            const idx = resumes.findIndex(matchesAll);
            if (idx === -1) return { data: null, error: null };
            resumes[idx] = { ...resumes[idx], ...state.payload };
            return { data: resumes[idx], error: null };
          }
          if (state.op === "delete") {
            const idx = resumes.findIndex(matchesAll);
            if (idx === -1) return { data: null, error: null };
            const [removed] = resumes.splice(idx, 1);
            return { data: { id: removed.id }, error: null };
          }
          return { data: null, error: null };
        };

        const builder = {
          select() {
            if (!state.op) state.op = "select";
            return builder;
          },
          insert(payload) {
            state.op = "insert";
            state.payload = payload;
            return builder;
          },
          update(payload) {
            state.op = "update";
            state.payload = payload;
            return builder;
          },
          delete() {
            state.op = "delete";
            return builder;
          },
          eq(col, val) {
            state.filters.push([col, val]);
            return builder;
          },
          order() {
            return builder;
          },
          maybeSingle() {
            state.mode = "maybeSingle";
            return exec();
          },
          single() {
            state.mode = "single";
            return exec();
          },
          then(resolve, reject) {
            return exec().then(resolve, reject);
          },
        };
        return builder;
      },
    };
  }

  return {
    resumes,
    objects,
    uploadCalls,
    signCalls,
    batchSignCalls,
    removeCalls,
    failNextUpload(err) {
      forceUploadError = err;
    },
    setForceSignError(val) {
      forceSignError = val;
    },
    failNextSign(outcome) {
      nextSignOutcome = outcome;
    },
    createUserClient: vi.fn((token) => makeClientForToken(token)),
  };
}

function buildPhotoTestApp(fakeOpts = {}) {
  const fake = createFakeSupabase(fakeOpts);
  const app = createApp({
    config: TEST_CONFIG,
    verifyAccessToken: vi.fn(async (token) => {
      const user = TOKEN_TO_USER[token];
      return user ? { user, error: null } : { user: null, error: new Error("Invalid JWT") };
    }),
    createUserClient: fake.createUserClient,
    geminiClient: { generateText: vi.fn(), generateJson: vi.fn() },
  });
  return { app, fake };
}

describe("photoStorage unit helpers (mocked)", () => {
  it("detects PNG, JPEG, and WebP signatures and rejects non-image bytes", () => {
    expect(detectImageSignature(VALID_PNG_BUF)).toEqual({
      subtype: "png",
      contentType: "image/png",
      ext: "png",
    });
    expect(detectImageSignature(VALID_JPEG_BUF)).toEqual({
      subtype: "jpeg",
      contentType: "image/jpeg",
      ext: "jpg",
    });
    expect(detectImageSignature(VALID_WEBP_BUF)).toEqual({
      subtype: "webp",
      contentType: "image/webp",
      ext: "webp",
    });
    expect(detectImageSignature(Buffer.from("<svg></svg>"))).toBeNull();
    expect(detectImageSignature(Buffer.from("plain text"))).toBeNull();
  });

  it("validates MIME consistency and rejects oversized or empty buffers", () => {
    expect(validateUploadedPhotoBuffer(VALID_PNG_BUF, "image/png").ext).toBe("png");
    expect(() => validateUploadedPhotoBuffer(VALID_PNG_BUF, "image/jpeg")).toThrow(
      /signature does not match/i
    );
    expect(() => validateUploadedPhotoBuffer(Buffer.alloc(0), "image/png")).toThrow(/empty/i);
    expect(() =>
      validateUploadedPhotoBuffer(Buffer.alloc(MAX_PHOTO_BYTES + 1, 0x00), "image/png")
    ).toThrow(/2 MB/i);
  });

  it("parses valid Storage refs strictly and rejects path traversal or temporary signed URLs", () => {
    const validRef = `storage:resume-photos/${USER_A_ID}/${FILE_UUID_1}.png`;
    expect(parseStoragePhotoRef(validRef)).toEqual({
      bucket: PROFILE_PHOTO_BUCKET,
      userId: USER_A_ID,
      fileId: FILE_UUID_1,
      ext: "png",
      objectPath: `${USER_A_ID}/${FILE_UUID_1}.png`,
      ref: validRef,
    });

    expect(parseStoragePhotoRef(`storage:resume-photos/${USER_A_ID}/../${USER_B_ID}/${FILE_UUID_1}.png`)).toBeNull();
    expect(parseStoragePhotoRef(`storage:resume-photos/${USER_A_ID}/${FILE_UUID_1}.svg`)).toBeNull();
    expect(parseStoragePhotoRef(`storage:other-bucket/${USER_A_ID}/${FILE_UUID_1}.png`)).toBeNull();
    expect(
      isSupabaseSignedUrl(
        `https://example.supabase.co/storage/v1/object/sign/resume-photos/${USER_A_ID}/${FILE_UUID_1}.png?token=abc`
      )
    ).toBe(true);
  });

  it("deduplicates paths, enforces bounded batching, and degrades gracefully on partial failures", async () => {
    const path1 = `${USER_A_ID}/${FILE_UUID_1}.png`;
    const path2 = `${USER_A_ID}/${FILE_UUID_2}.jpg`;
    const missingPath = `${USER_A_ID}/${FILE_UUID_MISSING}.webp`;

    const fake = createFakeSupabase({
      initialObjects: {
        [path1]: { buffer: VALID_PNG_BUF, contentType: "image/png" },
        [path2]: { buffer: VALID_JPEG_BUF, contentType: "image/jpeg" },
      },
    });
    const supabase = fake.createUserClient("token-user-a");

    const rows = [
      { id: "r1", profile_photo: `storage:resume-photos/${path1}` },
      { id: "r2", profile_photo: `storage:resume-photos/${path1}` }, // duplicate ref
      { id: "r3", profile_photo: `storage:resume-photos/${path2}` },
      { id: "r4", profile_photo: `storage:resume-photos/${missingPath}` }, // missing object
      { id: "r5", profile_photo: VALID_PNG_DATA_URL }, // legacy Base64
      { id: "r6", profile_photo: "https://cdn.example.com/avatar.jpg" }, // external HTTPS
      { id: "r7", profile_photo: null },
    ];

    // Force bounded batch size of 2 across 3 unique paths -> 2 batch calls ([path1, path2], [missingPath])
    const enriched = await resolveProfilePhotoUrlsBatch(supabase, rows, USER_A_ID, { batchSize: 2 });

    expect(fake.batchSignCalls).toHaveLength(2);
    expect(fake.batchSignCalls[0].paths).toEqual([path1, path2]);
    expect(fake.batchSignCalls[1].paths).toEqual([missingPath]);

    expect(enriched[0].profile_photo_url).toContain(`/sign/resume-photos/${path1}`);
    expect(enriched[1].profile_photo_url).toBe(enriched[0].profile_photo_url);
    expect(enriched[2].profile_photo_url).toContain(`/sign/resume-photos/${path2}`);
    expect(enriched[3].profile_photo_url).toBeNull(); // missing object degrades gracefully
    expect(enriched[4].profile_photo_url).toBe(VALID_PNG_DATA_URL);
    expect(enriched[5].profile_photo_url).toBe("https://cdn.example.com/avatar.jpg");
    expect(enriched[6].profile_photo_url).toBeNull();
  });
});

describe("Profile photo Storage endpoints & resume integration (mocked)", () => {
  it("uploads valid PNG, JPEG, and WebP files with upsert:false under {user_id}/{uuid}.{ext}", async () => {
    const { app, fake } = buildPhotoTestApp();

    const cases = [
      { buf: VALID_PNG_BUF, name: "avatar.png", mime: "image/png", ext: "png" },
      { buf: VALID_JPEG_BUF, name: "avatar.jpeg", mime: "image/jpeg", ext: "jpg" },
      { buf: VALID_WEBP_BUF, name: "avatar.webp", mime: "image/webp", ext: "webp" },
    ];

    for (const c of cases) {
      const res = await request(app)
        .post("/api/resumes/profile-photo")
        .set("Authorization", "Bearer token-user-a")
        .attach("file", c.buf, { filename: c.name, contentType: c.mime });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.profile_photo).toMatch(
        new RegExp(`^storage:resume-photos/${USER_A_ID}/[0-9a-f-]{36}\\.${c.ext}$`)
      );
      expect(res.body.data.profile_photo_url).toContain("/storage/v1/object/sign/resume-photos/");
      expect(res.body.data.expires_in).toBe(SIGNED_URL_EXPIRES_IN);
    }

    expect(fake.uploadCalls).toHaveLength(3);
    for (const call of fake.uploadCalls) {
      expect(call.bucketName).toBe(PROFILE_PHOTO_BUCKET);
      expect(call.path.startsWith(`${USER_A_ID}/`)).toBe(true);
      expect(call.options.upsert).toBe(false);
    }
  });

  it("rejects invalid signatures, MIME mismatches, oversized files, missing file, and invalid JWTs", async () => {
    const { app, fake } = buildPhotoTestApp();

    // Missing / invalid JWT
    expect((await request(app).post("/api/resumes/profile-photo")).status).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/resumes/profile-photo")
          .set("Authorization", "Bearer bad-token")
      ).status
    ).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/resumes/profile-photo/signed-url")
          .send({ profile_photo: `storage:resume-photos/${USER_A_ID}/${FILE_UUID_1}.png` })
      ).status
    ).toBe(401);

    // Missing file
    const missingFile = await request(app)
      .post("/api/resumes/profile-photo")
      .set("Authorization", "Bearer token-user-a");
    expect(missingFile.status).toBe(400);
    expect(missingFile.body.error.code).toBe("PHOTO_MISSING");

    // Plain text masquerading as PNG
    const fakePng = await request(app)
      .post("/api/resumes/profile-photo")
      .set("Authorization", "Bearer token-user-a")
      .attach("file", Buffer.from("not an image"), { filename: "x.png", contentType: "image/png" });
    expect(fakePng.status).toBe(415);

    // PNG bytes with JPEG MIME mismatch
    const mimeMismatch = await request(app)
      .post("/api/resumes/profile-photo")
      .set("Authorization", "Bearer token-user-a")
      .attach("file", VALID_PNG_BUF, { filename: "x.jpg", contentType: "image/jpeg" });
    expect(mimeMismatch.status).toBe(400);
    expect(mimeMismatch.body.error.code).toBe("INVALID_PHOTO_SIGNATURE");

    // Oversized (> 2 MB)
    const oversized = Buffer.concat([VALID_PNG_BUF, Buffer.alloc(MAX_PHOTO_BYTES + 10)]);
    const tooLarge = await request(app)
      .post("/api/resumes/profile-photo")
      .set("Authorization", "Bearer token-user-a")
      .attach("file", oversized, { filename: "huge.png", contentType: "image/png" });
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.error.code).toBe("PHOTO_TOO_LARGE");

    // None of the invalid requests should ever touch Storage
    expect(fake.uploadCalls).toHaveLength(0);
  });

  it("enforces ownership, existence, signed-URL persistence rejection, and signed-URL refresh", async () => {
    const ownedPath = `${USER_A_ID}/${FILE_UUID_1}.png`;
    const ownedRef = `storage:resume-photos/${ownedPath}`;
    const otherUserPath = `${USER_B_ID}/${FILE_UUID_2}.png`;
    const otherUserRef = `storage:resume-photos/${otherUserPath}`;
    const missingRef = `storage:resume-photos/${USER_A_ID}/${FILE_UUID_MISSING}.png`;

    const { app, fake } = buildPhotoTestApp({
      initialResumes: [
        {
          id: RESUME_UUID_1,
          user_id: USER_A_ID,
          title: "Existing Resume",
          profile_photo: null,
          content: {},
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      initialObjects: {
        [ownedPath]: { buffer: VALID_PNG_BUF, contentType: "image/png" },
        [otherUserPath]: { buffer: VALID_PNG_BUF, contentType: "image/png" },
      },
    });

    // Reject cross-user ref on POST, PATCH, and signed-url refresh
    const crossPost = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "Spoof", profile_photo: otherUserRef });
    expect(crossPost.status).toBe(403);

    const crossPatch = await request(app)
      .patch(`/api/resumes/${RESUME_UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: otherUserRef });
    expect(crossPatch.status).toBe(403);

    const crossSign = await request(app)
      .post("/api/resumes/profile-photo/signed-url")
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: otherUserRef });
    expect(crossSign.status).toBe(403);

    // Reject missing Storage object on POST (400), PATCH (400), and signed-url refresh (404)
    expect(
      (
        await request(app)
          .post("/api/resumes")
          .set("Authorization", "Bearer token-user-a")
          .send({ title: "Missing Photo", profile_photo: missingRef })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .patch(`/api/resumes/${RESUME_UUID_1}`)
          .set("Authorization", "Bearer token-user-a")
          .send({ profile_photo: missingRef })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post("/api/resumes/profile-photo/signed-url")
          .set("Authorization", "Bearer token-user-a")
          .send({ profile_photo: missingRef })
      ).status
    ).toBe(404);

    // Reject temporary Supabase signed URL as persistent profile_photo
    const tempSignedUrl = `https://example.supabase.co/storage/v1/object/sign/resume-photos/${ownedPath}?token=abc`;
    const rejectSigned = await request(app)
      .patch(`/api/resumes/${RESUME_UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: tempSignedUrl });
    expect(rejectSigned.status).toBe(400);
    expect(rejectSigned.body.error.code).toBe("VALIDATION_ERROR");

    // Accept owned existing Storage ref on PATCH & return both persistent ref + signed URL
    const okPatch = await request(app)
      .patch(`/api/resumes/${RESUME_UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: ownedRef });
    expect(okPatch.status).toBe(200);
    expect(okPatch.body.data.profile_photo).toBe(ownedRef);
    expect(okPatch.body.data.profile_photo_url).toContain(`/sign/resume-photos/${ownedPath}`);

    // Signed URL refresh returns fresh URL
    const refreshed = await request(app)
      .post("/api/resumes/profile-photo/signed-url")
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: ownedRef });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.profile_photo_url).toContain(`/sign/resume-photos/${ownedPath}`);
    expect(refreshed.body.data.expires_in).toBe(SIGNED_URL_EXPIRES_IN);

    // Duplicating (POST with same owned ref), removing photo (null), and deleting resume NEVER delete Storage objects
    const dup = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "Copy Resume", profile_photo: ownedRef });
    expect(dup.status).toBe(201);
    expect(dup.body.data.profile_photo).toBe(ownedRef);

    const removedPhoto = await request(app)
      .patch(`/api/resumes/${RESUME_UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: null });
    expect(removedPhoto.status).toBe(200);
    expect(removedPhoto.body.data.profile_photo).toBeNull();
    expect(removedPhoto.body.data.profile_photo_url).toBeNull();

    const deletedResume = await request(app)
      .delete(`/api/resumes/${dup.body.data.id}`)
      .set("Authorization", "Bearer token-user-a");
    expect(deletedResume.status).toBe(200);
    expect(fake.removeCalls).toHaveLength(0);
  });

  it("preserves legacy Base64 and HTTPS photos and degrades gracefully when Storage signing fails on GET", async () => {
    const ownedPath = `${USER_A_ID}/${FILE_UUID_1}.png`;
    const ownedRef = `storage:resume-photos/${ownedPath}`;

    const { app, fake } = buildPhotoTestApp({
      initialResumes: [
        {
          id: RESUME_UUID_1,
          user_id: USER_A_ID,
          title: "Storage Resume",
          template_id: "sidebar",
          profile_photo: ownedRef,
          content: { summary: "Still readable" },
          updated_at: "2026-01-03T00:00:00Z",
        },
        {
          id: "55555555-5555-4555-8555-555555555555",
          user_id: USER_A_ID,
          title: "Legacy Base64 Resume",
          template_id: "elegant",
          profile_photo: VALID_PNG_DATA_URL,
          content: {},
          updated_at: "2026-01-02T00:00:00Z",
        },
        {
          id: "66666666-6666-4666-8666-666666666666",
          user_id: USER_A_ID,
          title: "External HTTPS Resume",
          template_id: "helsinki",
          profile_photo: "https://cdn.example.com/photo.webp",
          content: {},
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      initialObjects: {
        [ownedPath]: { buffer: VALID_PNG_BUF, contentType: "image/png" },
      },
    });

    // Simulate Storage signing outage: GET list and GET by ID must still return 200 with resume data intact
    fake.setForceSignError(true);

    const listRes = await request(app)
      .get("/api/resumes")
      .set("Authorization", "Bearer token-user-a");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(3);
    expect(listRes.body.data[0].profile_photo).toBe(ownedRef);
    expect(listRes.body.data[0].profile_photo_url).toBeNull();
    expect(listRes.body.data[1].profile_photo_url).toBe(VALID_PNG_DATA_URL);
    expect(listRes.body.data[2].profile_photo_url).toBe("https://cdn.example.com/photo.webp");

    const singleRes = await request(app)
      .get(`/api/resumes/${RESUME_UUID_1}`)
      .set("Authorization", "Bearer token-user-a");
    expect(singleRes.status).toBe(200);
    expect(singleRes.body.data.content.summary).toBe("Still readable");
    expect(singleRes.body.data.profile_photo_url).toBeNull();
  });

  it("enforces dedicated upload rate limit (10 uploads / 15 min per authenticated user)", async () => {
    const { app } = buildPhotoTestApp();

    for (let i = 0; i < 10; i++) {
      const res = await request(app)
        .post("/api/resumes/profile-photo")
        .set("Authorization", "Bearer token-user-a")
        .attach("file", VALID_PNG_BUF, { filename: `p-${i}.png`, contentType: "image/png" });
      expect(res.status).toBe(201);
    }

    // 11th upload for User A hits 429
    const limited = await request(app)
      .post("/api/resumes/profile-photo")
      .set("Authorization", "Bearer token-user-a")
      .attach("file", VALID_PNG_BUF, { filename: "p-11.png", contentType: "image/png" });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("PHOTO_UPLOAD_RATE_LIMIT_EXCEEDED");

    // User B has an independent per-user quota and still succeeds
    const userBRes = await request(app)
      .post("/api/resumes/profile-photo")
      .set("Authorization", "Bearer token-user-b")
      .attach("file", VALID_PNG_BUF, { filename: "b-1.png", contentType: "image/png" });
    expect(userBRes.status).toBe(201);
  });

  it("classifies Storage missing/inaccessible objects vs 5xx and network/timeout errors without leaking internal details", async () => {
    const ownedPath = `${USER_A_ID}/${FILE_UUID_1}.png`;
    const ownedRef = `storage:resume-photos/${ownedPath}`;

    const { app, fake } = buildPhotoTestApp({
      initialResumes: [
        {
          id: RESUME_UUID_1,
          user_id: USER_A_ID,
          title: "Existing Resume",
          profile_photo: null,
          content: {},
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      initialObjects: {
        [ownedPath]: { buffer: VALID_PNG_BUF, contentType: "image/png" },
      },
    });

    // 1. Inaccessible object (403 / AccessDenied) -> safe PHOTO_NOT_FOUND
    fake.failNextSign({
      returnError: { status: 403, statusCode: "403", code: "AccessDenied", message: "internal RLS policy xyz" },
    });
    const inaccessibleRes = await request(app)
      .post("/api/resumes/profile-photo/signed-url")
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: ownedRef });
    expect(inaccessibleRes.status).toBe(404);
    expect(inaccessibleRes.body.error.code).toBe("PHOTO_NOT_FOUND");
    expect(inaccessibleRes.body.error.message).not.toContain("internal RLS policy xyz");

    // 2. Unexpected Storage 5xx -> 502 STORAGE_ERROR (no internal details leaked)
    fake.failNextSign({
      returnError: { status: 503, statusCode: "503", message: "upstream postgres pool exhausted" },
    });
    const storage5xxRes = await request(app)
      .patch(`/api/resumes/${RESUME_UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: ownedRef });
    expect(storage5xxRes.status).toBe(502);
    expect(storage5xxRes.body.error.code).toBe("STORAGE_ERROR");
    expect(storage5xxRes.body.error.message).not.toContain("upstream postgres pool exhausted");

    // 3. StorageUnknownError (network/fetch failure) -> 502 STORAGE_ERROR
    fake.failNextSign({
      returnError: { name: "StorageUnknownError", message: "ECONNRESET internal host" },
    });
    const unknownErrRes = await request(app)
      .post("/api/resumes/profile-photo/signed-url")
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: ownedRef });
    expect(unknownErrRes.status).toBe(502);
    expect(unknownErrRes.body.error.code).toBe("STORAGE_ERROR");
    expect(unknownErrRes.body.error.message).not.toContain("ECONNRESET");

    // 4. Thrown network/timeout error -> 502 STORAGE_ERROR
    fake.failNextSign({
      throwError: new Error("socket hang up timeout"),
    });
    const timeoutRes = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "Timeout Check", profile_photo: ownedRef });
    expect(timeoutRes.status).toBe(502);
    expect(timeoutRes.body.error.code).toBe("STORAGE_ERROR");
    expect(timeoutRes.body.error.message).not.toContain("socket hang up");
  });

  it("handles Storage upload failure (502) and post-upload signing failure (201 with persistent ref) without DB writes", async () => {
    const { app, fake } = buildPhotoTestApp();

    // A. Storage upload failure -> 502 PHOTO_UPLOAD_FAILED and no resume DB records created
    fake.failNextUpload({ status: 500, statusCode: "500", message: "internal bucket failure" });
    const failedUpload = await request(app)
      .post("/api/resumes/profile-photo")
      .set("Authorization", "Bearer token-user-a")
      .attach("file", VALID_PNG_BUF, { filename: "avatar.png", contentType: "image/png" });
    expect(failedUpload.status).toBe(502);
    expect(failedUpload.body.error.code).toBe("PHOTO_UPLOAD_FAILED");
    expect(failedUpload.body.error.message).not.toContain("internal bucket failure");
    expect(fake.resumes).toHaveLength(0);

    // B. Upload succeeds but signed URL generation fails -> 201, persistent ref retained, profile_photo_url: null, no DB writes
    fake.setForceSignError(true);
    const partialSuccess = await request(app)
      .post("/api/resumes/profile-photo")
      .set("Authorization", "Bearer token-user-a")
      .attach("file", VALID_PNG_BUF, { filename: "avatar.png", contentType: "image/png" });
    expect(partialSuccess.status).toBe(201);
    expect(partialSuccess.body.success).toBe(true);
    expect(partialSuccess.body.data.profile_photo).toMatch(
      new RegExp(`^storage:resume-photos/${USER_A_ID}/[0-9a-f-]{36}\\.png$`)
    );
    expect(partialSuccess.body.data.profile_photo_url).toBeNull();
    expect(fake.resumes).toHaveLength(0);
  });

  it("replaces one valid Storage reference with another on PATCH without deleting the old Storage object", async () => {
    const oldPath = `${USER_A_ID}/${FILE_UUID_1}.png`;
    const newPath = `${USER_A_ID}/${FILE_UUID_2}.jpg`;
    const oldRef = `storage:resume-photos/${oldPath}`;
    const newRef = `storage:resume-photos/${newPath}`;

    const { app, fake } = buildPhotoTestApp({
      initialResumes: [
        {
          id: RESUME_UUID_1,
          user_id: USER_A_ID,
          title: "Photo Replace Resume",
          profile_photo: oldRef,
          content: {},
          updated_at: "2026-01-01T00:00:00Z",
        },
      ],
      initialObjects: {
        [oldPath]: { buffer: VALID_PNG_BUF, contentType: "image/png" },
        [newPath]: { buffer: VALID_JPEG_BUF, contentType: "image/jpeg" },
      },
    });

    const patchRes = await request(app)
      .patch(`/api/resumes/${RESUME_UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ profile_photo: newRef });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.profile_photo).toBe(newRef);
    expect(patchRes.body.data.profile_photo_url).toContain(`/sign/resume-photos/${newPath}`);
    expect(fake.objects.has(oldPath)).toBe(true);
    expect(fake.removeCalls).toHaveLength(0);
  });
});
