import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { loadEnv } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { createSupabaseUserClientFactory, mapSupabaseError } from "../src/lib/supabaseUserClient.js";
import { MAX_RESUME_CONTENT_BYTES, skillGapSaveSchema } from "../src/schemas/crudSchemas.js";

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
  RATE_LIMIT_MAX: "100",
  AI_RATE_LIMIT_WINDOW_MS: "60000",
  AI_RATE_LIMIT_MAX: "50",
});

const TOKEN_TO_USER = {
  "token-user-a": { id: "user-a", email: "a@example.com", role: "authenticated" },
  "token-user-b": { id: "user-b", email: "b@example.com", role: "authenticated" },
};

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_MISSING = "99999999-9999-4999-8999-999999999999";

/**
 * In-memory fake Supabase query builder that enforces simulated RLS
 * (`row.user_id === tokenUser.id`) AND records every `.eq()` filter applied
 * so tests verify both RLS and explicit `.eq("user_id", req.user.id)` filters.
 */
function createFakeDatabase(initial = {}) {
  const store = {
    resumes: [...(initial.resumes || [])],
    skill_gap_analyses: [...(initial.skill_gap_analyses || [])],
  };
  let seq = 100;
  const queryLog = [];
  let forcedError = null;

  function makeClientForToken(token) {
    const actor = TOKEN_TO_USER[token];
    if (!actor) throw new Error("Unexpected unauthenticated token passed to user client");

    return {
      from(table) {
        const state = {
          table,
          op: null,
          payload: null,
          filters: [],
          orders: [],
          mode: "many",
          actorId: actor.id,
          token,
        };

        const exec = async () => {
          queryLog.push({ ...state, filters: [...state.filters] });
          if (forcedError) {
            const err = forcedError;
            forcedError = null;
            return { data: null, error: err };
          }

          const rows = store[table];
          // Simulated PostgreSQL RLS: actor can only see/mutate rows where user_id === actor.id
          const matchesAll = (row) =>
            row.user_id === actor.id && state.filters.every(([col, val]) => String(row[col]) === String(val));

          if (state.op === "select") {
            let result = rows.filter(matchesAll);
            if (state.orders.length > 0) {
              result = [...result].sort((a, b) => {
                for (const { col, ascending } of state.orders) {
                  const cmp = ascending
                    ? String(a[col] || "").localeCompare(String(b[col] || ""))
                    : String(b[col] || "").localeCompare(String(a[col] || ""));
                  if (cmp !== 0) return cmp;
                }
                return 0;
              });
            }
            if (state.mode === "maybeSingle") return { data: result[0] ?? null, error: null };
            if (state.mode === "single") {
              return result[0]
                ? { data: result[0], error: null }
                : { data: null, error: { code: "PGRST116", message: "Row not found" } };
            }
            return { data: result, error: null };
          }

          if (state.op === "insert") {
            if (state.payload.user_id !== actor.id) {
              return { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };
            }
            const created = {
              id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
              created_at: new Date().toISOString(),
              ...state.payload,
            };
            rows.push(created);
            return { data: created, error: null };
          }

          if (state.op === "update") {
            const idx = rows.findIndex(matchesAll);
            if (idx === -1) return { data: null, error: null };
            rows[idx] = { ...rows[idx], ...state.payload };
            return { data: rows[idx], error: null };
          }

          if (state.op === "delete") {
            const idx = rows.findIndex(matchesAll);
            if (idx === -1) return { data: null, error: null };
            const [removed] = rows.splice(idx, 1);
            return { data: { id: removed.id }, error: null };
          }

          return { data: null, error: { code: "50000", message: "Unsupported op" } };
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
          order(col, { ascending = true } = {}) {
            state.orders.push({ col, ascending });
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
    store,
    queryLog,
    createUserClient: vi.fn((token) => makeClientForToken(token)),
    failNextWith(err) {
      forcedError = err;
    },
  };
}

function buildCrudTestApp({ initialDb, config = TEST_CONFIG, geminiClient } = {}) {
  const db = createFakeDatabase(initialDb);
  const verifyAccessToken = vi.fn(async (token) => {
    const user = TOKEN_TO_USER[token];
    if (user) return { user, error: null };
    return { user: null, error: "Invalid or expired access token" };
  });
  const gemini = geminiClient || {
    generateText: vi.fn(),
    generateJson: vi.fn().mockResolvedValue({
      job_title: "Backend Engineer",
      match_score: 80,
      matched_skills: ["Node.js"],
      missing_skills: [],
      jd_required_skills: ["Node.js"],
      strengths: ["Good"],
      weaknesses: [],
      overall_assessment: "Solid",
      roadmap: [],
      resume_tips: [],
    }),
  };

  const app = createApp({
    config,
    verifyAccessToken,
    createUserClient: db.createUserClient,
    geminiClient: gemini,
  });

  return { app, db, verifyAccessToken, gemini };
}

describe("supabaseUserClient & error mapping", () => {
  it("rejects missing access tokens with 401 and creates distinct per-request clients", () => {
    const factory = createSupabaseUserClientFactory({
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
    });
    expect(() => factory("")).toThrowError(expect.objectContaining({ statusCode: 401, code: "AUTH_MISSING_TOKEN" }));
    const clientA = factory("jwt-a");
    const clientB = factory("jwt-b");
    expect(clientA).not.toBe(clientB);
  });

  it("maps PostgreSQL/PostgREST errors safely without leaking SQL internals", () => {
    expect(mapSupabaseError({ code: "PGRST116" }, { notFoundCode: "RESUME_NOT_FOUND", notFoundMessage: "Resume not found" }))
      .toMatchObject({ statusCode: 404, code: "RESUME_NOT_FOUND" });
    expect(mapSupabaseError({ code: "22P02", message: "invalid input syntax for type uuid" }))
      .toMatchObject({ statusCode: 400, code: "INVALID_INPUT" });
    expect(mapSupabaseError({ code: "23505" })).toMatchObject({ statusCode: 409, code: "CONFLICT" });
    expect(mapSupabaseError({ code: "42501" })).toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
    const generic = mapSupabaseError({ code: "XX000", message: "SELECT * FROM secret_table failed" });
    expect(generic).toMatchObject({ statusCode: 502, code: "DB_ERROR" });
    expect(generic.message).not.toMatch(/secret_table/i);
  });
});

describe("Authentication enforcement on all Resume & Skill Gap CRUD endpoints", () => {
  const routes = [
    ["get", "/api/resumes"],
    ["get", `/api/resumes/${UUID_1}`],
    ["post", "/api/resumes"],
    ["patch", `/api/resumes/${UUID_1}`],
    ["delete", `/api/resumes/${UUID_1}`],
    ["get", "/api/skill-gap"],
    ["get", `/api/skill-gap/${UUID_1}`],
    ["post", "/api/skill-gap"],
    ["delete", `/api/skill-gap/${UUID_1}`],
  ];

  for (const [method, path] of routes) {
    it(`rejects unauthenticated and invalid-JWT ${method.toUpperCase()} ${path} with 401`, async () => {
      const { app, db } = buildCrudTestApp();
      const missing = await request(app)[method](path).send({ title: "Test" });
      expect(missing.status).toBe(401);
      expect(missing.body.error.code).toBe("AUTH_MISSING_HEADER");

      const invalid = await request(app)[method](path).set("Authorization", "Bearer bad-jwt").send({ title: "Test" });
      expect(invalid.status).toBe(401);
      expect(invalid.body.error.code).toBe("AUTH_INVALID_TOKEN");

      expect(db.createUserClient).not.toHaveBeenCalled();
    });
  }
});

describe("Resume CRUD endpoints (/api/resumes)", () => {
  it("supports create, list (ordered updated_at DESC), get, patch, and delete with ownership filters", async () => {
    const { app, db } = buildCrudTestApp({
      initialDb: {
        resumes: [
          {
            id: UUID_1,
            user_id: "user-a",
            title: "Older Resume",
            step_order: [1, 2, 3, 4, 5],
            section_titles: { 1: "Profile" },
            hide_skill_level: true,
            updated_at: "2026-01-01T00:00:00.000Z",
            content: {},
          },
          {
            id: UUID_2,
            user_id: "user-b",
            title: "User B Private Resume",
            updated_at: "2026-02-01T00:00:00.000Z",
            content: {},
          },
        ],
      },
    });

    // POST /api/resumes
    const created = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({
        title: "Senior Backend Resume",
        full_name: "Jane Doe",
        role: "Backend Engineer",
        template_id: "modern",
        step_order: [1, 4, 2, 3, 5],
        section_titles: { 1: "About Me" },
        hide_skill_level: false,
        content: { skills: [{ id: "s1", name: "Node.js", level: 3 }] },
      });
    expect(created.status).toBe(201);
    expect(created.body.success).toBe(true);
    expect(created.body.data.user_id).toBe("user-a");
    const newId = created.body.data.id;
    expect(db.createUserClient).toHaveBeenCalledWith("token-user-a");

    // GET /api/resumes — returns only user-a's resumes, newest first
    const listed = await request(app).get("/api/resumes").set("Authorization", "Bearer token-user-a");
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(2);
    expect(listed.body.data[0].id).toBe(newId);
    expect(listed.body.data[1].id).toBe(UUID_1);

    // GET /api/resumes/:id
    const fetched = await request(app).get(`/api/resumes/${newId}`).set("Authorization", "Bearer token-user-a");
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.title).toBe("Senior Backend Resume");

    // PATCH /api/resumes/:id
    const patched = await request(app)
      .patch(`/api/resumes/${newId}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "Staff Backend Resume", updated_at: "1999-01-01T00:00:00.000Z" });
    expect(patched.status).toBe(200);
    expect(patched.body.data.title).toBe("Staff Backend Resume");
    // Server overwrote client-supplied updated_at
    expect(patched.body.data.updated_at).not.toBe("1999-01-01T00:00:00.000Z");

    // DELETE /api/resumes/:id
    const deleted = await request(app).delete(`/api/resumes/${newId}`).set("Authorization", "Bearer token-user-a");
    expect(deleted.status).toBe(200);
    expect(deleted.body.data).toEqual({ id: newId, deleted: true });

    // Verify explicit .eq("user_id", "user-a") was applied on select/update/delete queries
    const nonInsertLogs = db.queryLog.filter((q) => q.op !== "insert");
    expect(nonInsertLogs.every((q) => q.filters.some(([c, v]) => c === "user_id" && v === "user-a"))).toBe(true);
  });

  it("blocks cross-user access (User B accessing/modifying/deleting User A's resume returns 404)", async () => {
    const { app, db } = buildCrudTestApp({
      initialDb: {
        resumes: [{ id: UUID_1, user_id: "user-a", title: "Secret A", updated_at: "2026-01-01T00:00:00.000Z", content: {} }],
      },
    });

    const getRes = await request(app).get(`/api/resumes/${UUID_1}`).set("Authorization", "Bearer token-user-b");
    expect(getRes.status).toBe(404);
    expect(getRes.body.error.code).toBe("RESUME_NOT_FOUND");

    const patchRes = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-b")
      .send({ title: "Hacked" });
    expect(patchRes.status).toBe(404);
    expect(patchRes.body.error.code).toBe("RESUME_NOT_FOUND");

    const delRes = await request(app).delete(`/api/resumes/${UUID_1}`).set("Authorization", "Bearer token-user-b");
    expect(delRes.status).toBe(404);
    expect(delRes.body.error.code).toBe("RESUME_NOT_FOUND");

    // User A's resume remains intact
    expect(db.store.resumes[0].title).toBe("Secret A");
  });

  it("rejects spoofed user_id/id/created_at, invalid IDs, empty PATCH, and missing records", async () => {
    const { app } = buildCrudTestApp();

    for (const badBody of [
      { title: "Spoof", user_id: "user-b" },
      { title: "Spoof", id: UUID_1 },
      { title: "Spoof", created_at: "2020-01-01T00:00:00Z" },
    ]) {
      const res = await request(app).post("/api/resumes").set("Authorization", "Bearer token-user-a").send(badBody);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }

    const emptyPatch = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({});
    expect(emptyPatch.status).toBe(400);

    for (const badId of ["not-a-valid-id", "123", "0", "-5", "1;DROP"]) {
      const res = await request(app).get(`/api/resumes/${badId}`).set("Authorization", "Bearer token-user-a");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }

    const missing = await request(app).get(`/api/resumes/${UUID_MISSING}`).set("Authorization", "Bearer token-user-a");
    expect(missing.status).toBe(404);
  });

  it("enforces NOT NULL resume title on create and rejects title: null while allowing omitted title on PATCH", async () => {
    const { app } = buildCrudTestApp({
      initialDb: {
        resumes: [{ id: UUID_1, user_id: "user-a", title: "Initial Title", role: "Dev", content: {} }],
      },
    });

    // POST without title -> 400 VALIDATION_ERROR
    const missingTitle = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ role: "Engineer" });
    expect(missingTitle.status).toBe(400);
    expect(missingTitle.body.error.code).toBe("VALIDATION_ERROR");

    // POST with title: null -> 400 VALIDATION_ERROR
    const nullTitleCreate = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ title: null, role: "Engineer" });
    expect(nullTitleCreate.status).toBe(400);
    expect(nullTitleCreate.body.error.code).toBe("VALIDATION_ERROR");

    // PATCH with title: null -> 400 VALIDATION_ERROR
    const nullTitlePatch = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ title: null });
    expect(nullTitlePatch.status).toBe(400);
    expect(nullTitlePatch.body.error.code).toBe("VALIDATION_ERROR");

    // PATCH with omitted title -> 200 OK
    const omittedTitlePatch = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ role: "Staff Engineer" });
    expect(omittedTitlePatch.status).toBe(200);
    expect(omittedTitlePatch.body.data.role).toBe("Staff Engineer");
    expect(omittedTitlePatch.body.data.title).toBe("Initial Title");
  });

  it("validates profile_photo on create and PATCH (PNG/JPEG/WebP Base64, HTTPS URL, null, empty; rejects invalid/malformed/oversized)", async () => {
    const { app } = buildCrudTestApp({
      initialDb: {
        resumes: [{ id: UUID_1, user_id: "user-a", title: "Photo Resume", content: {} }],
      },
    });

    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const pngPad1Bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00]);
    const pngPad2Bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const webpBytes = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "latin1");
    const riffWaveBytes = Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ", "latin1");
    const textBytes = Buffer.from("Hello world, this is plain text not an image!");

    const validPhotos = [
      `data:image/png;base64,${pngBytes.toString("base64")}`,
      `data:image/png;base64,${pngPad1Bytes.toString("base64")}`,
      `data:image/png;base64,${pngPad2Bytes.toString("base64")}`,
      `data:image/jpeg;base64,${jpegBytes.toString("base64")}`,
      `data:image/jpg;base64,${jpegBytes.toString("base64")}`,
      `data:image/webp;base64,${webpBytes.toString("base64")}`,
      "https://cdn.example.com/photos/avatar.png",
      "",
      null,
    ];

    for (const photo of validPhotos) {
      const created = await request(app)
        .post("/api/resumes")
        .set("Authorization", "Bearer token-user-a")
        .send({ title: "Valid Photo", profile_photo: photo });
      expect(created.status, `POST should accept ${String(photo).slice(0, 32)}`).toBe(201);

      const patched = await request(app)
        .patch(`/api/resumes/${UUID_1}`)
        .set("Authorization", "Bearer token-user-a")
        .send({ profile_photo: photo });
      expect(patched.status, `PATCH should accept ${String(photo).slice(0, 32)}`).toBe(200);
    }

    const invalidPhotos = [
      `data:image/png;base64,${jpegBytes.toString("base64")}`, // PNG MIME with JPEG bytes
      `data:image/jpeg;base64,${pngBytes.toString("base64")}`, // JPEG MIME with PNG bytes
      `data:image/webp;base64,${pngBytes.toString("base64")}`, // WebP MIME with PNG bytes
      `data:image/webp;base64,${riffWaveBytes.toString("base64")}`, // WebP MIME with RIFF/WAVE non-WebP bytes
      `data:image/png;base64,${textBytes.toString("base64")}`, // Valid Base64 ordinary text (PNG MIME)
      `data:image/jpeg;base64,${textBytes.toString("base64")}`, // Valid Base64 ordinary text (JPEG MIME)
      `data:image/webp;base64,${textBytes.toString("base64")}`, // Valid Base64 ordinary text (WebP MIME)
      "data:image/svg+xml;base64,PHN2Zz4=", // unsupported MIME (XSS risk)
      "data:image/gif;base64,R0lGODlh", // unsupported MIME
      "data:text/html;base64,PGh0bWw+", // non-image MIME
      "data:image/png;base64,not!valid!base64", // malformed base64 chars
      "data:image/png;base64,abc", // invalid base64 length (not mod 4)
      "data:image/png;base64,AB==", // non-canonical 2-char padding bits
      "data:image/png;base64,AAB=", // non-canonical 1-char padding bits
      "data:image/png;base64,AA=A", // padding in middle of payload
      "data:image/png;base64,====", // padding-only payload
      "data:image/png;base64,", // empty base64 payload
      "data:image/png,rawdata", // missing ;base64,
      "http://example.com/avatar.png", // non-HTTPS URL
      "javascript:alert(1)", // executable URI
      "https://user:pass@example.com/avatar.png", // credentials in URL
      "https://example.com/my photo.png", // whitespace in URL
      "just-an-arbitrary-string", // plain string
      `data:image/png;base64,${pngBytes.toString("base64")}${"A".repeat(3_200_000)}`, // exceeds 3.2M char limit
    ];

    for (const badPhoto of invalidPhotos) {
      const created = await request(app)
        .post("/api/resumes")
        .set("Authorization", "Bearer token-user-a")
        .send({ title: "Invalid Photo", profile_photo: badPhoto });
      expect(created.status, `POST should reject ${badPhoto.slice(0, 40)}`).toBe(400);
      expect(created.body.error.code).toBe("VALIDATION_ERROR");

      const patched = await request(app)
        .patch(`/api/resumes/${UUID_1}`)
        .set("Authorization", "Bearer token-user-a")
        .send({ profile_photo: badPhoto });
      expect(patched.status, `PATCH should reject ${badPhoto.slice(0, 40)}`).toBe(400);
      expect(patched.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("validates structured resumes.content while preserving legacy formats, unknown fields, and nullable/omitted contracts", async () => {
    const { app } = buildCrudTestApp({
      initialDb: {
        resumes: [{ id: UUID_1, user_id: "user-a", title: "Base Resume", content: {} }],
      },
    });

    // 1. Valid current-format resume content
    const currentContent = {
      phone: "+1-555-0100",
      location: "London, UK",
      city: "London",
      country: "UK",
      pinCode: "EC1A",
      linkedin: "https://linkedin.com/in/ada",
      github: "https://github.com/ada",
      portfolio: "https://ada.dev",
      website: "",
      summary: "<p>Staff backend engineer</p>",
      fontFamily: "Arial, Helvetica, sans-serif",
      fontSize: "12",
      pageMargin: "48px 60px",
      compactSpacing: false,
      showPhoto: true,
      twoColumnSkills: true,
      experience: [
        { id: "e1", title: "Staff Engineer", company: "Acme", location: "Remote", startDate: "2022", endDate: "", current: true, description: "<ul><li>Built APIs</li></ul>" },
      ],
      education: [
        { id: "ed1", degree: "B.Sc. CS", school: "MIT", location: "MA", startDate: "2016", graduationDate: "2020", gpa: "3.9", description: "" },
      ],
      skills: [{ id: "s1", name: "Node.js", level: 3 }],
      project: [
        { id: "p1", title: "SkillSync", url: "https://github.com/x/y", tech: "Express", organization: "", location: "", startDate: "2025", endDate: "", current: false, description: "" },
      ],
      certifications: [{ id: "c1", name: "AWS SA", issuer: "AWS", date: "2025", url: "" }],
      languages: [{ id: "l1", name: "English", proficiency: "Native" }],
      volunteer: [{ id: "v1", role: "Mentor", organization: "CodeClub", startDate: "2023", endDate: "Present", description: "" }],
      awards: [{ id: "a1", title: "Top Innovator", issuer: "Acme", date: "2024", description: "" }],
    };

    const okCurrent = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "Current Format", content: currentContent });
    expect(okCurrent.status).toBe(201);
    expect(okCurrent.body.data.content.experience[0].title).toBe("Staff Engineer");

    // 2. Legacy aliases, string skills/languages, extra fields, and unknown passthrough fields preserved intact
    const legacyContent = {
      id: "legacy-id-1",
      title: "Legacy Embedded Title",
      templateId: "modern",
      accent: "#f97316",
      fullLocation: "Berlin, Germany",
      customLegacyFlag: "preserve-me",
      experience: [{ jobTitle: "Dev", organization: "OldCorp", currentlyWorking: true, responsibilities: "Shipped v1", extraExpMeta: 42 }],
      education: [{ qualification: "M.Sc.", institution: "TU Berlin", university: "TU", endDate: "2019" }],
      skills: ["JavaScript", { skill: "SQL", level: "expert" }],
      projects: [{ name: "OldApp", link: "https://old.app", github: "https://gh/old", technologies: "JS", techStack: "Node" }],
      certifications: [{ title: "Cert", organization: "Org", link: "https://cert" }],
      languages: ["German", { language: "French", level: "Fluent" }],
      volunteer: [{ title: "Helper", company: "NGO" }],
      awards: [{ name: "Best Paper", organization: "Conf" }],
    };

    const okLegacy = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "Legacy Format", content: legacyContent });
    expect(okLegacy.status).toBe(201);
    expect(okLegacy.body.data.content.accent).toBe("#f97316");
    // Derived `fullLocation` is accepted by validation for legacy clients, transferred to `location` when canonical fields are empty, and never newly persisted
    expect(Object.prototype.hasOwnProperty.call(okLegacy.body.data.content, "fullLocation")).toBe(false);
    expect(okLegacy.body.data.content.location).toBe("Berlin, Germany");
    expect(okLegacy.body.data.content.customLegacyFlag).toBe("preserve-me");
    expect(okLegacy.body.data.content.experience[0].extraExpMeta).toBe(42);
    // String skills preserved; non-numeric legacy level normalized to safe fallback (2)
    expect(okLegacy.body.data.content.skills).toEqual(["JavaScript", { skill: "SQL", level: 2 }]);
    expect(okLegacy.body.data.content.languages).toEqual(["German", { language: "French", level: "Fluent" }]);
    expect(okLegacy.body.data.content.projects[0].techStack).toBe("Node");

    // 3. Missing optional sections, empty strings, empty arrays, partially completed editor cards, null/omitted content
    const partialContent = {
      summary: "",
      experience: [{ id: "1", title: "", company: "", current: false, description: "" }],
      education: [],
      skills: [{ id: "2", name: "", level: 2 }],
    };
    expect(
      (await request(app).post("/api/resumes").set("Authorization", "Bearer token-user-a").send({ title: "Partial", content: partialContent })).status
    ).toBe(201);
    expect(
      (await request(app).post("/api/resumes").set("Authorization", "Bearer token-user-a").send({ title: "Null Content", content: null })).status
    ).toBe(201);
    expect(
      (await request(app).post("/api/resumes").set("Authorization", "Bearer token-user-a").send({ title: "Omitted Content" })).status
    ).toBe(201);
    expect(
      (await request(app).patch(`/api/resumes/${UUID_1}`).set("Authorization", "Bearer token-user-a").send({ content: null })).status
    ).toBe(200);

    // 4. Invalid known field types, invalid nested array item types, excessively long fields, oversized arrays, >250 KB content
    const invalidContents = [
      { experience: "not-an-array" }, // wrong section type
      { compactSpacing: "yes" }, // wrong boolean type
      { summary: 12345 }, // wrong scalar type
      { experience: [123] }, // invalid nested item type
      { skills: [42] }, // invalid skill item type (neither string nor object)
      { languages: [true] }, // invalid language item type
      { experience: [{ title: 999 }] }, // invalid nested field type
      { summary: "a".repeat(10_001) }, // exceeds summary max length
      { skills: Array.from({ length: 151 }, (_, i) => `Skill ${i}`) }, // exceeds max 150 skills
      { experience: Array.from({ length: 51 }, () => ({ title: "Eng" })) }, // exceeds max 50 experience items
      { extraBlob: "x".repeat(MAX_RESUME_CONTENT_BYTES + 1) }, // exceeds 250 KB content cap
    ];

    for (const badContent of invalidContents) {
      const postRes = await request(app)
        .post("/api/resumes")
        .set("Authorization", "Bearer token-user-a")
        .send({ title: "Bad Content", content: badContent });
      expect(postRes.status, `POST should reject ${JSON.stringify(Object.keys(badContent))}`).toBe(400);
      expect(postRes.body.error.code).toBe("VALIDATION_ERROR");

      const patchRes = await request(app)
        .patch(`/api/resumes/${UUID_1}`)
        .set("Authorization", "Bearer token-user-a")
        .send({ content: badContent });
      expect(patchRes.status, `PATCH should reject ${JSON.stringify(Object.keys(badContent))}`).toBe(400);
      expect(patchRes.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("enforces middleware ordering: auth before 4 MB resume parser, 4 MB allowed on /api/resumes, 1 MB kept on other routes", async () => {
    // Verify default 4 MB config accepts a 1.5 MB valid PNG base64 profile_photo on /api/resumes (proves 4 MB parser runs before global 1 MB)
    const { app: defaultApp } = buildCrudTestApp();
    const pngHeaderB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString("base64");
    const photo15Mb = `data:image/png;base64,${pngHeaderB64}${"A".repeat(1_500_000)}`;
    const okLarge = await request(defaultApp)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "With Photo", profile_photo: photo15Mb });
    expect(okLarge.status).toBe(201);

    // Use smaller explicit limits to test 401-before-body-parse and 413 boundaries without TCP reset on huge unconsumed streams
    const { app } = buildCrudTestApp({
      config: { ...TEST_CONFIG, jsonBodyLimit: "10kb", resumeJsonBodyLimit: "40kb" },
    });

    // 1. Unauthenticated payload exceeding resumeJsonBodyLimit must fail with 401 BEFORE body parsing
    const unauthOverLimit = await request(app)
      .post("/api/resumes")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ title: "Huge", profile_photo: "A".repeat(50_000) }));
    expect(unauthOverLimit.status).toBe(401);
    expect(unauthOverLimit.body.error.code).toBe("AUTH_MISSING_HEADER");

    // 2. Authenticated payload exceeding resumeJsonBodyLimit on /api/resumes is rejected with 413
    const tooLargeResume = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "Too Huge", profile_photo: "A".repeat(50_000) });
    expect(tooLargeResume.status).toBe(413);
    expect(tooLargeResume.body.error.code).toBe("PAYLOAD_TOO_LARGE");

    // 3. Other routes still enforce the smaller global jsonBodyLimit (10kb)
    const tooLargeOther = await request(app)
      .post("/api/skill-gap")
      .set("Authorization", "Bearer token-user-a")
      .send({ jobDescription: "A".repeat(15_000), result: {} });
    expect(tooLargeOther.status).toBe(413);
    expect(tooLargeOther.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("maps database errors cleanly on resume routes", async () => {
    const { app, db } = buildCrudTestApp();
    db.failNextWith({ code: "22P02", message: "invalid input syntax for type uuid" });
    const badType = await request(app).get(`/api/resumes/${UUID_1}`).set("Authorization", "Bearer token-user-a");
    expect(badType.status).toBe(400);
    expect(badType.body.error.code).toBe("INVALID_INPUT");

    db.failNextWith({ code: "XX000", message: "internal pg crash" });
    const dbErr = await request(app).get("/api/resumes").set("Authorization", "Bearer token-user-a");
    expect(dbErr.status).toBe(502);
    expect(dbErr.body.error.code).toBe("DB_ERROR");
  });
});

describe("Skill Gap CRUD endpoints (/api/skill-gap) & AI rate-limiter separation", () => {
  const sampleSaveBody = {
    resumeData: { name: "Jane Doe", role: "Full Stack Dev", skills: ["React", "Node.js"] },
    jobDescription: "Looking for a Full Stack Engineer with React, Node.js, and Docker experience.",
    result: {
      job_title: "Full Stack Engineer",
      match_score: 78,
      matched_skills: ["React", "Node.js"],
      missing_skills: [{ skill: "Docker", priority: "high", reason: "Core requirement" }],
      jd_required_skills: ["React", "Node.js", "Docker"],
      strengths: ["Strong JS"],
      weaknesses: ["No Docker"],
      overall_assessment: "Strong fit.",
      roadmap: [{ phase: 1, title: "Containers", items: [{ action: "Learn Docker", type: "course", time: "1w" }] }],
      resume_tips: ["Add metrics"],
    },
  };

  it("supports POST, GET list, GET :id, DELETE :id and blocks cross-user access & spoofed user_id", async () => {
    const { app, db } = buildCrudTestApp();

    // Spoofed user_id rejected
    const spoofed = await request(app)
      .post("/api/skill-gap")
      .set("Authorization", "Bearer token-user-a")
      .send({ ...sampleSaveBody, user_id: "user-b" });
    expect(spoofed.status).toBe(400);
    expect(spoofed.body.error.code).toBe("VALIDATION_ERROR");

    // Save analysis for user-a
    const saved = await request(app)
      .post("/api/skill-gap")
      .set("Authorization", "Bearer token-user-a")
      .send(sampleSaveBody);
    expect(saved.status).toBe(201);
    expect(saved.body.data.user_id).toBe("user-a");
    expect(saved.body.data.job_title).toBe("Full Stack Engineer");
    expect(saved.body.data.candidate_name).toBe("Jane Doe");
    const analysisId = saved.body.data.id;

    // List for user-a returns 1; list for user-b returns 0
    const listA = await request(app).get("/api/skill-gap").set("Authorization", "Bearer token-user-a");
    expect(listA.status).toBe(200);
    expect(listA.body.data).toHaveLength(1);

    const listB = await request(app).get("/api/skill-gap").set("Authorization", "Bearer token-user-b");
    expect(listB.status).toBe(200);
    expect(listB.body.data).toHaveLength(0);

    // User B cannot GET or DELETE User A's analysis
    expect((await request(app).get(`/api/skill-gap/${analysisId}`).set("Authorization", "Bearer token-user-b")).status).toBe(404);
    expect((await request(app).delete(`/api/skill-gap/${analysisId}`).set("Authorization", "Bearer token-user-b")).status).toBe(404);

    // User A can GET and DELETE their own analysis
    const detailA = await request(app).get(`/api/skill-gap/${analysisId}`).set("Authorization", "Bearer token-user-a");
    expect(detailA.status).toBe(200);
    expect(detailA.body.data.id).toBe(analysisId);

    const delA = await request(app).delete(`/api/skill-gap/${analysisId}`).set("Authorization", "Bearer token-user-a");
    expect(delA.status).toBe(200);
    expect(delA.body.data).toEqual({ id: analysisId, deleted: true });
    expect(db.store.skill_gap_analyses).toHaveLength(0);
  });

  it("applies aiRateLimiter exclusively to POST /api/skill-gap/analyze, not CRUD routes", async () => {
    const { app } = buildCrudTestApp({
      config: { ...TEST_CONFIG, rateLimitMax: 100, aiRateLimitMax: 1 },
    });

    const analyzeBody = {
      resumeData: { role: "Engineer", skills: ["Node.js"], experience_years: 3 },
      jobDescription: "Looking for a Backend Engineer with Node.js and PostgreSQL production experience.",
    };

    // 1st analyze succeeds, 2nd hits AI rate limit (429)
    expect((await request(app).post("/api/skill-gap/analyze").set("Authorization", "Bearer token-user-a").send(analyzeBody)).status).toBe(200);
    const limited = await request(app).post("/api/skill-gap/analyze").set("Authorization", "Bearer token-user-a").send(analyzeBody);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("AI_RATE_LIMIT_EXCEEDED");

    // CRUD endpoints MUST still succeed even after AI quota is exhausted
    expect((await request(app).get("/api/skill-gap").set("Authorization", "Bearer token-user-a")).status).toBe(200);
    expect((await request(app).post("/api/skill-gap").set("Authorization", "Bearer token-user-a").send(sampleSaveBody)).status).toBe(201);
  });

  it("enforces PostgreSQL text[] string-array validation (400-char limit) and preserves null/omitted semantics across all five fields", async () => {
    const { app } = buildCrudTestApp();
    const textArrayFields = [
      "matched_skills",
      "jd_required_skills",
      "strengths",
      "weaknesses",
      "resume_tips",
    ];

    for (const field of textArrayFields) {
      // Non-string element -> 400 VALIDATION_ERROR
      const badType = await request(app)
        .post("/api/skill-gap")
        .set("Authorization", "Bearer token-user-a")
        .send({
          ...sampleSaveBody,
          result: { ...sampleSaveBody.result, [field]: [{ invalid: true }] },
        });
      expect(badType.status, `${field} should reject non-string item`).toBe(400);
      expect(badType.body.error.code).toBe("VALIDATION_ERROR");

      // > 400 characters -> 400 VALIDATION_ERROR
      const tooLong = await request(app)
        .post("/api/skill-gap")
        .set("Authorization", "Bearer token-user-a")
        .send({
          ...sampleSaveBody,
          result: { ...sampleSaveBody.result, [field]: ["a".repeat(401)] },
        });
      expect(tooLong.status, `${field} should reject >400 char item`).toBe(400);
      expect(tooLong.body.error.code).toBe("VALIDATION_ERROR");

      // Exactly 400 characters -> accepted
      const exact400 = skillGapSaveSchema.safeParse({
        ...sampleSaveBody,
        result: { ...sampleSaveBody.result, [field]: ["a".repeat(400)] },
      });
      expect(exact400.success, `${field} should accept 400 char item`).toBe(true);
    }

    // Verify Zod schema preserves null as null and omitted fields as omitted (does NOT convert to [])
    const parsedSemantics = skillGapSaveSchema.parse({
      resumeData: null,
      jobDescription: "Senior Engineer role requiring distributed systems.",
      result: {
        job_title: null,
        match_score: null,
        matched_skills: null,
        jd_required_skills: undefined,
        strengths: null,
        // weaknesses intentionally omitted
        resume_tips: null,
      },
    });
    expect(parsedSemantics.result.matched_skills).toBeNull();
    expect(parsedSemantics.result.strengths).toBeNull();
    expect(parsedSemantics.result.resume_tips).toBeNull();
    expect(parsedSemantics.result.jd_required_skills).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsedSemantics.result, "weaknesses")).toBe(false);

    // Endpoint preserves explicit null values and omits undefined properties in the DB insert payload
    const { app: app2, db: db2 } = buildCrudTestApp();

    // 1. Explicit null for all 5 text[] fields -> inserted as null (not [])
    const allNullRes = await request(app2)
      .post("/api/skill-gap")
      .set("Authorization", "Bearer token-user-a")
      .send({
        resumeData: null,
        jobDescription: "Senior Engineer role requiring distributed systems.",
        result: {
          job_title: null,
          match_score: null,
          matched_skills: null,
          jd_required_skills: null,
          strengths: null,
          weaknesses: null,
          resume_tips: null,
        },
      });
    expect(allNullRes.status).toBe(201);
    const nullInsertPayload = db2.queryLog[db2.queryLog.length - 1].payload;
    for (const field of textArrayFields) {
      expect(Object.prototype.hasOwnProperty.call(nullInsertPayload, field), `${field} key should exist`).toBe(true);
      expect(nullInsertPayload[field], `${field} should remain null`).toBeNull();
    }

    // 2. Omitted properties for all 5 text[] fields -> omitted from insert payload so DB defaults apply
    const omittedRes = await request(app2)
      .post("/api/skill-gap")
      .set("Authorization", "Bearer token-user-a")
      .send({
        jobDescription: "Senior Engineer role requiring distributed systems.",
        result: {
          job_title: "Staff Engineer",
          match_score: 70,
        },
      });
    expect(omittedRes.status).toBe(201);
    const omittedInsertPayload = db2.queryLog[db2.queryLog.length - 1].payload;
    for (const field of textArrayFields) {
      expect(
        Object.prototype.hasOwnProperty.call(omittedInsertPayload, field),
        `${field} should be omitted from insert payload`
      ).toBe(false);
    }

    // 3. Actual arrays for all 5 text[] fields -> preserved as arrays
    const arrayRes = await request(app2)
      .post("/api/skill-gap")
      .set("Authorization", "Bearer token-user-a")
      .send(sampleSaveBody);
    expect(arrayRes.status).toBe(201);
    const arrayInsertPayload = db2.queryLog[db2.queryLog.length - 1].payload;
    expect(arrayInsertPayload.matched_skills).toEqual(["React", "Node.js"]);
    expect(arrayInsertPayload.jd_required_skills).toEqual(["React", "Node.js", "Docker"]);
    expect(arrayInsertPayload.strengths).toEqual(["Strong JS"]);
    expect(arrayInsertPayload.weaknesses).toEqual(["No Docker"]);
    expect(arrayInsertPayload.resume_tips).toEqual(["Add metrics"]);
  });
});

describe("Resume HTML sanitization on POST and PATCH", () => {
  const maliciousContent = {
    fullName: "Grace Hopper",
    summary: '<p>Systems <strong>architect</strong></p><script>alert("xss")</script>',
    experience: [
      {
        title: "Principal Engineer",
        company: "Navy Labs",
        description: '<ul onclick="evil()"><li>Built <em>compilers</em></li></ul><iframe src="https://evil.com"></iframe>',
        responsibilities: '<p><a href="javascript:alert(1)">Click</a> and <u>lead</u></p>',
        customExpMeta: "keep-exp",
      },
    ],
    education: [
      {
        degree: "Ph.D. Mathematics",
        school: "Yale",
        description: '<p>Published thesis</p><svg onload="alert(1)"></svg>',
      },
    ],
    project: [
      {
        name: "COBOL",
        description: '<p><a href="https://example.com/cobol" rel="opener">Spec</a></p><style>body{display:none}</style>',
      },
    ],
    projects: [
      {
        title: "FLOW-MATIC",
        description: '<p style="background:url(javascript:alert(1))">Early compiler</p>',
      },
    ],
    volunteer: [
      {
        role: "Speaker",
        description: 'Plain text mentoring<script>bad()</script>',
      },
    ],
    awards: [
      {
        title: "Medal of Freedom",
        description: '<p>Awarded for <b>computing</b></p><object data="x.swf"></object>',
      },
    ],
    customTopMeta: { keep: true },
  };

  it("POST /api/resumes sanitizes all 8 HTML-bearing fields before persisting while preserving safe formatting and passthrough keys", async () => {
    const { app } = buildCrudTestApp();

    const res = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({
        title: "Sanitized Resume",
        content: maliciousContent,
      });

    expect(res.status).toBe(201);
    const saved = res.body.data.content;

    expect(saved.fullName).toBe("Grace Hopper");
    expect(saved.customTopMeta).toEqual({ keep: true });
    expect(saved.summary).toBe("<p>Systems <strong>architect</strong></p>");
    expect(saved.experience[0].description).toBe("<ul><li>Built <em>compilers</em></li></ul>");
    expect(saved.experience[0].responsibilities).toBe("<p><a>Click</a> and <u>lead</u></p>");
    expect(saved.experience[0].customExpMeta).toBe("keep-exp");
    expect(saved.education[0].description).toBe("<p>Published thesis</p>");
    expect(saved.project[0].description).toBe(
      '<p><a href="https://example.com/cobol" target="_blank" rel="noopener noreferrer">Spec</a></p>'
    );
    expect(saved.projects[0].description).toBe("<p>Early compiler</p>");
    expect(saved.volunteer[0].description).toBe("Plain text mentoring");
    expect(saved.awards[0].description).toBe("<p>Awarded for <b>computing</b></p>");
  });

  it("PATCH /api/resumes/:id sanitizes all 8 HTML-bearing fields and preserves null or omitted content", async () => {
    const { app } = buildCrudTestApp({
      initialDb: {
        resumes: [
          {
            id: UUID_1,
            user_id: "user-a",
            title: "Existing Resume",
            content: { summary: "Initial" },
            updated_at: "2026-01-01T00:00:00Z",
          },
        ],
      },
    });

    const patchRes = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ content: maliciousContent });

    expect(patchRes.status).toBe(200);
    const updated = patchRes.body.data.content;
    expect(updated.summary).toBe("<p>Systems <strong>architect</strong></p>");
    expect(updated.experience[0].description).toBe("<ul><li>Built <em>compilers</em></li></ul>");
    expect(updated.experience[0].responsibilities).toBe("<p><a>Click</a> and <u>lead</u></p>");
    expect(updated.education[0].description).toBe("<p>Published thesis</p>");
    expect(updated.project[0].description).toBe(
      '<p><a href="https://example.com/cobol" target="_blank" rel="noopener noreferrer">Spec</a></p>'
    );
    expect(updated.projects[0].description).toBe("<p>Early compiler</p>");
    expect(updated.volunteer[0].description).toBe("Plain text mentoring");
    expect(updated.awards[0].description).toBe("<p>Awarded for <b>computing</b></p>");
    expect(updated.customTopMeta).toEqual({ keep: true });

    // Omitted content should not overwrite existing content
    const titleOnlyRes = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ title: "Renamed Only" });
    expect(titleOnlyRes.status).toBe(200);
    expect(titleOnlyRes.body.data.title).toBe("Renamed Only");
    expect(titleOnlyRes.body.data.content.summary).toBe("<p>Systems <strong>architect</strong></p>");

    // Explicit null content should remain null
    const nullContentRes = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({ content: null });
    expect(nullContentRes.status).toBe(200);
    expect(nullContentRes.body.data.content).toBeNull();
  });
});

describe("Skill-level normalization and fullLocation cleanup on POST, PATCH, and GET", () => {
  const sampleSkills = [
    "GraphQL",
    { id: "s0", name: "HTML", level: 0 },
    { id: "s1", name: "CSS", level: "1" },
    { id: "s2", name: "Neg", level: -3 },
    { id: "s3", name: "Over", level: 8, customTag: "core" },
    { id: "s4", name: "Dec", level: 2.6 },
    { id: "s5", name: "Invalid", level: "unknown" },
    { id: "s6", name: "NoLevel" },
  ];

  const expectedSkills = [
    "GraphQL",
    { id: "s0", name: "HTML", level: 0 },
    { id: "s1", name: "CSS", level: 1 },
    { id: "s2", name: "Neg", level: 0 },
    { id: "s3", name: "Over", level: 3, customTag: "core" },
    { id: "s4", name: "Dec", level: 3 },
    { id: "s5", name: "Invalid", level: 2 },
    { id: "s6", name: "NoLevel" },
  ];

  it("POST /api/resumes persists normalized skill levels (0-3) and omits derived fullLocation", async () => {
    const { app } = buildCrudTestApp();

    const res = await request(app)
      .post("/api/resumes")
      .set("Authorization", "Bearer token-user-a")
      .send({
        title: "Normalized Skills Resume",
        content: {
          city: "Seattle",
          country: "USA",
          pinCode: "98101",
          fullLocation: "Seattle, USA 98101",
          skills: sampleSkills,
        },
      });

    expect(res.status).toBe(201);
    expect(res.body.data.content.skills).toEqual(expectedSkills);
    expect(Object.prototype.hasOwnProperty.call(res.body.data.content, "fullLocation")).toBe(false);
    expect(res.body.data.content.city).toBe("Seattle");
    expect(res.body.data.content.country).toBe("USA");
    expect(res.body.data.content.pinCode).toBe("98101");
  });

  it("PATCH /api/resumes/:id persists normalized skill levels (0-3) and omits derived fullLocation", async () => {
    const { app } = buildCrudTestApp({
      initialDb: {
        resumes: [
          {
            id: UUID_1,
            user_id: "user-a",
            title: "Existing Resume",
            content: { fullLocation: "Legacy City" },
            updated_at: "2026-01-01T00:00:00Z",
          },
        ],
      },
    });

    // Legacy record remains readable on GET before any update
    const getRes = await request(app)
      .get(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a");
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.content.fullLocation).toBe("Legacy City");

    // PATCH normalizes skills and does not persist fullLocation
    const patchRes = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({
        content: {
          location: "Denver, CO",
          fullLocation: "Denver, CO",
          skills: sampleSkills,
        },
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.content.skills).toEqual(expectedSkills);
    expect(Object.prototype.hasOwnProperty.call(patchRes.body.data.content, "fullLocation")).toBe(false);
    expect(patchRes.body.data.content.location).toBe("Denver, CO");

    // PATCH with legacy-only fullLocation transfers trimmed value into canonical location and omits fullLocation
    const legacyPatchRes = await request(app)
      .patch(`/api/resumes/${UUID_1}`)
      .set("Authorization", "Bearer token-user-a")
      .send({
        content: {
          fullLocation: "  Zurich, Switzerland  ",
          location: "",
          city: "",
          country: "",
          pinCode: "",
          summary: "Preserved summary",
        },
      });
    expect(legacyPatchRes.status).toBe(200);
    expect(Object.prototype.hasOwnProperty.call(legacyPatchRes.body.data.content, "fullLocation")).toBe(false);
    expect(legacyPatchRes.body.data.content.location).toBe("Zurich, Switzerland");
    expect(legacyPatchRes.body.data.content.summary).toBe("Preserved summary");
  });
});
