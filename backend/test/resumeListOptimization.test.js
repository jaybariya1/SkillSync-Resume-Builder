import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { loadEnv } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { sanitizePostgrestSearch } from "../src/routes/resumes.js";
import { DEFAULT_RESUME_PAGE_LIMIT, MAX_RESUME_PAGE_LIMIT } from "../src/schemas/crudSchemas.js";

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FILE_1 = "11111111-1111-4111-8111-111111111111";
const FILE_2 = "22222222-2222-4222-8222-222222222222";
const FILE_MISSING = "99999999-9999-4999-8999-999999999999";

const TOKEN_TO_USER = {
  "token-a": { id: USER_A, email: "a@example.com", role: "authenticated" },
  "token-b": { id: USER_B, email: "b@example.com", role: "authenticated" },
};

const VALID_PNG_DATA_URL =
  "data:image/png;base64," +
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString("base64");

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
 * In-memory fake Supabase query builder supporting `.select(cols, opts)`, `.eq()`,
 * `.or()` (ilike), multi-column `.order()`, `.range()`, and Storage signing.
 */
function createFakeSupabase({ resumes = [], objects = {} } = {}) {
  const objectMap = new Map(Object.entries(objects));
  const queryLog = [];
  const batchSignCalls = [];
  const singleSignCalls = [];
  let seq = 1;

  function makeClient(token) {
    const actor = TOKEN_TO_USER[token];
    if (!actor) throw new Error("Unauthenticated token");

    return {
      storage: {
        from(bucketName) {
          return {
            async createSignedUrl(path, expiresIn) {
              singleSignCalls.push({ bucketName, path, expiresIn, actorId: actor.id });
              if (!path.startsWith(`${actor.id}/`) || !objectMap.has(path)) {
                return { data: null, error: { status: 400, statusCode: "404", message: "Object not found" } };
              }
              return {
                data: { signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucketName}/${path}?token=s-${seq++}` },
                error: null,
              };
            },
            async createSignedUrls(paths, expiresIn) {
              batchSignCalls.push({ bucketName, paths: [...paths], expiresIn, actorId: actor.id });
              return {
                data: paths.map((path) =>
                  path.startsWith(`${actor.id}/`) && objectMap.has(path)
                    ? {
                        path,
                        signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucketName}/${path}?token=b-${seq++}`,
                        error: null,
                      }
                    : { path, signedUrl: null, error: "Object not found" }
                ),
                error: null,
              };
            },
          };
        },
      },

      from(table) {
        if (table !== "resumes") throw new Error(`Unexpected table ${table}`);
        const state = {
          columns: "*",
          countOpt: null,
          filters: [],
          orFilter: null,
          orders: [],
          range: null,
          mode: "many",
        };

        const exec = async () => {
          queryLog.push({
            ...state,
            filters: [...state.filters],
            orders: [...state.orders],
            actorId: actor.id,
          });

          let rows = resumes.filter(
            (r) =>
              r.user_id === actor.id &&
              state.filters.every(([col, val]) => String(r[col]) === String(val))
          );

          if (state.orFilter) {
            const clauses = state.orFilter.split(",").map((c) => {
              const m = c.match(/^(\w+)\.ilike\.%(.*)%$/i);
              return m ? { col: m[1], needle: m[2].toLowerCase() } : null;
            });
            rows = rows.filter((r) =>
              clauses.some((cl) => cl && String(r[cl.col] || "").toLowerCase().includes(cl.needle))
            );
          }

          if (state.orders.length > 0) {
            rows = [...rows].sort((a, b) => {
              for (const { col, ascending, nullsFirst } of state.orders) {
                const aNull = a[col] == null;
                const bNull = b[col] == null;
                if (aNull && bNull) continue;
                if (aNull) return nullsFirst ? -1 : 1;
                if (bNull) return nullsFirst ? 1 : -1;
                const av = String(a[col]);
                const bv = String(b[col]);
                const cmp = ascending ? av.localeCompare(bv) : bv.localeCompare(av);
                if (cmp !== 0) return cmp;
              }
              return 0;
            });
          }

          const totalCount = rows.length;

          if (state.range) {
            const [from, to] = state.range;
            rows = rows.slice(from, to + 1);
          }

          const project = (row) => {
            if (state.columns === "*") return { ...row };
            const cols = state.columns.split(",").map((c) => c.trim());
            const out = {};
            for (const c of cols) {
              if (Object.prototype.hasOwnProperty.call(row, c)) {
                out[c] = row[c];
              }
            }
            return out;
          };

          const projected = rows.map(project);
          if (state.mode === "maybeSingle") {
            return { data: projected[0] ?? null, error: null };
          }
          return {
            data: projected,
            count: state.countOpt === "exact" ? totalCount : null,
            error: null,
          };
        };

        const builder = {
          select(cols, opts) {
            state.columns = cols;
            state.countOpt = opts?.count ?? null;
            return builder;
          },
          eq(col, val) {
            state.filters.push([col, val]);
            return builder;
          },
          or(expr) {
            state.orFilter = expr;
            return builder;
          },
          order(col, { ascending = true, nullsFirst = !ascending } = {}) {
            state.orders.push({ col, ascending, nullsFirst });
            return builder;
          },
          range(from, to) {
            state.range = [from, to];
            return builder;
          },
          maybeSingle() {
            state.mode = "maybeSingle";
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
    queryLog,
    batchSignCalls,
    singleSignCalls,
    createUserClient: vi.fn((token) => makeClient(token)),
  };
}

function buildTestApp(fakeOpts) {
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

describe("Task 3.5 Checkpoint 1 — Resume list pagination, search, sort, summary view & smart signing", () => {
  const photoPath1 = `${USER_A}/${FILE_1}.png`;
  const photoPath2 = `${USER_A}/${FILE_2}.jpg`;
  const missingPath = `${USER_A}/${FILE_MISSING}.png`;

  const sampleResumes = [
    {
      id: "00000000-0000-4000-8000-000000000001",
      user_id: USER_A,
      title: "Frontend Engineer",
      full_name: "Ada Lovelace",
      role: "React Developer",
      email: "ada@example.com",
      template_id: "sidebar", // photo-supported
      accent_color: "#f97316",
      step_order: [1, 2, 3, 4, 5],
      section_titles: {},
      hide_skill_level: false,
      profile_photo: `storage:resume-photos/${photoPath1}`,
      created_at: "2026-01-01T10:00:00Z",
      updated_at: "2026-05-01T10:00:00Z",
      content: { summary: "Heavy content 1" },
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      user_id: USER_A,
      title: "Backend Architect",
      full_name: "Grace Hopper",
      role: "Distributed Systems",
      email: "grace@example.com",
      template_id: "modern", // NOT photo-supported
      accent_color: "#1e293b",
      step_order: [1, 2, 3, 4, 5],
      section_titles: {},
      hide_skill_level: false,
      profile_photo: `storage:resume-photos/${photoPath2}`,
      created_at: "2026-02-01T10:00:00Z",
      updated_at: "2026-05-01T10:00:00Z", // same updated_at as id ...001 to test deterministic tie-breaker!
      content: { summary: "Heavy content 2" },
    },
    {
      id: "00000000-0000-4000-8000-000000000003",
      user_id: USER_A,
      title: "Legacy Base64 Resume",
      full_name: "Alan Turing",
      role: "Cryptographer",
      email: "alan@example.com",
      template_id: "elegant", // photo-supported
      accent_color: "#7c3aed",
      step_order: [1, 2, 3, 4, 5],
      section_titles: {},
      hide_skill_level: false,
      profile_photo: VALID_PNG_DATA_URL,
      created_at: "2026-03-01T10:00:00Z",
      updated_at: "2026-04-01T10:00:00Z",
      content: { summary: "Heavy content 3" },
    },
    {
      id: "00000000-0000-4000-8000-000000000004",
      user_id: USER_A,
      title: "Missing Photo Resume",
      full_name: "Katherine Johnson",
      role: "Orbital Engineer",
      email: "kj@example.com",
      template_id: "helsinki", // photo-supported
      accent_color: "#1a1a1a",
      step_order: [1, 2, 3, 4, 5],
      section_titles: {},
      hide_skill_level: false,
      profile_photo: `storage:resume-photos/${missingPath}`,
      created_at: "2026-04-01T10:00:00Z",
      updated_at: "2026-03-01T10:00:00Z",
      content: { summary: "Heavy content 4" },
    },
    {
      id: "00000000-0000-4000-8000-000000000099",
      user_id: USER_B,
      title: "User B Private Frontend Resume",
      full_name: "Other User",
      role: "React Developer",
      email: "b@example.com",
      template_id: "sidebar",
      accent_color: "#000000",
      step_order: [1, 2, 3, 4, 5],
      section_titles: {},
      hide_skill_level: false,
      profile_photo: null,
      created_at: "2026-05-01T10:00:00Z",
      updated_at: "2026-05-02T10:00:00Z",
      content: { summary: "Private" },
    },
  ];

  const initialObjects = {
    [photoPath1]: { contentType: "image/png" },
    [photoPath2]: { contentType: "image/jpeg" },
  };

  it("preserves unpaginated GET /api/resumes compatibility, applies deterministic id tie-breaking, and signs only photo-supported templates", async () => {
    const { app, fake } = buildTestApp({ resumes: sampleResumes, objects: initialObjects });

    const res = await request(app).get("/api/resumes").set("Authorization", "Bearer token-a");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(4);

    // Deterministic tie-breaking: id ...002 comes before id ...001 when updated_at is equal
    expect(res.body.data.map((r) => r.id)).toEqual([
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000003",
      "00000000-0000-4000-8000-000000000004",
    ]);

    // Smart signing: ONLY sidebar (photoPath1) and helsinki (missingPath) were sent to createSignedUrls;
    // modern (photoPath2) was skipped!
    expect(fake.batchSignCalls).toHaveLength(1);
    expect(fake.batchSignCalls[0].paths).toEqual([photoPath1, missingPath]);

    // Non-photo template (`modern`) keeps `profile_photo` intact for duplication, sets `profile_photo_url: null`
    const modernRow = res.body.data[0];
    expect(modernRow.profile_photo).toBe(`storage:resume-photos/${photoPath2}`);
    expect(modernRow.profile_photo_url).toBeNull();

    // Photo-supported `sidebar` gets signed URL
    expect(res.body.data[1].profile_photo_url).toContain(`/sign/resume-photos/${photoPath1}`);
    // Legacy Base64 on photo-supported `elegant` remains compatible
    expect(res.body.data[2].profile_photo_url).toBe(VALID_PNG_DATA_URL);
    // Partial failure (missing object on `helsinki`) degrades gracefully to null without breaking list
    expect(res.body.data[3].profile_photo_url).toBeNull();

    // Full GET /api/resumes/:id still resolves signed URL even for non-photo template (`modern`)
    const singleRes = await request(app)
      .get("/api/resumes/00000000-0000-4000-8000-000000000002")
      .set("Authorization", "Bearer token-a");
    expect(singleRes.status).toBe(200);
    expect(singleRes.body.data.profile_photo_url).toContain(`/sign/resume-photos/${photoPath2}`);
  });

  it("supports opt-in pagination (default limit, custom limit/offset, max limit 50) inside data for apiClient compatibility", async () => {
    const { app } = buildTestApp({ resumes: sampleResumes, objects: initialObjects });

    // Default limit when only offset is supplied
    const defaultPage = await request(app)
      .get("/api/resumes?offset=0")
      .set("Authorization", "Bearer token-a");
    expect(defaultPage.status).toBe(200);
    expect(defaultPage.body.data.pagination).toEqual({
      limit: DEFAULT_RESUME_PAGE_LIMIT,
      offset: 0,
      total: 4,
      hasMore: false,
    });
    expect(defaultPage.body.data.items).toHaveLength(4);

    // Page 1 of 2 (limit=2, offset=0)
    const p1 = await request(app)
      .get("/api/resumes?limit=2&offset=0")
      .set("Authorization", "Bearer token-a");
    expect(p1.status).toBe(200);
    expect(p1.body.data.items).toHaveLength(2);
    expect(p1.body.data.pagination).toEqual({ limit: 2, offset: 0, total: 4, hasMore: true });

    // Page 2 of 2 (limit=2, offset=2)
    const p2 = await request(app)
      .get("/api/resumes?limit=2&offset=2")
      .set("Authorization", "Bearer token-a");
    expect(p2.status).toBe(200);
    expect(p2.body.data.items).toHaveLength(2);
    expect(p2.body.data.pagination).toEqual({ limit: 2, offset: 2, total: 4, hasMore: false });

    // Max limit (50) is accepted
    const maxPage = await request(app)
      .get(`/api/resumes?limit=${MAX_RESUME_PAGE_LIMIT}`)
      .set("Authorization", "Bearer token-a");
    expect(maxPage.status).toBe(200);
    expect(maxPage.body.data.pagination.limit).toBe(MAX_RESUME_PAGE_LIMIT);
  });

  it("rejects invalid query parameters with 400 VALIDATION_ERROR", async () => {
    const { app } = buildTestApp({ resumes: sampleResumes, objects: initialObjects });

    const invalidQueries = [
      "?limit=0",
      "?limit=-5",
      "?limit=51",
      "?limit=abc",
      "?limit=1.5",
      "?offset=-1",
      "?offset=nope",
      "?sort=invalid_sort",
      "?view=minimal",
      `?search=${"a".repeat(101)}`,
      "?unknownParam=1",
    ];

    for (const qs of invalidQueries) {
      const res = await request(app).get(`/api/resumes${qs}`).set("Authorization", "Bearer token-a");
      expect(res.status, `Expected 400 for ${qs}`).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("supports all sort options (updated_desc, created_desc, template_asc) and safe PostgREST search", async () => {
    expect(sanitizePostgrestSearch("React,id.eq.999)%_*'\\(test)")).toBe("React id.eq.999 test");

    const { app, fake } = buildTestApp({ resumes: sampleResumes, objects: initialObjects });

    // created_desc
    const byCreated = await request(app)
      .get("/api/resumes?sort=created_desc")
      .set("Authorization", "Bearer token-a");
    expect(byCreated.status).toBe(200);
    expect(byCreated.body.data.map((r) => r.id)).toEqual([
      "00000000-0000-4000-8000-000000000004",
      "00000000-0000-4000-8000-000000000003",
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000001",
    ]);

    // template_asc (elegant < helsinki < modern < sidebar)
    const byTemplate = await request(app)
      .get("/api/resumes?sort=template_asc")
      .set("Authorization", "Bearer token-a");
    expect(byTemplate.status).toBe(200);
    expect(byTemplate.body.data.map((r) => r.template_id)).toEqual([
      "elegant",
      "helsinki",
      "modern",
      "sidebar",
    ]);

    // Search matching role/title/full_name with ownership isolation (User B's React resume excluded)
    const searchRes = await request(app)
      .get("/api/resumes?search=React")
      .set("Authorization", "Bearer token-a");
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].title).toBe("Frontend Engineer");

    // Search with PostgREST metacharacters is safely sanitized
    const specialSearch = await request(app)
      .get(`/api/resumes?search=${encodeURIComponent("Frontend,id.eq.1)")}`)
      .set("Authorization", "Bearer token-a");
    expect(specialSearch.status).toBe(200);
    const lastQuery = fake.queryLog[fake.queryLog.length - 1];
    expect(lastQuery.orFilter).not.toContain(")");
    expect(lastQuery.orFilter.split(",")).toHaveLength(3); // exactly title, role, full_name
  });

  it("supports lightweight view=summary excluding content & profile_photo with zero Storage signing", async () => {
    const { app, fake } = buildTestApp({ resumes: sampleResumes, objects: initialObjects });

    const res = await request(app)
      .get("/api/resumes?view=summary&limit=10&offset=0")
      .set("Authorization", "Bearer token-a");

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(4);
    expect(res.body.data.pagination.total).toBe(4);
    expect(fake.batchSignCalls).toHaveLength(0);
    expect(fake.singleSignCalls).toHaveLength(0);

    for (const item of res.body.data.items) {
      expect(item.id).toBeTruthy();
      expect(item.title).toBeTruthy();
      expect(Object.prototype.hasOwnProperty.call(item, "content")).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(item, "profile_photo")).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(item, "profile_photo_url")).toBe(false);
    }

    // Auth required
    expect((await request(app).get("/api/resumes?view=summary")).status).toBe(401);

    // Ownership isolation for User B
    const userBRes = await request(app)
      .get("/api/resumes?view=summary")
      .set("Authorization", "Bearer token-b");
    expect(userBRes.status).toBe(200);
    expect(userBRes.body.data).toHaveLength(1);
    expect(userBRes.body.data[0].title).toBe("User B Private Frontend Resume");
  });

  it("enforces explicit nullsFirst:false ordering, rejects punctuation-only search with 400, and combines search + sort + pagination accurately", async () => {
    const resumesWithNullUpdated = [
      ...sampleResumes,
      {
        id: "00000000-0000-4000-8000-000000000005",
        user_id: USER_A,
        title: "Null Updated Engineer",
        full_name: "Null Tester",
        role: "Systems Engineer",
        email: "null@example.com",
        template_id: "modern",
        accent_color: "#000000",
        step_order: [1, 2, 3, 4, 5],
        section_titles: {},
        hide_skill_level: false,
        profile_photo: null,
        created_at: null,
        updated_at: null,
        content: {},
      },
    ];

    const { app, fake } = buildTestApp({ resumes: resumesWithNullUpdated, objects: initialObjects });

    // 1. Explicit nullsFirst: false puts NULL updated_at last (even with a higher UUID)
    const nullOrderRes = await request(app)
      .get("/api/resumes?sort=updated_desc")
      .set("Authorization", "Bearer token-a");
    expect(nullOrderRes.status).toBe(200);
    expect(nullOrderRes.body.data[nullOrderRes.body.data.length - 1].id).toBe(
      "00000000-0000-4000-8000-000000000005"
    );
    expect(fake.queryLog[fake.queryLog.length - 1].orders).toEqual([
      { col: "updated_at", ascending: false, nullsFirst: false },
      { col: "id", ascending: false, nullsFirst: true },
    ]);

    // created_desc also sets nullsFirst: false
    const createdNullRes = await request(app)
      .get("/api/resumes?sort=created_desc")
      .set("Authorization", "Bearer token-a");
    expect(createdNullRes.status).toBe(200);
    expect(createdNullRes.body.data[createdNullRes.body.data.length - 1].id).toBe(
      "00000000-0000-4000-8000-000000000005"
    );
    expect(fake.queryLog[fake.queryLog.length - 1].orders[0]).toEqual({
      col: "created_at",
      ascending: false,
      nullsFirst: false,
    });

    // 2. Search containing only stripped characters returns 400 VALIDATION_ERROR (never unfiltered list)
    for (const badSearch of [",,,", "%_*()", "'\"\\\\"]) {
      const badRes = await request(app)
        .get(`/api/resumes?search=${encodeURIComponent(badSearch)}`)
        .set("Authorization", "Bearer token-a");
      expect(badRes.status, `Expected 400 for search=${badSearch}`).toBe(400);
      expect(badRes.body.error.code).toBe("VALIDATION_ERROR");
    }

    // 3. Combined search + sort + limit + offset:
    // Matching "Engineer" for User A -> 3 rows:
    //   - helsinki (role: "Orbital Engineer", id ...004)
    //   - modern   (title: "Null Updated Engineer", id ...005)
    //   - sidebar  (title: "Frontend Engineer", id ...001)
    const page1 = await request(app)
      .get("/api/resumes?search=Engineer&sort=template_asc&limit=2&offset=0")
      .set("Authorization", "Bearer token-a");
    expect(page1.status).toBe(200);
    expect(page1.body.data.pagination).toEqual({
      limit: 2,
      offset: 0,
      total: 3,
      hasMore: true,
    });
    expect(page1.body.data.items.map((r) => r.template_id)).toEqual(["helsinki", "modern"]);
    expect(fake.queryLog[fake.queryLog.length - 1].orders).toEqual([
      { col: "template_id", ascending: true, nullsFirst: false },
      { col: "updated_at", ascending: false, nullsFirst: false },
      { col: "id", ascending: false, nullsFirst: true },
    ]);

    const page2 = await request(app)
      .get("/api/resumes?search=Engineer&sort=template_asc&limit=2&offset=2")
      .set("Authorization", "Bearer token-a");
    expect(page2.status).toBe(200);
    expect(page2.body.data.pagination).toEqual({
      limit: 2,
      offset: 2,
      total: 3,
      hasMore: false,
    });
    expect(page2.body.data.items.map((r) => r.template_id)).toEqual(["sidebar"]);
  });
});
