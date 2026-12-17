import React, { useContext } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockResumeApi = vi.hoisted(() => ({
  listResumes: vi.fn(),
  getResumeById: vi.fn(),
  createResume: vi.fn(),
  updateResume: vi.fn(),
  deleteResume: vi.fn(),
  uploadProfilePhoto: vi.fn(),
  refreshProfilePhotoUrl: vi.fn(),
}));

vi.mock("../services/resumeApi", () => ({
  listResumes: (...args) => mockResumeApi.listResumes(...args),
  getResumeById: (...args) => mockResumeApi.getResumeById(...args),
  createResume: (...args) => mockResumeApi.createResume(...args),
  updateResume: (...args) => mockResumeApi.updateResume(...args),
  deleteResume: (...args) => mockResumeApi.deleteResume(...args),
  uploadProfilePhoto: (...args) => mockResumeApi.uploadProfilePhoto(...args),
  refreshProfilePhotoUrl: (...args) => mockResumeApi.refreshProfilePhotoUrl(...args),
}));

vi.mock("../services/skillGapAnalyzer", () => ({
  loadSkillGapAnalyses: vi.fn().mockResolvedValue([]),
}));

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: {
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
  },
}));

vi.mock("../context/AuthContext.jsx", () => ({
  useAuth: () => ({
    user: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "dev@example.com" },
    profile: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", full_name: "Dev User" },
    loading: false,
  }),
}));

import { ResumeInfoContext, ResumeInfoProvider } from "../context/ResumeInfoContext";
import PersonalInfoStep from "../components/resume/steps/PersonalInfoStep";
import ResumePreview from "../components/resume/ResumePreview";
import ResumeEditor from "../components/resume/ResumeEditor";
import Dashboard from "../pages/Dashboard";
import { ToastProvider } from "../components/ui/toast.jsx";
import { exportPDF } from "../hooks/useExport";

const STORAGE_REF_1 =
  "storage:resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png";
const STORAGE_REF_2 =
  "storage:resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/22222222-2222-4222-8222-222222222222.jpg";
const SIGNED_URL_1 =
  "https://example.supabase.co/storage/v1/object/sign/resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png?token=sig1";
const SIGNED_URL_1_REFRESHED =
  "https://example.supabase.co/storage/v1/object/sign/resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png?token=sig1-new";
const SIGNED_URL_2 =
  "https://example.supabase.co/storage/v1/object/sign/resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/22222222-2222-4222-8222-222222222222.jpg?token=sig2";
const LEGACY_BASE64 = "data:image/png;base64,iVBORw0KGgo=";
const LEGACY_HTTPS = "https://cdn.example.com/legacy-avatar.jpg";

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function StateInspector({ initialPatch, onState }) {
  const ctx = useContext(ResumeInfoContext);
  const initialized = React.useRef(false);
  React.useEffect(() => {
    if (!initialized.current && initialPatch) {
      initialized.current = true;
      ctx.setResumeData((prev) => ({ ...prev, ...initialPatch }));
    }
  }, [ctx, initialPatch]);

  React.useEffect(() => {
    onState?.(ctx.resumeData, ctx);
  }, [ctx, ctx.resumeData, onState]);

  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

afterEach(() => {
  cleanup();
});

describe("PersonalInfoStep — multipart Storage upload, validation & race protection", () => {
  it("uploads valid PNG/JPEG/WebP via uploadProfilePhoto and updates both profilePhotoRef and profilePhoto", async () => {
    let latestState = null;
    mockResumeApi.uploadProfilePhoto.mockResolvedValueOnce({
      profile_photo: STORAGE_REF_1,
      profile_photo_url: SIGNED_URL_1,
      expires_in: 3600,
    });

    const { container } = render(
      <ResumeInfoProvider>
        <StateInspector
          initialPatch={{ templateId: "sidebar", firstName: "Ada" }}
          onState={(s) => {
            latestState = s;
          }}
        />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput.getAttribute("accept")).toBe("image/png,image/jpeg,image/webp");

    const file = new File(["png-bytes"], "avatar.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(mockResumeApi.uploadProfilePhoto).toHaveBeenCalledTimes(1);
      expect(latestState.profilePhotoRef).toBe(STORAGE_REF_1);
      expect(latestState.profilePhoto).toBe(SIGNED_URL_1);
      expect(latestState.showPhoto).toBe(true);
      expect(latestState.firstName).toBe("Ada");
    });
  });

  it("rejects GIF, SVG, and files over 2 MB client-side without calling uploadProfilePhoto", async () => {
    const { container } = render(
      <ResumeInfoProvider>
        <StateInspector initialPatch={{ templateId: "sidebar" }} />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    const fileInput = container.querySelector('input[type="file"]');

    fireEvent.change(fileInput, {
      target: { files: [new File(["gif"], "anim.gif", { type: "image/gif" })] },
    });
    expect(screen.getByText(/PNG, JPEG, or WebP/i)).toBeTruthy();

    fireEvent.change(fileInput, {
      target: { files: [new File(["<svg/>"], "vec.svg", { type: "image/svg+xml" })] },
    });
    expect(screen.getByText(/PNG, JPEG, or WebP/i)).toBeTruthy();

    const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "huge.png", {
      type: "image/png",
    });
    fireEvent.change(fileInput, { target: { files: [oversized] } });
    expect(screen.getByText(/smaller than 2 MB/i)).toBeTruthy();

    expect(mockResumeApi.uploadProfilePhoto).not.toHaveBeenCalled();
  });

  it("preserves existing photo and reference on upload failure, and clears both on explicit removal", async () => {
    let latestState = null;
    mockResumeApi.uploadProfilePhoto.mockRejectedValueOnce(new Error("Upload rate limit exceeded"));

    const { container } = render(
      <ResumeInfoProvider>
        <StateInspector
          initialPatch={{
            templateId: "sidebar",
            profilePhotoRef: STORAGE_REF_1,
            profilePhoto: SIGNED_URL_1,
            showPhoto: true,
          }}
          onState={(s) => {
            latestState = s;
          }}
        />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    await waitFor(() => expect(latestState?.profilePhotoRef).toBe(STORAGE_REF_1));

    const fileInput = container.querySelector('input[type="file"]');
    fireEvent.change(fileInput, {
      target: { files: [new File(["jpg"], "new.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("Failed to upload photo. Please try again.");
    });
    expect(document.body.textContent).not.toContain("Upload rate limit exceeded");
    expect(latestState.profilePhotoRef).toBe(STORAGE_REF_1);
    expect(latestState.profilePhoto).toBe(SIGNED_URL_1);

    // Explicit removal clears both values
    fireEvent.click(screen.getByRole("button", { name: /remove photo/i }));
    await waitFor(() => {
      expect(latestState.profilePhotoRef).toBe("");
      expect(latestState.profilePhoto).toBe("");
    });
  });

  it("prevents an older in-flight upload response from overwriting explicit removal", async () => {
    let latestState = null;
    const deferredUpload = createDeferred();
    mockResumeApi.uploadProfilePhoto.mockReturnValueOnce(deferredUpload.promise);

    const { container } = render(
      <ResumeInfoProvider>
        <StateInspector
          initialPatch={{
            templateId: "sidebar",
            profilePhotoRef: STORAGE_REF_1,
            profilePhoto: SIGNED_URL_1,
          }}
          onState={(s) => {
            latestState = s;
          }}
        />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    await waitFor(() => expect(latestState?.profilePhotoRef).toBe(STORAGE_REF_1));

    // Start upload
    const fileInput = container.querySelector('input[type="file"]');
    fireEvent.change(fileInput, {
      target: { files: [new File(["webp"], "new.webp", { type: "image/webp" })] },
    });
    await waitFor(() => expect(mockResumeApi.uploadProfilePhoto).toHaveBeenCalledTimes(1));

    // User clicks Remove Photo while upload is still pending
    fireEvent.click(screen.getByRole("button", { name: /remove photo/i }));
    await waitFor(() => {
      expect(latestState.profilePhotoRef).toBe("");
      expect(latestState.profilePhoto).toBe("");
    });

    // Old upload resolves late — must be ignored
    await act(async () => {
      deferredUpload.resolve({
        profile_photo: STORAGE_REF_2,
        profile_photo_url: SIGNED_URL_2,
        expires_in: 3600,
      });
      await Promise.resolve();
    });

    expect(latestState.profilePhotoRef).toBe("");
    expect(latestState.profilePhoto).toBe("");
  });
});

describe("Dashboard — photo thumbnail display & reference-based duplication", () => {
  it("renders signed URLs for Storage refs, preserves legacy Base64/HTTPS, omits raw storage refs, and duplicates by persistent ref", async () => {
    const resumes = [
      {
        id: "res-storage-ok",
        title: "Storage Signed Resume",
        full_name: "Alice Storage",
        role: "Engineer",
        email: "alice@example.com",
        template_id: "sidebar",
        accent_color: "#f97316",
        step_order: [1, 2, 3, 4, 5],
        section_titles: {},
        hide_skill_level: false,
        profile_photo: STORAGE_REF_1,
        profile_photo_url: SIGNED_URL_1,
        updated_at: "2026-06-04T00:00:00Z",
        content: { showPhoto: true },
      },
      {
        id: "res-storage-null",
        title: "Storage Null URL Resume",
        full_name: "Bob Outage",
        role: "Engineer",
        email: "bob@example.com",
        template_id: "sidebar",
        accent_color: "#f97316",
        step_order: [1, 2, 3, 4, 5],
        section_titles: {},
        hide_skill_level: false,
        profile_photo: STORAGE_REF_2,
        profile_photo_url: null,
        updated_at: "2026-06-03T00:00:00Z",
        content: { showPhoto: true },
      },
      {
        id: "res-legacy-b64",
        title: "Legacy Base64 Resume",
        full_name: "Cara Legacy",
        role: "Engineer",
        email: "cara@example.com",
        template_id: "sidebar",
        accent_color: "#f97316",
        step_order: [1, 2, 3, 4, 5],
        section_titles: {},
        hide_skill_level: false,
        profile_photo: LEGACY_BASE64,
        profile_photo_url: LEGACY_BASE64,
        updated_at: "2026-06-02T00:00:00Z",
        content: { showPhoto: true },
      },
      {
        id: "res-legacy-https",
        title: "Legacy HTTPS Resume",
        full_name: "Dan External",
        role: "Engineer",
        email: "dan@example.com",
        template_id: "sidebar",
        accent_color: "#f97316",
        step_order: [1, 2, 3, 4, 5],
        section_titles: {},
        hide_skill_level: false,
        profile_photo: LEGACY_HTTPS,
        profile_photo_url: LEGACY_HTTPS,
        updated_at: "2026-06-01T00:00:00Z",
        content: { showPhoto: true },
      },
    ];

    const copied = {
      ...resumes[0],
      id: "res-storage-copy",
      title: "Storage Signed Resume (Copy)",
    };
    mockResumeApi.listResumes
      .mockResolvedValueOnce({
        items: resumes,
        pagination: { limit: 12, offset: 0, total: resumes.length, hasMore: false },
      })
      .mockResolvedValueOnce({
        items: [copied, ...resumes],
        pagination: { limit: 12, offset: 0, total: resumes.length + 1, hasMore: false },
      });
    mockResumeApi.getResumeById.mockResolvedValueOnce(resumes[0]);
    mockResumeApi.createResume.mockResolvedValueOnce(copied);

    const { container } = render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Storage Signed Resume")).toBeTruthy());

    const srcs = Array.from(container.querySelectorAll("img")).map((img) => img.getAttribute("src"));
    expect(srcs).toContain(SIGNED_URL_1);
    expect(srcs).toContain(LEGACY_BASE64);
    expect(srcs).toContain(LEGACY_HTTPS);
    // Raw storage: ref must NEVER appear as an <img src>
    expect(srcs.some((s) => s && s.startsWith("storage:"))).toBe(false);

    // Duplicate first card (Storage Signed Resume) -> sends persistent STORAGE_REF_1, NEVER SIGNED_URL_1
    const copyButtons = screen.getAllByRole("button", { name: /copy resume/i });
    fireEvent.click(copyButtons[0]);

    await waitFor(() => expect(mockResumeApi.createResume).toHaveBeenCalledTimes(1));
    const dupPayload = mockResumeApi.createResume.mock.calls[0][0];
    expect(dupPayload.profile_photo).toBe(STORAGE_REF_1);
    expect(dupPayload.profile_photo).not.toBe(SIGNED_URL_1);
    expect(mockResumeApi.uploadProfilePhoto).not.toHaveBeenCalled();
  });
});

describe("Signed URL refresh on image errors & autosave isolation", () => {
  it("refreshes a Storage-backed photo once on image error, ignores legacy photos, and preserves ref on refresh failure", async () => {
    let latestState = null;
    mockResumeApi.refreshProfilePhotoUrl.mockResolvedValueOnce({
      profile_photo_url: SIGNED_URL_1_REFRESHED,
      expires_in: 3600,
    });

    const { container } = render(
      <ResumeInfoProvider>
        <StateInspector
          initialPatch={{
            templateId: "sidebar",
            profilePhotoRef: STORAGE_REF_1,
            profilePhoto: SIGNED_URL_1,
            showPhoto: true,
          }}
          onState={(s) => {
            latestState = s;
          }}
        />
        <PersonalInfoStep />
        <ResumePreview selectedId="sidebar" />
      </ResumeInfoProvider>
    );

    await waitFor(() => expect(latestState?.profilePhoto).toBe(SIGNED_URL_1));

    const previewImg = container.querySelector('img[alt="Profile preview"]');
    fireEvent.error(previewImg);

    await waitFor(() => {
      expect(mockResumeApi.refreshProfilePhotoUrl).toHaveBeenCalledTimes(1);
      expect(mockResumeApi.refreshProfilePhotoUrl).toHaveBeenCalledWith(STORAGE_REF_1);
      expect(latestState.profilePhoto).toBe(SIGNED_URL_1_REFRESHED);
      expect(latestState.profilePhotoRef).toBe(STORAGE_REF_1);
    });

    // Second error on the same failed cycle (without load) must NOT trigger an infinite retry loop
    fireEvent.error(previewImg);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockResumeApi.refreshProfilePhotoUrl).toHaveBeenCalledTimes(1);

    // Once the refreshed image loads successfully, a later expiration in the same session CAN refresh again
    const SIGNED_URL_1_LATER = `${SIGNED_URL_1_REFRESHED}-later`;
    mockResumeApi.refreshProfilePhotoUrl.mockResolvedValueOnce({
      profile_photo_url: SIGNED_URL_1_LATER,
      expires_in: 3600,
    });
    fireEvent.load(previewImg);
    fireEvent.error(previewImg);

    await waitFor(() => {
      expect(mockResumeApi.refreshProfilePhotoUrl).toHaveBeenCalledTimes(2);
      expect(latestState.profilePhoto).toBe(SIGNED_URL_1_LATER);
      expect(latestState.profilePhotoRef).toBe(STORAGE_REF_1);
    });
  });

  it("does not trigger refresh for legacy photos, preserves ref on refresh failure, and blocks stale refresh from overwriting a newer selection", async () => {
    let latestState = null;
    let latestCtx = null;

    render(
      <ResumeInfoProvider>
        <StateInspector
          initialPatch={{
            templateId: "sidebar",
            profilePhotoRef: LEGACY_BASE64,
            profilePhoto: LEGACY_BASE64,
            showPhoto: true,
          }}
          onState={(s, ctx) => {
            latestState = s;
            latestCtx = ctx;
          }}
        />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    await waitFor(() => expect(latestState?.profilePhoto).toBe(LEGACY_BASE64));

    // Legacy Base64 and HTTPS must NOT call refreshProfilePhotoUrl
    await act(async () => {
      await latestCtx.refreshPhotoUrl(LEGACY_BASE64);
      await latestCtx.refreshPhotoUrl(LEGACY_HTTPS);
    });
    expect(mockResumeApi.refreshProfilePhotoUrl).not.toHaveBeenCalled();

    // Refresh failure clears display profilePhoto while preserving profilePhotoRef
    mockResumeApi.refreshProfilePhotoUrl.mockRejectedValueOnce(new Error("404 not found"));
    act(() => {
      latestCtx.setResumeData((prev) => ({
        ...prev,
        profilePhotoRef: STORAGE_REF_1,
        profilePhoto: SIGNED_URL_1,
      }));
    });
    await waitFor(() => expect(latestState.profilePhotoRef).toBe(STORAGE_REF_1));

    await act(async () => {
      await latestCtx.refreshPhotoUrl(STORAGE_REF_1);
    });
    expect(latestState.profilePhoto).toBe("");
    expect(latestState.profilePhotoRef).toBe(STORAGE_REF_1);

    // Stale refresh response cannot overwrite a newer selection
    const deferredRefresh = createDeferred();
    mockResumeApi.refreshProfilePhotoUrl.mockReturnValueOnce(deferredRefresh.promise);

    act(() => {
      latestCtx.setResumeData((prev) => ({
        ...prev,
        profilePhotoRef: STORAGE_REF_2,
        profilePhoto: SIGNED_URL_2,
      }));
    });
    await waitFor(() => expect(latestState.profilePhotoRef).toBe(STORAGE_REF_2));

    const refreshPromise = latestCtx.refreshPhotoUrl(STORAGE_REF_2);

    // User switches to a different photo (or removes it) while refresh is in flight
    act(() => {
      latestCtx.setResumeData((prev) => ({
        ...prev,
        profilePhotoRef: "",
        profilePhoto: "",
      }));
    });

    await act(async () => {
      deferredRefresh.resolve({ profile_photo_url: SIGNED_URL_2, expires_in: 3600 });
      await refreshPromise;
    });

    expect(latestState.profilePhotoRef).toBe("");
    expect(latestState.profilePhoto).toBe("");
  });

  it("does not trigger redundant autosave PATCH writes when a display-only signed URL refreshes in ResumeEditor", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockResumeApi.getResumeById.mockResolvedValueOnce({
        id: "res-edit-1",
        title: "Editor Photo Resume",
        full_name: "Ada Lovelace",
        role: "Engineer",
        email: "ada@example.com",
        template_id: "sidebar",
        accent_color: "#f97316",
        step_order: [1, 2, 3, 4, 5],
        section_titles: {},
        hide_skill_level: false,
        profile_photo: STORAGE_REF_1,
        profile_photo_url: SIGNED_URL_1,
        content: { showPhoto: true },
      });
      mockResumeApi.refreshProfilePhotoUrl.mockResolvedValueOnce({
        profile_photo_url: SIGNED_URL_1_REFRESHED,
        expires_in: 3600,
      });

      const { container } = render(
        <ToastProvider>
          <MemoryRouter initialEntries={["/resume/res-edit-1"]}>
            <ResumeInfoProvider>
              <Routes>
                <Route path="/resume/:id" element={<ResumeEditor mode="edit" />} />
              </Routes>
            </ResumeInfoProvider>
          </MemoryRouter>
        </ToastProvider>
      );

      await waitFor(() => {
        const img = container.querySelector(`img[src="${SIGNED_URL_1}"]`);
        expect(img).toBeTruthy();
      });

      // Trigger image error -> signed URL refreshes
      const img = container.querySelector(`img[src="${SIGNED_URL_1}"]`);
      fireEvent.error(img);

      await waitFor(() => {
        expect(container.querySelector(`img[src="${SIGNED_URL_1_REFRESHED}"]`)).toBeTruthy();
      });

      // Advance past the 1500ms autosave debounce window
      await act(async () => {
        vi.advanceTimersByTime(2500);
        await Promise.resolve();
      });

      expect(mockResumeApi.updateResume).not.toHaveBeenCalled();
      expect(mockResumeApi.uploadProfilePhoto).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("useExport — PDF print waits for preview images with bounded timeout", () => {
  function setupPreviewDom({ withIncompleteImg = false } = {}) {
    const wrapper = document.createElement("div");
    const preview = document.createElement("div");
    preview.id = "resume-preview";
    let img = null;
    if (withIncompleteImg) {
      img = document.createElement("img");
      img.setAttribute("src", SIGNED_URL_1);
      Object.defineProperty(img, "complete", { value: false, configurable: true });
      preview.appendChild(img);
    }
    wrapper.appendChild(preview);
    document.body.appendChild(wrapper);
    return { wrapper, preview, img };
  }

  it("waits for an incomplete image to load before calling window.print() and cleans up afterward", async () => {
    const { wrapper, preview, img } = setupPreviewDom({ withIncompleteImg: true });
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      window.dispatchEvent(new Event("afterprint"));
    });

    try {
      const exportPromise = exportPDF("My Resume", { imageLoadTimeoutMs: 3000 });
      await Promise.resolve();
      expect(printSpy).not.toHaveBeenCalled();

      img.dispatchEvent(new Event("load"));
      await exportPromise;

      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(preview.parentNode).toBe(wrapper);
    } finally {
      printSpy.mockRestore();
      wrapper.remove();
      document.getElementById("resume-print-container")?.remove();
      document.getElementById("resume-print-style")?.remove();
    }
  });

  it("proceeds with window.print() if an image errors", async () => {
    const { wrapper, img } = setupPreviewDom({ withIncompleteImg: true });
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      window.dispatchEvent(new Event("afterprint"));
    });

    try {
      const exportPromise = exportPDF("My Resume", { imageLoadTimeoutMs: 3000 });
      await Promise.resolve();
      expect(printSpy).not.toHaveBeenCalled();

      img.dispatchEvent(new Event("error"));
      await exportPromise;

      expect(printSpy).toHaveBeenCalledTimes(1);
    } finally {
      printSpy.mockRestore();
      wrapper.remove();
      document.getElementById("resume-print-container")?.remove();
      document.getElementById("resume-print-style")?.remove();
    }
  });

  it("proceeds with window.print() after the bounded timeout if an image never settles, and works when no photo is present", async () => {
    const { wrapper } = setupPreviewDom({ withIncompleteImg: true });
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      window.dispatchEvent(new Event("afterprint"));
    });

    try {
      // Short bounded timeout so test finishes quickly
      await exportPDF("My Resume", { imageLoadTimeoutMs: 50 });
      expect(printSpy).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.remove();
    }

    // No photo present -> prints immediately
    const { wrapper: noPhotoWrapper } = setupPreviewDom({ withIncompleteImg: false });
    try {
      await exportPDF("No Photo Resume", { imageLoadTimeoutMs: 3000 });
      expect(printSpy).toHaveBeenCalledTimes(2);
    } finally {
      printSpy.mockRestore();
      noPhotoWrapper.remove();
      document.getElementById("resume-print-container")?.remove();
      document.getElementById("resume-print-style")?.remove();
    }
  });
});
