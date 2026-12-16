import { apiDelete, apiGet, apiPatch, apiPost } from "./apiClient";

/**
 * List resumes owned by the authenticated user.
 * - With no parameters: calls `GET /api/resumes` and returns an array (backward-compatible).
 * - With query parameters (`limit`, `offset`, `sort`, `search`, `view`):
 *   appends validated query params and returns `{ items, pagination }` when paginated
 *   or an array when unpaginated.
 */
export async function listResumes(params) {
  if (!params || typeof params !== "object") {
    return await apiGet("/api/resumes");
  }

  const searchParams = new URLSearchParams();
  if (params.limit !== undefined && params.limit !== null) {
    searchParams.set("limit", String(params.limit));
  }
  if (params.offset !== undefined && params.offset !== null) {
    searchParams.set("offset", String(params.offset));
  }
  if (typeof params.sort === "string" && params.sort.trim()) {
    searchParams.set("sort", params.sort.trim());
  }
  if (typeof params.search === "string" && params.search.trim()) {
    searchParams.set("search", params.search.trim());
  }
  if (typeof params.view === "string" && params.view.trim()) {
    searchParams.set("view", params.view.trim());
  }

  const qs = searchParams.toString();
  return await apiGet(qs ? `/api/resumes?${qs}` : "/api/resumes");
}

/**
 * List lightweight resume summaries (`view=summary`, no `content` or `profile_photo`)
 * for pickers such as SkillGapAnalyzer.
 */
export async function listResumeSummaries({ limit = 50, offset = 0, sort = "updated_desc", search } = {}) {
  const res = await listResumes({
    view: "summary",
    limit,
    offset,
    sort,
    ...(typeof search === "string" && search.trim() ? { search: search.trim() } : {}),
  });
  if (res && typeof res === "object" && Array.isArray(res.items)) {
    return res;
  }
  const items = Array.isArray(res) ? res : [];
  return {
    items,
    pagination: {
      limit,
      offset,
      total: items.length,
      hasMore: false,
    },
  };
}

/** Retrieve a single resume by ID for the authenticated user. */
export async function getResumeById(id) {
  return await apiGet(`/api/resumes/${encodeURIComponent(id)}`);
}

/** Create a new resume owned by the authenticated user. */
export async function createResume(payload) {
  return await apiPost("/api/resumes", payload);
}

/** Update an existing resume owned by the authenticated user. */
export async function updateResume(id, payload) {
  return await apiPatch(`/api/resumes/${encodeURIComponent(id)}`, payload);
}

/** Delete an existing resume owned by the authenticated user. */
export async function deleteResume(id) {
  return await apiDelete(`/api/resumes/${encodeURIComponent(id)}`);
}

/**
 * Upload a profile photo (PNG, JPEG, or WebP, max 2 MB) to private Supabase Storage
 * via the Express backend. Returns `{ profile_photo, profile_photo_url, expires_in }`.
 */
export async function uploadProfilePhoto(file) {
  const formData = new FormData();
  formData.append("file", file);
  return await apiPost("/api/resumes/profile-photo", formData);
}

/**
 * Request a refreshed temporary signed URL for an owned persistent Storage photo reference.
 * Returns `{ profile_photo_url, expires_in }`.
 */
export async function refreshProfilePhotoUrl(photoRef) {
  return await apiPost("/api/resumes/profile-photo/signed-url", {
    profile_photo: photoRef,
  });
}
