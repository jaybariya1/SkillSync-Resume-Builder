import { apiDelete, apiGet, apiPatch, apiPost } from "./apiClient";

/** List all resumes owned by the authenticated user (ordered by updated_at DESC). */
export async function listResumes() {
  return await apiGet("/api/resumes");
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
