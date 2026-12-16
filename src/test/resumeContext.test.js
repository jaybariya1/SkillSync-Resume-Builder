import { describe, it, expect } from "vitest";
import { buildPayload, rowToResumeData } from "../lib/resumePayload";
import {
  normalizeResumeData,
  isStoragePhotoRef,
  isSupabaseSignedUrl,
} from "../lib/resumeSchema";

describe("resumePayload mappers", () => {
  it("buildPayload separates top-level columns from content blob", () => {
    const input = {
      id: "res-123",
      title: "Frontend Engineer",
      firstName: "Ada",
      lastName: "Lovelace",
      role: "Staff Engineer",
      email: "ada@example.com",
      phone: "123-456-7890",
      location: "London, UK",
      summary: "<p>Builder</p>",
      templateId: "sidebar",
      accentColor: "#f97316",
      stepOrder: [2, 1, 3, 4, 5],
      sectionTitles: { 1: "About" },
      hideSkillLevel: true,
      profilePhoto: "data:image/png;base64,abc",
      experience: [{ id: "e1", title: "Engineer", company: "Analytical" }],
      skills: [{ id: "s1", name: "Math", level: 3 }],
    };

    const payload = buildPayload(input, "user-1");

    expect(payload.user_id).toBe("user-1");
    expect(payload.title).toBe("Frontend Engineer");
    expect(payload.full_name).toBe("Ada Lovelace");
    expect(payload.role).toBe("Staff Engineer");
    expect(payload.email).toBe("ada@example.com");
    expect(payload.template_id).toBe("sidebar");
    expect(payload.accent_color).toBe("#f97316");
    expect(payload.step_order).toEqual([2, 1, 3, 4, 5]);
    expect(payload.section_titles).toEqual({ 1: "About" });
    expect(payload.hide_skill_level).toBe(true);
    expect(payload.profile_photo).toBe("data:image/png;base64,abc");
    expect(payload.content).toEqual({
      phone: "123-456-7890",
      location: "London, UK",
      summary: "<p>Builder</p>",
      experience: [{ id: "e1", title: "Engineer", company: "Analytical" }],
      skills: [{ id: "s1", name: "Math", level: 3 }],
    });
    expect(payload.content.id).toBeUndefined();
    expect(payload.content.firstName).toBeUndefined();
  });

  it("buildPayload applies defaults for empty fields", () => {
    const payload = buildPayload({}, "user-2");

    expect(payload.title).toBe("Untitled Resume");
    expect(payload.full_name).toBeNull();
    expect(payload.step_order).toEqual([1, 2, 3, 4, 5]);
    expect(payload.section_titles).toEqual({});
    expect(payload.hide_skill_level).toBe(false);
  });

  it("rowToResumeData reconstructs flat resume state with top-level precedence", () => {
    const row = {
      id: "res-456",
      title: "Backend Resume",
      full_name: "Grace Brewster Hopper",
      role: "Systems Architect",
      email: "grace@example.com",
      template_id: "modern",
      accent_color: "#1e293b",
      step_order: [1, 2, 3, 4, 5],
      section_titles: { 2: "Work" },
      hide_skill_level: false,
      profile_photo: "",
      content: {
        phone: "555-0100",
        summary: "Compiler pioneer",
        role: "Stale Role",
        experience: [{ id: "1", title: "Admiral" }],
      },
    };

    const data = rowToResumeData(row);

    expect(data.id).toBe("res-456");
    expect(data.firstName).toBe("Grace");
    expect(data.lastName).toBe("Brewster Hopper");
    expect(data.role).toBe("Systems Architect");
    expect(data.phone).toBe("555-0100");
    expect(data.experience).toMatchObject([
      { id: "1", title: "Admiral", company: "", current: false },
    ]);
  });
});

describe("Profile photo Storage ref vs display URL data layer (Task 3.4 Checkpoint 1)", () => {
  const LEGACY_BASE64 = "data:image/png;base64,iVBORw0KGgo=";
  const LEGACY_HTTPS = "https://cdn.example.com/avatar.jpg";
  const STORAGE_REF =
    "storage:resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png";
  const SIGNED_URL =
    "https://example.supabase.co/storage/v1/object/sign/resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png?token=expiring";

  it("identifies Storage references and temporary Supabase signed URLs accurately", () => {
    expect(isStoragePhotoRef(STORAGE_REF)).toBe(true);
    expect(isStoragePhotoRef(LEGACY_BASE64)).toBe(false);
    expect(isStoragePhotoRef(LEGACY_HTTPS)).toBe(false);
    expect(isStoragePhotoRef(null)).toBe(false);

    expect(isSupabaseSignedUrl(SIGNED_URL)).toBe(true);
    expect(isSupabaseSignedUrl(LEGACY_HTTPS)).toBe(false);
    expect(isSupabaseSignedUrl(STORAGE_REF)).toBe(false);
    expect(isSupabaseSignedUrl("")).toBe(false);
  });

  it("preserves legacy Base64 and HTTPS photos across normalizeResumeData -> buildPayload when profilePhotoRef is omitted or undefined", () => {
    const normBase64 = normalizeResumeData({ title: "T1", profilePhoto: LEGACY_BASE64 });
    expect(normBase64.profilePhoto).toBe(LEGACY_BASE64);
    expect(normBase64.profilePhotoRef).toBe(LEGACY_BASE64);
    expect(normBase64.showPhoto).toBe(true);
    const payloadBase64 = buildPayload(normBase64);
    expect(payloadBase64.profile_photo).toBe(LEGACY_BASE64);
    expect(Object.prototype.hasOwnProperty.call(payloadBase64.content, "profilePhoto")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(payloadBase64.content, "profilePhotoRef")).toBe(false);

    const normHttps = normalizeResumeData({
      title: "T2",
      profilePhoto: LEGACY_HTTPS,
      profilePhotoRef: undefined,
    });
    expect(normHttps.profilePhoto).toBe(LEGACY_HTTPS);
    expect(normHttps.profilePhotoRef).toBe(LEGACY_HTTPS);
    const payloadHttps = buildPayload(normHttps);
    expect(payloadHttps.profile_photo).toBe(LEGACY_HTTPS);
    expect(Object.prototype.hasOwnProperty.call(payloadHttps.content, "profilePhoto")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(payloadHttps.content, "profilePhotoRef")).toBe(false);
  });

  it("hydrates and persists Storage references with signed URLs, handles signing failures, and never exposes raw storage refs as image URLs", () => {
    // 1. Storage ref + signed URL from backend row
    const hydrated = rowToResumeData({
      id: "r1",
      title: "Storage Resume",
      profile_photo: STORAGE_REF,
      profile_photo_url: SIGNED_URL,
      content: {},
    });
    expect(hydrated.profilePhotoRef).toBe(STORAGE_REF);
    expect(hydrated.profilePhoto).toBe(SIGNED_URL);
    expect(hydrated.showPhoto).toBe(true);
    const saved = buildPayload(hydrated);
    expect(saved.profile_photo).toBe(STORAGE_REF);
    expect(Object.prototype.hasOwnProperty.call(saved.content, "profilePhoto")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(saved.content, "profilePhotoRef")).toBe(false);

    // 2. Storage ref + null signed URL (temporary signing failure) -> ref preserved, display URL empty
    const signFailed = rowToResumeData({
      id: "r2",
      title: "Outage Resume",
      profile_photo: STORAGE_REF,
      profile_photo_url: null,
      content: {},
    });
    expect(signFailed.profilePhotoRef).toBe(STORAGE_REF);
    expect(signFailed.profilePhoto).toBe("");
    expect(signFailed.showPhoto).toBe(true);
    expect(buildPayload(signFailed).profile_photo).toBe(STORAGE_REF);

    // 3. Raw Storage ref passed only via profilePhoto -> never exposed as display URL, still persisted as ref
    const rawStorageOnly = normalizeResumeData({ title: "Raw Storage", profilePhoto: STORAGE_REF });
    expect(rawStorageOnly.profilePhoto).toBe("");
    expect(rawStorageOnly.profilePhotoRef).toBe(STORAGE_REF);
    expect(buildPayload(rawStorageOnly).profile_photo).toBe(STORAGE_REF);
  });

  it("never persists temporary Supabase signed URLs and handles explicit photo removal cleanly", () => {
    // Signed URL alone -> still displays, never persisted
    const signedOnly = normalizeResumeData({ title: "Signed Only", profilePhoto: SIGNED_URL });
    expect(signedOnly.profilePhoto).toBe(SIGNED_URL);
    expect(signedOnly.profilePhotoRef).toBe("");
    expect(buildPayload(signedOnly).profile_photo).toBeNull();
    expect(buildPayload({ title: "Direct Signed", profilePhoto: SIGNED_URL }).profile_photo).toBeNull();

    // Explicit removal ("" or null) clears both profilePhotoRef and stale profilePhoto, persisting null
    const removedEmpty = normalizeResumeData({
      title: "Removed",
      profilePhoto: LEGACY_BASE64,
      profilePhotoRef: "",
    });
    expect(removedEmpty.profilePhotoRef).toBe("");
    expect(removedEmpty.profilePhoto).toBe("");
    expect(buildPayload(removedEmpty).profile_photo).toBeNull();

    const removedNull = normalizeResumeData({
      title: "Removed Null",
      profilePhoto: SIGNED_URL,
      profilePhotoRef: null,
    });
    expect(removedNull.profilePhotoRef).toBe("");
    expect(removedNull.profilePhoto).toBe("");
    expect(buildPayload(removedNull).profile_photo).toBeNull();
  });

  it("preserves direct legacy buildPayload() callers that supply only profilePhoto", () => {
    expect(buildPayload({ title: "B64", profilePhoto: LEGACY_BASE64 }).profile_photo).toBe(LEGACY_BASE64);
    expect(buildPayload({ title: "URL", profilePhoto: LEGACY_HTTPS }).profile_photo).toBe(LEGACY_HTTPS);
    expect(buildPayload({ title: "Empty", profilePhoto: "" }).profile_photo).toBeNull();
  });
});
