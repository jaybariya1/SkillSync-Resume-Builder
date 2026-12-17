import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockResumeApi = vi.hoisted(() => ({
  listResumes: vi.fn(),
  getResumeById: vi.fn(),
  createResume: vi.fn(),
  updateResume: vi.fn(),
  deleteResume: vi.fn(),
}));

const mockSkillGapApi = vi.hoisted(() => ({
  loadSkillGapAnalyses: vi.fn().mockResolvedValue([]),
  loadUserResumes: vi.fn(),
  analyzeSkillGap: vi.fn(),
  saveSkillGapAnalysis: vi.fn(),
  parseResumeWithAI: vi.fn(),
}));

vi.mock("../services/resumeApi", () => ({
  listResumes: (...args) => mockResumeApi.listResumes(...args),
  getResumeById: (...args) => mockResumeApi.getResumeById(...args),
  createResume: (...args) => mockResumeApi.createResume(...args),
  updateResume: (...args) => mockResumeApi.updateResume(...args),
  deleteResume: (...args) => mockResumeApi.deleteResume(...args),
}));

vi.mock("../services/skillGapAnalyzer", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    loadSkillGapAnalyses: (...args) => mockSkillGapApi.loadSkillGapAnalyses(...args),
    analyzeSkillGap: (...args) => mockSkillGapApi.analyzeSkillGap(...args),
    saveSkillGapAnalysis: (...args) => mockSkillGapApi.saveSkillGapAnalysis(...args),
    parseResumeWithAI: (...args) => mockSkillGapApi.parseResumeWithAI(...args),
  };
});

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }) => <>{children}</>,
  motion: {
    div: ({ children, ...props }) => <div {...props}>{children}</div>,
  },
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

import Dashboard from "../pages/Dashboard";
import SkillGapAnalyzer from "../pages/SkillGapAnalyzer";
import { ToastProvider } from "../components/ui/toast.jsx";

const STORAGE_REF =
  "storage:resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png";
const SIGNED_URL =
  "https://example.supabase.co/storage/v1/object/sign/resume-photos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/11111111-1111-4111-8111-111111111111.png?token=sig";
const LEGACY_BASE64 = "data:image/png;base64,iVBORw0KGgo=";
const LEGACY_HTTPS = "https://cdn.example.com/avatar.jpg";

function makeResumeRow(index, overrides = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    title: `Resume ${index}`,
    full_name: `Candidate ${index}`,
    role: "Software Engineer",
    email: `c${index}@example.com`,
    template_id: "modern",
    accent_color: "#f97316",
    step_order: [1, 2, 3, 4, 5],
    section_titles: {},
    hide_skill_level: false,
    profile_photo: null,
    profile_photo_url: null,
    updated_at: "2026-06-01T00:00:00Z",
    content: { summary: `Summary ${index}` },
    ...overrides,
  };
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSkillGapApi.loadSkillGapAnalyses.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

describe("Dashboard — server-side pagination, search, sorting, stale-response protection & states", () => {
  it("loads 12 resumes on initial page, displays total count, and navigates Next/Previous with exact offset/limit", async () => {
    const page1Items = Array.from({ length: 12 }, (_, i) => makeResumeRow(i + 1));
    const page2Items = [makeResumeRow(13), makeResumeRow(14)];

    mockResumeApi.listResumes
      .mockResolvedValueOnce({
        items: page1Items,
        pagination: { limit: 12, offset: 0, total: 14, hasMore: true },
      })
      .mockResolvedValueOnce({
        items: page2Items,
        pagination: { limit: 12, offset: 12, total: 14, hasMore: false },
      })
      .mockResolvedValueOnce({
        items: page1Items,
        pagination: { limit: 12, offset: 0, total: 14, hasMore: true },
      });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Resume 1")).toBeTruthy());
    expect(mockResumeApi.listResumes).toHaveBeenCalledTimes(1);
    expect(mockResumeApi.listResumes).toHaveBeenLastCalledWith({
      limit: 12,
      offset: 0,
      sort: "updated_desc",
    });
    expect(screen.getByText(/You have 14 resumes/i)).toBeTruthy();
    expect(screen.getByText(/Showing 1–12 of 14 resumes/i)).toBeTruthy();

    const prevBtn = screen.getByRole("button", { name: /previous/i });
    const nextBtn = screen.getByRole("button", { name: /next/i });
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    // Go to page 2
    fireEvent.click(nextBtn);
    await waitFor(() => expect(screen.getByText("Resume 13")).toBeTruthy());
    expect(mockResumeApi.listResumes).toHaveBeenLastCalledWith({
      limit: 12,
      offset: 12,
      sort: "updated_desc",
    });
    expect(screen.getByText(/Showing 13–14 of 14 resumes/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /next/i }).disabled).toBe(true);

    // Go back to page 1
    fireEvent.click(screen.getByRole("button", { name: /previous/i }));
    await waitFor(() => expect(screen.getByText("Resume 1")).toBeTruthy());
    expect(mockResumeApi.listResumes).toHaveBeenLastCalledWith({
      limit: 12,
      offset: 0,
      sort: "updated_desc",
    });
  });

  it("debounces server-side search, sends server-side sort, resets offset to 0, and ignores stale responses", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const slowSearchDeferred = createDeferred();
      const fastSortDeferred = createDeferred();

      mockResumeApi.listResumes
        // Initial load (page 1)
        .mockResolvedValueOnce({
          items: [makeResumeRow(1)],
          pagination: { limit: 12, offset: 0, total: 14, hasMore: true },
        })
        // Navigate to page 2 (offset=12)
        .mockResolvedValueOnce({
          items: [makeResumeRow(13)],
          pagination: { limit: 12, offset: 12, total: 14, hasMore: false },
        })
        // Debounced search ("React") -> resets offset to 0, slow response
        .mockReturnValueOnce(slowSearchDeferred.promise)
        // Sort change ("By Template") -> resets offset to 0, faster response
        .mockReturnValueOnce(fastSortDeferred.promise);

      render(
        <ToastProvider>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <Routes>
              <Route path="/dashboard" element={<Dashboard />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      );

      await waitFor(() => expect(screen.getByText("Resume 1")).toBeTruthy());

      // Move to offset 12
      fireEvent.click(screen.getByRole("button", { name: /next/i }));
      await waitFor(() => expect(screen.getByText("Resume 13")).toBeTruthy());

      // Type rapidly in search box — should debounce into ONE server request
      const searchInput = screen.getByPlaceholderText(/search resumes/i);
      fireEvent.change(searchInput, { target: { value: "Re" } });
      fireEvent.change(searchInput, { target: { value: "React" } });
      expect(mockResumeApi.listResumes).toHaveBeenCalledTimes(2);

      await act(async () => {
        vi.advanceTimersByTime(350);
        await Promise.resolve();
      });

      expect(mockResumeApi.listResumes).toHaveBeenCalledTimes(3);
      expect(mockResumeApi.listResumes).toHaveBeenNthCalledWith(3, {
        limit: 12,
        offset: 0,
        sort: "updated_desc",
        search: "React",
      });

      // Switch sort to "By Template" while search response is still pending
      fireEvent.click(screen.getByRole("button", { name: /all resumes/i }));
      fireEvent.click(screen.getByRole("menuitem", { name: /by template/i }));

      expect(mockResumeApi.listResumes).toHaveBeenCalledTimes(4);
      expect(mockResumeApi.listResumes).toHaveBeenNthCalledWith(4, {
        limit: 12,
        offset: 0,
        sort: "template_asc",
        search: "React",
      });

      // Newer response resolves first
      await act(async () => {
        fastSortDeferred.resolve({
          items: [makeResumeRow(99, { title: "Newer Template Result" })],
          pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
        });
        await Promise.resolve();
      });
      await waitFor(() => expect(screen.getByText("Newer Template Result")).toBeTruthy());

      // Older stale search response resolves late — must NOT overwrite newer result
      await act(async () => {
        slowSearchDeferred.resolve({
          items: [makeResumeRow(88, { title: "Stale Search Result" })],
          pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
        });
        await Promise.resolve();
      });
      expect(screen.getByText("Newer Template Result")).toBeTruthy();
      expect(screen.queryByText("Stale Search Result")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders empty state and error state with Retry cleanly", async () => {
    mockResumeApi.listResumes
      .mockRejectedValueOnce(new Error("Backend temporarily unavailable"))
      .mockResolvedValueOnce({
        items: [],
        pagination: { limit: 12, offset: 0, total: 0, hasMore: false },
      });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText(/Backend temporarily unavailable/i)).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(screen.getByText(/No resumes yet/i)).toBeTruthy());
  });

  it("renders a single responsive search control in centerSlot on desktop and subHeader on mobile, and preserves New Resume navigation", async () => {
    const originalMatchMedia = window.matchMedia;
    const mockMatchMedia = (matchesDesktop) => {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: matchesDesktop,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      }));
    };

    try {
      // 1. Desktop viewport -> single search input inside centerSlot, no subHeader
      mockMatchMedia(true);
      mockResumeApi.listResumes.mockResolvedValueOnce({
        items: [makeResumeRow(1)],
        pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
      });

      const { container, unmount } = render(
        <ToastProvider>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <Routes>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/resume/new" element={<div data-testid="new-resume-route">New Resume Route</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      );

      await waitFor(() => expect(screen.getByText("Resume 1")).toBeTruthy());
      expect(screen.getAllByPlaceholderText(/search resumes/i)).toHaveLength(1);
      expect(within(container.querySelector('[data-slot="app-header-center"]')).getByPlaceholderText(/search resumes/i)).toBeTruthy();
      expect(container.querySelector('[data-slot="app-header-subheader"]')).toBeNull();

      // New Resume button in AppHeader actions navigates cleanly
      fireEvent.click(screen.getByRole("button", { name: /new resume/i }));
      await waitFor(() => expect(screen.getByTestId("new-resume-route")).toBeTruthy());
      unmount();

      // 2. Mobile viewport -> single search input inside subHeader, no centerSlot, debounce works
      vi.useFakeTimers({ shouldAdvanceTime: true });
      mockMatchMedia(false);
      mockResumeApi.listResumes
        .mockResolvedValueOnce({
          items: [makeResumeRow(1)],
          pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
        })
        .mockResolvedValueOnce({
          items: [makeResumeRow(2, { title: "Mobile Filtered" })],
          pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
        });

      const mobileRender = render(
        <ToastProvider>
          <MemoryRouter initialEntries={["/dashboard"]}>
            <Routes>
              <Route path="/dashboard" element={<Dashboard />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      );

      await waitFor(() => expect(screen.getByText("Resume 1")).toBeTruthy());
      expect(screen.getAllByPlaceholderText(/search resumes/i)).toHaveLength(1);
      expect(mobileRender.container.querySelector('[data-slot="app-header-center"]')).toBeNull();
      const mobileInput = within(
        mobileRender.container.querySelector('[data-slot="app-header-subheader"]')
      ).getByPlaceholderText(/search resumes/i);

      fireEvent.change(mobileInput, { target: { value: "Mobile" } });
      await act(async () => {
        vi.advanceTimersByTime(350);
        await Promise.resolve();
      });

      await waitFor(() => expect(screen.getByText("Mobile Filtered")).toBeTruthy());
      expect(mockResumeApi.listResumes).toHaveBeenLastCalledWith({
        limit: 12,
        offset: 0,
        sort: "updated_desc",
        search: "Mobile",
      });
    } finally {
      vi.useRealTimers();
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe("Dashboard — safe resume duplication via GET /api/resumes/:id", () => {
  it("fetches full resume by ID before duplication, preserves Storage ref / legacy Base64 / HTTPS, blocks signed URLs, and handles GET failure", async () => {
    const listRow = makeResumeRow(1, {
      title: "Storage Card",
      template_id: "sidebar",
      profile_photo: null, // intentionally incomplete in list item to prove GET by ID is used
      content: {},
    });

    mockResumeApi.listResumes.mockResolvedValueOnce({
      items: [listRow],
      pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
    });

    // 1. Failed GET by ID -> shows error and NEVER calls createResume
    mockResumeApi.getResumeById.mockRejectedValueOnce(new Error("Resume fetch failed"));

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Storage Card")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    await waitFor(() => expect(screen.getByText(/Resume fetch failed/i)).toBeTruthy());
    expect(mockResumeApi.createResume).not.toHaveBeenCalled();

    // 2. Successful GET by ID with persistent Storage ref + full content & customizations
    const fullStorageResume = makeResumeRow(1, {
      title: "Storage Card",
      template_id: "sidebar",
      accent_color: "#7c3aed",
      step_order: [1, 4, 2, 3, 5],
      section_titles: { 1: "Bio" },
      hide_skill_level: true,
      profile_photo: STORAGE_REF,
      profile_photo_url: SIGNED_URL,
      content: { summary: "Full rich summary", city: "London" },
    });
    mockResumeApi.getResumeById.mockResolvedValueOnce(fullStorageResume);
    const copiedRow = {
      ...fullStorageResume,
      id: "00000000-0000-4000-8000-000000000099",
      title: "Storage Card (Copy)",
    };
    mockResumeApi.createResume.mockResolvedValueOnce(copiedRow);
    mockResumeApi.listResumes.mockResolvedValueOnce({
      items: [copiedRow, listRow],
      pagination: { limit: 12, offset: 0, total: 2, hasMore: false },
    });

    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));
    await waitFor(() => expect(screen.getByText("Storage Card (Copy)")).toBeTruthy());
    expect(screen.getByText(/You have 2 resumes/i)).toBeTruthy();

    expect(mockResumeApi.getResumeById).toHaveBeenCalledWith(listRow.id);
    const dupPayload = mockResumeApi.createResume.mock.calls[0][0];
    expect(dupPayload.title).toBe("Storage Card (Copy)");
    expect(dupPayload.profile_photo).toBe(STORAGE_REF);
    expect(dupPayload.profile_photo).not.toBe(SIGNED_URL);
    expect(dupPayload.step_order).toEqual([1, 4, 2, 3, 5]);
    expect(dupPayload.section_titles).toEqual({ 1: "Bio" });
    expect(dupPayload.hide_skill_level).toBe(true);
    expect(dupPayload.content).toEqual({ summary: "Full rich summary", city: "London" });

    // 3. Legacy Base64, HTTPS, and signed-URL rejection on duplicate
    let copySeq = 200;
    for (const [inputPhoto, expectedPhoto] of [
      [LEGACY_BASE64, LEGACY_BASE64],
      [LEGACY_HTTPS, LEGACY_HTTPS],
      [SIGNED_URL, null],
    ]) {
      const nextCopy = makeResumeRow(++copySeq, { title: `Storage Card (Copy ${copySeq})` });
      mockResumeApi.getResumeById.mockResolvedValueOnce(
        makeResumeRow(1, { title: "Storage Card", profile_photo: inputPhoto })
      );
      mockResumeApi.createResume.mockResolvedValueOnce(nextCopy);
      mockResumeApi.listResumes.mockResolvedValueOnce({
        items: [nextCopy, listRow],
        pagination: { limit: 12, offset: 0, total: 2, hasMore: false },
      });
      const copyButtons = screen.getAllByRole("button", { name: /copy resume/i });
      fireEvent.click(copyButtons[copyButtons.length - 1]);
      await waitFor(() =>
        expect(
          mockResumeApi.createResume.mock.calls[mockResumeApi.createResume.mock.calls.length - 1][0]
            .profile_photo
        ).toBe(expectedPhoto)
      );
    }
  });

  it("resets Page 2 duplication to Page 1 with authoritative ordering, preserves template_asc ordering on duplicate, and steps back on deleting the last item on Page 2", async () => {
    const page1 = Array.from({ length: 12 }, (_, i) => makeResumeRow(i + 1));
    const page2Single = [makeResumeRow(13, { title: "Page 2 Resume", template_id: "sidebar" })];
    const copiedPage1Item = makeResumeRow(99, { title: "Page 2 Resume (Copy)", template_id: "sidebar" });

    mockResumeApi.listResumes
      // 1. Initial Page 1 (13 total)
      .mockResolvedValueOnce({
        items: page1,
        pagination: { limit: 12, offset: 0, total: 13, hasMore: true },
      })
      // 2. Navigate to Page 2 (offset=12, 1 item)
      .mockResolvedValueOnce({
        items: page2Single,
        pagination: { limit: 12, offset: 12, total: 13, hasMore: false },
      })
      // 3. After duplicating on Page 2 -> authoritative refresh on Page 1 (offset=0, total=14)
      .mockResolvedValueOnce({
        items: [copiedPage1Item, ...page1.slice(0, 11)],
        pagination: { limit: 12, offset: 0, total: 14, hasMore: true },
      })
      // 4. Switch to By Template (template_asc, offset=0)
      .mockResolvedValueOnce({
        items: [
          makeResumeRow(201, { title: "Academic First", template_id: "academic" }),
          makeResumeRow(202, { title: "Sidebar Second", template_id: "sidebar" }),
        ],
        pagination: { limit: 12, offset: 0, total: 2, hasMore: false },
      })
      // 5. After duplicating Sidebar Second under template_asc -> authoritative server order keeps Academic First at top
      .mockResolvedValueOnce({
        items: [
          makeResumeRow(201, { title: "Academic First", template_id: "academic" }),
          makeResumeRow(203, { title: "Sidebar Second (Copy)", template_id: "sidebar" }),
          makeResumeRow(202, { title: "Sidebar Second", template_id: "sidebar" }),
        ],
        pagination: { limit: 12, offset: 0, total: 3, hasMore: false },
      });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Resume 1")).toBeTruthy());

    // Go to Page 2 and duplicate -> resets offset to 0 and fetches authoritative Page 1
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    await waitFor(() => expect(screen.getByText("Page 2 Resume")).toBeTruthy());

    mockResumeApi.getResumeById.mockResolvedValueOnce(page2Single[0]);
    mockResumeApi.createResume.mockResolvedValueOnce(copiedPage1Item);
    fireEvent.click(screen.getByRole("button", { name: /copy resume/i }));

    await waitFor(() => expect(screen.getByText("Page 2 Resume (Copy)")).toBeTruthy());
    expect(mockResumeApi.listResumes).toHaveBeenNthCalledWith(3, {
      limit: 12,
      offset: 0,
      sort: "updated_desc",
    });
    expect(screen.getByText(/You have 14 resumes/i)).toBeTruthy();

    // Switch sort to By Template (template_asc) and duplicate Sidebar Second
    fireEvent.click(screen.getByRole("button", { name: /all resumes/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /by template/i }));
    await waitFor(() => expect(screen.getByText("Academic First")).toBeTruthy());

    mockResumeApi.getResumeById.mockResolvedValueOnce(
      makeResumeRow(202, { title: "Sidebar Second", template_id: "sidebar" })
    );
    mockResumeApi.createResume.mockResolvedValueOnce(
      makeResumeRow(203, { title: "Sidebar Second (Copy)", template_id: "sidebar" })
    );
    const copyBtns = screen.getAllByRole("button", { name: /copy resume/i });
    fireEvent.click(copyBtns[1]); // Sidebar Second

    await waitFor(() => expect(screen.getByText("Sidebar Second (Copy)")).toBeTruthy());
    expect(mockResumeApi.listResumes).toHaveBeenNthCalledWith(5, {
      limit: 12,
      offset: 0,
      sort: "template_asc",
    });
    // Authoritative server order: Academic First remains before Sidebar Second (Copy)
    const cardHeadings = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent)
      .filter((t) => ["Academic First", "Sidebar Second (Copy)", "Sidebar Second"].includes(t));
    expect(cardHeadings).toEqual(["Academic First", "Sidebar Second (Copy)", "Sidebar Second"]);
  });

  it("steps back to the previous valid page when deleting the last item on Page 2 while preserving sort", async () => {
    const page1 = Array.from({ length: 12 }, (_, i) => makeResumeRow(i + 1));
    const page2LastItem = makeResumeRow(13, { title: "Last Item On Page 2" });

    mockResumeApi.listResumes
      // Initial Page 1 (template_asc after switch -> we test directly from Page 2 under updated_desc)
      .mockResolvedValueOnce({
        items: page1,
        pagination: { limit: 12, offset: 0, total: 13, hasMore: true },
      })
      .mockResolvedValueOnce({
        items: [page2LastItem],
        pagination: { limit: 12, offset: 12, total: 13, hasMore: false },
      })
      // After deleting the sole item on Page 2 -> steps back to offset=0 with fresh 12 items
      .mockResolvedValueOnce({
        items: page1,
        pagination: { limit: 12, offset: 0, total: 12, hasMore: false },
      });
    mockResumeApi.deleteResume.mockResolvedValueOnce({ id: page2LastItem.id, deleted: true });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Resume 1")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    await waitFor(() => expect(screen.getByText("Last Item On Page 2")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: /delete resume/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm delete\?/i }));

    await waitFor(() => expect(screen.getByText("Resume 1")).toBeTruthy());
    expect(mockResumeApi.deleteResume).toHaveBeenCalledWith(page2LastItem.id);
    expect(mockResumeApi.listResumes).toHaveBeenNthCalledWith(3, {
      limit: 12,
      offset: 0,
      sort: "updated_desc",
    });
    expect(screen.getByText(/You have 12 resumes/i)).toBeTruthy();
    expect(screen.queryByText(/No resumes yet/i)).toBeNull();
  });

  it("prevents same-tick double-clicks from issuing duplicate copy requests for the same resume", async () => {
    const row = makeResumeRow(1, { title: "Double Click Target" });
    const copiedRow = makeResumeRow(99, { title: "Double Click Target (Copy)" });
    const getDeferred = createDeferred();
    const createDeferredReq = createDeferred();

    mockResumeApi.listResumes
      .mockResolvedValueOnce({
        items: [row],
        pagination: { limit: 12, offset: 0, total: 1, hasMore: false },
      })
      .mockResolvedValueOnce({
        items: [copiedRow, row],
        pagination: { limit: 12, offset: 0, total: 2, hasMore: false },
      });
    mockResumeApi.getResumeById.mockReturnValueOnce(getDeferred.promise);
    mockResumeApi.createResume.mockReturnValueOnce(createDeferredReq.promise);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Double Click Target")).toBeTruthy());

    const copyBtn = screen.getByRole("button", { name: /copy resume/i });
    // Trigger two clicks synchronously in the same tick before React flushes disabled state
    fireEvent.click(copyBtn);
    fireEvent.click(copyBtn);

    expect(mockResumeApi.getResumeById).toHaveBeenCalledTimes(1);
    expect(mockResumeApi.getResumeById).toHaveBeenCalledWith(row.id);

    await act(async () => {
      getDeferred.resolve(row);
      await Promise.resolve();
    });

    await waitFor(() => expect(mockResumeApi.createResume).toHaveBeenCalledTimes(1));

    await act(async () => {
      createDeferredReq.resolve(copiedRow);
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByText("Double Click Target (Copy)")).toBeTruthy());
    const successToasts = screen.getAllByRole("status");
    expect(successToasts).toHaveLength(1);
    expect(successToasts[0].getAttribute("data-variant")).toBe("success");
    expect(successToasts[0].textContent).toContain("Resume duplicated");
    expect(successToasts[0].textContent).toContain("A copy of your resume has been created.");
  });

  it("allows duplicating two different resume cards independently without cross-card lock interference", async () => {
    const row1 = makeResumeRow(1, { title: "Alpha Resume" });
    const row2 = makeResumeRow(2, { title: "Beta Resume" });
    const copy1 = makeResumeRow(101, { title: "Alpha Resume (Copy)" });
    const copy2 = makeResumeRow(102, { title: "Beta Resume (Copy)" });

    const getDeferred1 = createDeferred();
    const getDeferred2 = createDeferred();

    mockResumeApi.listResumes
      .mockResolvedValueOnce({
        items: [row1, row2],
        pagination: { limit: 12, offset: 0, total: 2, hasMore: false },
      })
      .mockResolvedValue({
        items: [copy2, copy1, row1, row2],
        pagination: { limit: 12, offset: 0, total: 4, hasMore: false },
      });

    mockResumeApi.getResumeById.mockImplementation((id) => {
      if (id === row1.id) return getDeferred1.promise;
      if (id === row2.id) return getDeferred2.promise;
      return Promise.reject(new Error("Unexpected id"));
    });
    mockResumeApi.createResume.mockImplementation((payload) => {
      if (payload.title === "Alpha Resume (Copy)") return Promise.resolve(copy1);
      if (payload.title === "Beta Resume (Copy)") return Promise.resolve(copy2);
      return Promise.reject(new Error("Unexpected title"));
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<Dashboard />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText("Alpha Resume")).toBeTruthy());
    expect(screen.getByText("Beta Resume")).toBeTruthy();

    const copyButtons = screen.getAllByRole("button", { name: /copy resume/i });
    expect(copyButtons).toHaveLength(2);

    // Start duplicating card 1, then immediately start duplicating card 2 while card 1 is still pending
    fireEvent.click(copyButtons[0]);
    fireEvent.click(copyButtons[1]);

    expect(mockResumeApi.getResumeById).toHaveBeenCalledTimes(2);
    expect(mockResumeApi.getResumeById).toHaveBeenNthCalledWith(1, row1.id);
    expect(mockResumeApi.getResumeById).toHaveBeenNthCalledWith(2, row2.id);

    await act(async () => {
      getDeferred1.resolve(row1);
      getDeferred2.resolve(row2);
      await Promise.resolve();
    });

    await waitFor(() => expect(mockResumeApi.createResume).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText("Alpha Resume (Copy)")).toBeTruthy());
    expect(screen.getByText("Beta Resume (Copy)")).toBeTruthy();
  });
});

function activateRadixTab(tabEl) {
  fireEvent.mouseDown(tabEl, { button: 0, ctrlKey: false });
  fireEvent.click(tabEl);
}

function renderSkillGapAnalyzer() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/skill-gap"]}>
        <Routes>
          <Route path="/skill-gap" element={<SkillGapAnalyzer />} />
          <Route path="/resume/new" element={<div>New Resume Route</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

const SAMPLE_ANALYSIS_RESULT = {
  job_title: "Staff Backend Engineer",
  match_score: 85,
  matched_skills: ["Node.js"],
  missing_skills: [],
  jd_required_skills: ["Node.js"],
  strengths: ["Strong Node.js"],
  weaknesses: [],
  overall_assessment: "Strong match",
  roadmap: [],
  resume_tips: [],
};

describe("SkillGapAnalyzer — summary picker & full GET by ID before analysis", () => {
  it("loads resumes in view=summary mode, fetches complete resume by ID on Continue, and handles retrieval failures", async () => {
    const summaryItem = {
      id: "00000000-0000-4000-8000-000000000010",
      title: "Backend Engineer Summary",
      full_name: "Ada Lovelace",
      role: "Staff Engineer",
      updated_at: "2026-06-01T00:00:00Z",
      // intentionally NO `content` or `profile_photo`
    };
    const fullResume = {
      ...summaryItem,
      content: {
        summary: "<p>Distributed systems engineer</p>",
        skills: [{ id: "s1", name: "Node.js", level: 3 }],
        experience: [{ id: "e1", title: "Staff Engineer", company: "Acme" }],
        education: [{ id: "ed1", degree: "B.S. CS", school: "MIT" }],
      },
    };

    mockResumeApi.listResumes.mockResolvedValueOnce({
      items: [summaryItem],
      pagination: { limit: 50, offset: 0, total: 1, hasMore: false },
    });
    // First Continue fails -> stays on step 1 with error
    mockResumeApi.getResumeById
      .mockRejectedValueOnce(new Error("Failed to load full resume"))
      .mockResolvedValueOnce(fullResume);

    renderSkillGapAnalyzer();

    // Shared AppHeader renders with Skill Gap active and AccountMenu available
    const sgNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(sgNav).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: /account menu for dev user/i })).toBeTruthy();

    // Switch to "My Resumes" Radix tab
    activateRadixTab(screen.getByRole("tab", { name: /my resumes/i }));

    await waitFor(() => expect(screen.getByText("Backend Engineer Summary")).toBeTruthy());
    expect(mockResumeApi.listResumes).toHaveBeenCalledWith({
      view: "summary",
      limit: 50,
      offset: 0,
    });

    // Select summary resume and click Continue -> failure handled gracefully
    fireEvent.click(screen.getByText("Backend Engineer Summary"));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Failed to load full resume/i));
    expect(mockResumeApi.getResumeById).toHaveBeenCalledWith(summaryItem.id);
    expect(screen.queryByText(/Paste the Job Description/i)).toBeNull();

    // Retry: re-select from "My Resumes" after step remounts from loading state -> fetches full resume & advances to Step 2
    mockResumeApi.listResumes.mockResolvedValueOnce({
      items: [summaryItem],
      pagination: { limit: 50, offset: 0, total: 1, hasMore: false },
    });
    await waitFor(() => expect(screen.getByRole("tab", { name: /my resumes/i })).toBeTruthy());
    activateRadixTab(screen.getByRole("tab", { name: /my resumes/i }));
    await waitFor(() => expect(screen.getByText("Backend Engineer Summary")).toBeTruthy());
    fireEvent.click(screen.getByText("Backend Engineer Summary"));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    await waitFor(() => expect(screen.getByText(/Paste the Job Description/i)).toBeTruthy());
    expect(mockResumeApi.getResumeById).toHaveBeenCalledTimes(2);

    // Step 2: submit a JD and verify complete fetched resume fields are passed into analyzeSkillGap()
    mockSkillGapApi.analyzeSkillGap.mockResolvedValueOnce(SAMPLE_ANALYSIS_RESULT);
    mockSkillGapApi.saveSkillGapAnalysis.mockResolvedValueOnce({
      id: "11111111-2222-4333-8444-555555555555",
    });

    const jdValue =
      "We are hiring a Staff Backend Engineer with production Node.js, PostgreSQL, and distributed systems experience.";
    const jdTextarea = screen.getByLabelText(/job description/i);
    fireEvent.change(jdTextarea, { target: { value: jdValue } });
    fireEvent.click(screen.getByRole("button", { name: /analyze skill gap/i }));

    await waitFor(() => expect(mockSkillGapApi.analyzeSkillGap).toHaveBeenCalledTimes(1));
    const [passedResume, passedJd] = mockSkillGapApi.analyzeSkillGap.mock.calls[0];
    expect(passedResume).toEqual({
      name: "Ada Lovelace",
      role: "Staff Engineer",
      skills: ["Node.js"],
      experience_years: 1,
      experience: [{ title: "Staff Engineer", company: "Acme", duration: "" }],
      education: [{ degree: "B.S. CS", institution: "MIT" }],
      summary: "Distributed systems engineer",
    });
    expect(passedJd).toContain("Staff Backend Engineer");

    await waitFor(() => {
      expect(mockSkillGapApi.saveSkillGapAnalysis).toHaveBeenCalledWith({
        resumeData: passedResume,
        jobDescription: jdValue,
        result: SAMPLE_ANALYSIS_RESULT,
      });
    });

    // Saved status announces success cleanly without exposing the internal database UUID
    await waitFor(() => {
      expect(screen.getByText("Analysis saved to your history.")).toBeTruthy();
    });
    expect(screen.queryByText(/11111111-2222-4333-8444-555555555555/)).toBeNull();
  });

  it("supports keyboard-accessible PDF dropzone, MIME & 10MB validation, same-file reselection, and duplicate parse prevention", async () => {
    renderSkillGapAnalyzer();

    const fileInput = screen.getByLabelText(/upload resume pdf/i);
    expect(fileInput.tagName).toBe("INPUT");
    expect(fileInput.getAttribute("type")).toBe("file");
    expect(fileInput.getAttribute("accept")).toBe("application/pdf,.pdf");

    const clickSpy = vi.spyOn(fileInput, "click");
    const dropzone = document.querySelector('[data-slot="pdf-dropzone"]');
    expect(dropzone).toBeTruthy();
    expect(dropzone.getAttribute("role")).toBe("button");
    expect(dropzone.getAttribute("tabindex")).toBe("0");

    // Keyboard activation via Enter and Space
    fireEvent.keyDown(dropzone, { key: "Enter" });
    fireEvent.keyDown(dropzone, { key: " " });
    expect(clickSpy).toHaveBeenCalledTimes(2);
    clickSpy.mockRestore();

    // Non-PDF rejected even when filename ends in .pdf (MIME checked first)
    const spoofedFile = new File(["not a pdf"], "spoofed.pdf", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [spoofedFile] } });
    expect(screen.getByRole("alert").textContent).toMatch(/Only PDF files/i);
    expect(screen.getByRole("button", { name: /continue/i }).disabled).toBe(true);
    expect(mockSkillGapApi.parseResumeWithAI).not.toHaveBeenCalled();

    // Oversized PDF (> 10 MB) rejected
    const oversizedPdf = new File(["%PDF-1.4"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(oversizedPdf, "size", { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(fileInput, { target: { files: [oversizedPdf] } });
    expect(screen.getByRole("alert").textContent).toMatch(/10 MB maximum/i);
    expect(screen.getByRole("button", { name: /continue/i }).disabled).toBe(true);
    expect(mockSkillGapApi.parseResumeWithAI).not.toHaveBeenCalled();

    // Valid PDF accepted and file input resets so same file can be re-selected
    const validPdf = new File(["%PDF-1.4 resume bytes"], "resume.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [validPdf] } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("resume.pdf")).toBeTruthy();
    expect(fileInput.value).toBe("");

    // Re-selecting the exact same file works cleanly
    fireEvent.change(fileInput, { target: { files: [validPdf] } });
    expect(screen.getByText("resume.pdf")).toBeTruthy();
    expect(fileInput.value).toBe("");

    // Duplicate parse prevention on rapid double-click + accessible status while parsing
    let resolveParse;
    mockSkillGapApi.parseResumeWithAI.mockImplementationOnce(
      () => new Promise((resolve) => { resolveParse = resolve; })
    );

    const continueBtn = screen.getByRole("button", { name: /continue/i });
    expect(continueBtn.disabled).toBe(false);
    fireEvent.click(continueBtn);
    fireEvent.click(continueBtn);

    expect(mockSkillGapApi.parseResumeWithAI).toHaveBeenCalledTimes(1);
    expect(mockSkillGapApi.parseResumeWithAI).toHaveBeenCalledWith(validPdf);

    const parseStatus = await screen.findByRole("status");
    expect(parseStatus.getAttribute("aria-live")).toBe("polite");
    expect(parseStatus.textContent).toMatch(/Parsing your resume with AI/i);

    await act(async () => {
      resolveParse({
        name: "Jane Doe",
        role: "Frontend Engineer",
        skills: ["React"],
        experience_years: 4,
        experience: [],
        education: [],
        summary: "UI specialist",
      });
    });

    await waitFor(() => expect(screen.getByText(/Paste the Job Description/i)).toBeTruthy());
  });

  it("renders accessible Radix source tabs with keyboard navigation and distinct loading, error/retry, and empty states", async () => {
    let rejectFirstLoad;
    mockResumeApi.listResumes
      .mockImplementationOnce(
        () => new Promise((_, reject) => { rejectFirstLoad = reject; })
      )
      .mockResolvedValueOnce({
        items: [],
        pagination: { limit: 50, offset: 0, total: 0, hasMore: false },
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: "00000000-0000-4000-8000-000000000020",
            title: "Recovered Resume",
            full_name: "Grace Hopper",
            role: "Principal Engineer",
            updated_at: "2026-06-05T00:00:00Z",
          },
        ],
        pagination: { limit: 50, offset: 0, total: 1, hasMore: false },
      });

    renderSkillGapAnalyzer();

    // Radix Tabs semantics & visible mobile labels
    const tablist = screen.getByRole("tablist", { name: "Resume source" });
    const uploadTab = within(tablist).getByRole("tab", { name: /upload pdf/i });
    const savedTab = within(tablist).getByRole("tab", { name: /my resumes/i });
    expect(uploadTab.getAttribute("aria-selected")).toBe("true");
    expect(savedTab.getAttribute("aria-selected")).toBe("false");
    expect(uploadTab.querySelector("span").className).not.toContain("hidden");
    expect(savedTab.querySelector("span").className).not.toContain("hidden");

    const initialPanel = screen.getByRole("tabpanel");
    expect(uploadTab.getAttribute("aria-controls")).toBe(initialPanel.getAttribute("id"));

    // Keyboard ArrowRight switches to "My Resumes"
    uploadTab.focus();
    fireEvent.keyDown(uploadTab, { key: "ArrowRight" });

    await waitFor(() => expect(savedTab.getAttribute("aria-selected")).toBe("true"));
    expect(mockResumeApi.listResumes).toHaveBeenCalledWith({
      view: "summary",
      limit: 50,
      offset: 0,
    });

    // Loading state renders accessible status & skeletons
    const loadingStatus = screen.getByRole("status");
    expect(loadingStatus.getAttribute("aria-live")).toBe("polite");
    expect(loadingStatus.textContent).toMatch(/Loading your resumes/i);
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);

    // Failed request renders explicit error state with Retry (NOT empty state)
    await act(async () => {
      rejectFirstLoad(new Error("Resume service unavailable"));
    });

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Resume service unavailable/i));
    expect(screen.queryByText(/No resumes found/i)).toBeNull();

    // Retry returns empty list -> renders EmptyState
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(screen.getByText("No resumes found")).toBeTruthy());
    expect(screen.getByRole("button", { name: /build my resume/i })).toBeTruthy();

    // Keyboard ArrowLeft back to Upload PDF, then ArrowRight to My Resumes -> loads populated list
    savedTab.focus();
    fireEvent.keyDown(savedTab, { key: "ArrowLeft" });
    await waitFor(() => expect(uploadTab.getAttribute("aria-selected")).toBe("true"));
    fireEvent.keyDown(uploadTab, { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByText("Recovered Resume")).toBeTruthy());
  });

  it("enforces Job Description label association, 50-char validation, character counter, duplicate analysis prevention, and save failure alert", async () => {
    const parsedResume = {
      name: "Alan Turing",
      role: "Research Engineer",
      skills: ["Python", "Algorithms"],
      experience_years: 6,
      experience: [],
      education: [],
      summary: "Researcher",
    };
    mockSkillGapApi.parseResumeWithAI.mockResolvedValueOnce(parsedResume);

    renderSkillGapAnalyzer();

    const fileInput = screen.getByLabelText(/upload resume pdf/i);
    const pdf = new File(["%PDF-1.4"], "turing.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    const jdTextarea = await screen.findByLabelText(/job description/i);
    expect(jdTextarea.tagName).toBe("TEXTAREA");
    expect(jdTextarea.getAttribute("aria-describedby")).toBeTruthy();

    const counter = document.querySelector('[data-slot="jd-char-count"]');
    expect(counter.textContent).toBe("0 / 50 min chars");
    expect(screen.getByRole("button", { name: /analyze skill gap/i }).disabled).toBe(true);

    // Below 50 chars: marks aria-invalid, updates counter & remaining chars, keeps button disabled
    fireEvent.change(jdTextarea, { target: { value: "Short JD text" } });
    expect(counter.textContent).toBe("13 / 50 min chars");
    expect(jdTextarea.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/37 more needed/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /analyze skill gap/i }).disabled).toBe(true);

    // At/above 50 chars: clears aria-invalid, enables button
    const validJd =
      "Seeking a Senior Research Engineer with deep Python, distributed systems, and machine learning expertise.";
    fireEvent.change(jdTextarea, { target: { value: validJd } });
    expect(counter.textContent).toBe(`${validJd.length} / 50 min chars`);
    expect(jdTextarea.getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByText(/Ready to analyze/i)).toBeTruthy();

    let resolveAnalyze;
    mockSkillGapApi.analyzeSkillGap.mockImplementationOnce(
      () => new Promise((resolve) => { resolveAnalyze = resolve; })
    );
    mockSkillGapApi.saveSkillGapAnalysis.mockRejectedValueOnce(new Error("Save failed"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const analyzeBtn = screen.getByRole("button", { name: /analyze skill gap/i });
    expect(analyzeBtn.disabled).toBe(false);

    // Rapid double-click must only trigger one analyzeSkillGap call
    fireEvent.click(analyzeBtn);
    fireEvent.click(analyzeBtn);

    expect(mockSkillGapApi.analyzeSkillGap).toHaveBeenCalledTimes(1);
    expect(mockSkillGapApi.analyzeSkillGap).toHaveBeenCalledWith(parsedResume, validJd);

    // Accessible status announced during analysis
    const analyzingStatus = screen.getByRole("status");
    expect(analyzingStatus.getAttribute("aria-live")).toBe("polite");
    expect(analyzingStatus.textContent).toMatch(/Analyzing your resume/i);

    await act(async () => {
      resolveAnalyze(SAMPLE_ANALYSIS_RESULT);
    });

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/couldn't save to history/i);
    });
    expect(screen.getByText("Staff Backend Engineer")).toBeTruthy();
    consoleErrorSpy.mockRestore();
  });

  it("ignores stale saved-resume responses, cleans up safely on unmount, and respects prefers-reduced-motion", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      let resolveStaleResumes;
      let resolveFreshResumes;
      mockResumeApi.listResumes
        .mockImplementationOnce(
          () => new Promise((resolve) => { resolveStaleResumes = resolve; })
        )
        .mockImplementationOnce(
          () => new Promise((resolve) => { resolveFreshResumes = resolve; })
        );

      const { unmount } = renderSkillGapAnalyzer();

      // Reduced-motion container renders cleanly
      const step1 = document.querySelector('[data-slot="analyzer-step-1"]');
      expect(step1.getAttribute("data-reduced-motion")).toBe("true");

      const uploadTab = screen.getByRole("tab", { name: /upload pdf/i });
      const savedTab = screen.getByRole("tab", { name: /my resumes/i });

      // Trigger first saved-resume load, switch away, then trigger a second load
      activateRadixTab(savedTab);
      activateRadixTab(uploadTab);
      activateRadixTab(savedTab);

      await act(async () => {
        resolveFreshResumes({
          items: [
            {
              id: "00000000-0000-4000-8000-000000000099",
              title: "Fresh Resume",
              full_name: "Fresh User",
              role: "Engineer",
              updated_at: "2026-06-10T00:00:00Z",
            },
          ],
        });
      });
      await waitFor(() => expect(screen.getByText("Fresh Resume")).toBeTruthy());

      // Stale earlier response arrives late -> must NOT overwrite fresh results
      await act(async () => {
        resolveStaleResumes({
          items: [
            {
              id: "00000000-0000-4000-8000-000000000001",
              title: "Stale Resume",
              full_name: "Stale User",
              role: "Old Role",
              updated_at: "2026-01-01T00:00:00Z",
            },
          ],
        });
      });
      expect(screen.getByText("Fresh Resume")).toBeTruthy();
      expect(screen.queryByText("Stale Resume")).toBeNull();

      // Start an in-flight getResumeById and unmount before it settles
      let resolveGetById;
      mockResumeApi.getResumeById.mockImplementationOnce(
        () => new Promise((resolve) => { resolveGetById = resolve; })
      );
      fireEvent.click(screen.getByText("Fresh Resume"));
      fireEvent.click(screen.getByRole("button", { name: /continue/i }));
      expect(mockResumeApi.getResumeById).toHaveBeenCalledTimes(1);

      unmount();

      // Settling after unmount must not throw
      await act(async () => {
        resolveGetById({
          id: "00000000-0000-4000-8000-000000000099",
          full_name: "Fresh User",
          role: "Engineer",
          content: { skills: ["React"] },
        });
      });
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("opens PDF file picker exactly once per gesture (click, Enter, Space, Label), excludes hidden input from Tab order, and validates drag-and-drop", async () => {
    renderSkillGapAnalyzer();

    const fileInput = screen.getByLabelText(/upload resume pdf/i);
    const labelEl = screen.getByText("Upload resume PDF");
    const dropzone = document.querySelector('[data-slot="pdf-dropzone"]');

    // Hidden input is excluded from sequential keyboard navigation; dropzone is the single focus stop
    expect(fileInput.getAttribute("tabindex")).toBe("-1");
    expect(dropzone.getAttribute("role")).toBe("button");
    expect(dropzone.getAttribute("tabindex")).toBe("0");

    const clickSpy = vi.spyOn(fileInput, "click");

    // Mouse click on dropzone -> exactly once
    fireEvent.click(dropzone);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    // Enter key on dropzone -> exactly once
    clickSpy.mockClear();
    fireEvent.keyDown(dropzone, { key: "Enter" });
    expect(clickSpy).toHaveBeenCalledTimes(1);

    // Space key on dropzone -> exactly once
    clickSpy.mockClear();
    fireEvent.keyDown(dropzone, { key: " " });
    expect(clickSpy).toHaveBeenCalledTimes(1);

    // Label click activates associated input natively without bubbling to dropzone duplicate click
    clickSpy.mockClear();
    fireEvent.click(labelEl);
    expect(clickSpy.mock.calls.length).toBeLessThanOrEqual(1);
    clickSpy.mockRestore();

    // Drag-and-drop invalid file (non-PDF) -> alert shown, Continue remains disabled
    const badImage = new File(["png"], "photo.png", { type: "image/png" });
    fireEvent.dragOver(dropzone, { dataTransfer: { files: [badImage] } });
    fireEvent.drop(dropzone, { dataTransfer: { files: [badImage] } });
    expect(screen.getByRole("alert").textContent).toMatch(/Only PDF files/i);
    expect(screen.getByRole("button", { name: /continue/i }).disabled).toBe(true);

    // Drag-and-drop oversized PDF (>10 MB) -> alert shown, Continue remains disabled
    const bigPdf = new File(["%PDF-1.4"], "big.pdf", { type: "application/pdf" });
    Object.defineProperty(bigPdf, "size", { value: 10 * 1024 * 1024 + 1 });
    fireEvent.drop(dropzone, { dataTransfer: { files: [bigPdf] } });
    expect(screen.getByRole("alert").textContent).toMatch(/10 MB maximum/i);
    expect(screen.getByRole("button", { name: /continue/i }).disabled).toBe(true);

    // Drag-and-drop valid PDF -> accepted, error cleared, Continue enabled
    const droppedPdf = new File(["%PDF-1.4 valid"], "dropped-resume.pdf", { type: "application/pdf" });
    fireEvent.drop(dropzone, { dataTransfer: { files: [droppedPdf] } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("dropped-resume.pdf")).toBeTruthy();
    expect(screen.getByRole("button", { name: /continue/i }).disabled).toBe(false);
  });

  it("releases parse and analyze locks after rejections, preserves newer lock across reset/late-save, and blocks same-tick Analyze+Back", async () => {
    const parsedResume = {
      name: "Katherine Johnson",
      role: "Systems Analyst",
      skills: ["Math", "Orbital Mechanics"],
      experience_years: 8,
      experience: [],
      education: [],
      summary: "Trajectory lead",
    };

    // 1. parseResumeWithAI rejection -> alert shown -> lock released -> retry succeeds
    mockSkillGapApi.parseResumeWithAI
      .mockRejectedValueOnce(new Error("PDF parser timeout"))
      .mockResolvedValueOnce(parsedResume)
      .mockResolvedValueOnce(parsedResume);

    renderSkillGapAnalyzer();

    const pdf = new File(["%PDF-1.4"], "kj.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/upload resume pdf/i), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/PDF parser timeout/i));
    expect(screen.queryByText(/Paste the Job Description/i)).toBeNull();

    // Retry after rejection -> lock was released, advances to Step 2
    fireEvent.change(screen.getByLabelText(/upload resume pdf/i), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    const jdTextarea = await screen.findByLabelText(/job description/i);
    expect(mockSkillGapApi.parseResumeWithAI).toHaveBeenCalledTimes(2);

    const validJd =
      "We are seeking a Lead Systems Analyst with deep mathematical modeling, trajectory analysis, and software validation experience.";
    fireEvent.change(jdTextarea, { target: { value: validJd } });

    // 2. analyzeSkillGap rejection -> alert shown -> lock released -> retry succeeds
    mockSkillGapApi.analyzeSkillGap
      .mockRejectedValueOnce(new Error("Analyzer overloaded"))
      .mockResolvedValueOnce(SAMPLE_ANALYSIS_RESULT);

    let resolveOldSave;
    mockSkillGapApi.saveSkillGapAnalysis.mockImplementationOnce(
      () => new Promise((resolve) => { resolveOldSave = resolve; })
    );

    fireEvent.click(screen.getByRole("button", { name: /analyze skill gap/i }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Analyzer overloaded/i));
    expect(screen.getByRole("button", { name: /analyze skill gap/i }).disabled).toBe(false);

    // Retry analysis -> succeeds and enters Step 3 while old saveSkillGapAnalysis remains pending
    fireEvent.click(screen.getByRole("button", { name: /analyze skill gap/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /new analysis/i })).toBeTruthy());
    expect(mockSkillGapApi.saveSkillGapAnalysis).toHaveBeenCalledTimes(1);

    // 3. Reset while old save is pending, start a brand-new analysis, then settle old save late
    fireEvent.click(screen.getByRole("button", { name: /new analysis/i }));
    await waitFor(() => expect(screen.getByText(/Choose Your Resume/i)).toBeTruthy());

    fireEvent.change(screen.getByLabelText(/upload resume pdf/i), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    const jdTextarea2 = await screen.findByLabelText(/job description/i);
    fireEvent.change(jdTextarea2, { target: { value: validJd } });

    let resolveSecondAnalysis;
    mockSkillGapApi.analyzeSkillGap.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSecondAnalysis = resolve; })
    );
    mockSkillGapApi.saveSkillGapAnalysis.mockResolvedValueOnce({ id: "sg-new" });

    // 4. Same-tick Analyze + Back must NOT navigate away or trigger overlapping requests
    const analyzeBtn2 = screen.getByRole("button", { name: /analyze skill gap/i });
    const backBtn2 = screen.getByRole("button", { name: /back/i });
    fireEvent.click(analyzeBtn2);
    fireEvent.click(backBtn2);

    expect(mockSkillGapApi.analyzeSkillGap).toHaveBeenCalledTimes(3);
    expect(screen.getByText(/Paste the Job Description/i)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/Analyzing your resume/i);

    // Settle the old superseded save while the second analysis is still in flight
    await act(async () => {
      resolveOldSave({ id: "sg-stale" });
    });

    // Newer analysis lock and loading state MUST remain active (not cleared by old save's finally)
    expect(screen.getByRole("status").textContent).toMatch(/Analyzing your resume/i);
    expect(screen.getByRole("button", { name: /analyzing/i }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: /back/i }).disabled).toBe(true);
    expect(screen.queryByText("Analysis saved to your history.")).toBeNull();
    expect(mockSkillGapApi.analyzeSkillGap).toHaveBeenCalledTimes(3);

    // Completing the second analysis transitions cleanly to Step 3 and saves
    await act(async () => {
      resolveSecondAnalysis(SAMPLE_ANALYSIS_RESULT);
    });
    await waitFor(() => expect(screen.getByText("Analysis saved to your history.")).toBeTruthy());
  });

  it("disables Continue during saved-resume reload/error, deduplicates rapid Retry clicks, and ignores stale rejections", async () => {
    const resumeA = {
      id: "00000000-0000-4000-8000-000000000031",
      title: "Platform Resume",
      full_name: "Linus Torvalds",
      role: "Kernel Lead",
      updated_at: "2026-06-08T00:00:00Z",
    };

    let rejectReload;
    let resolveRetry;
    let rejectStaleTabLoad;
    let resolveFreshTabLoad;

    mockResumeApi.listResumes
      // Initial load succeeds
      .mockResolvedValueOnce({ items: [resumeA] })
      // Reload after switching away & back stays pending then fails
      .mockImplementationOnce(
        () => new Promise((_, reject) => { rejectReload = reject; })
      )
      // Retry succeeds with resumeA again
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveRetry = resolve; })
      )
      // Stale request (will reject late)
      .mockImplementationOnce(
        () => new Promise((_, reject) => { rejectStaleTabLoad = reject; })
      )
      // Newer request succeeds before stale rejection arrives
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveFreshTabLoad = resolve; })
      );

    renderSkillGapAnalyzer();

    const uploadTab = screen.getByRole("tab", { name: /upload pdf/i });
    const savedTab = screen.getByRole("tab", { name: /my resumes/i });

    // Select a saved resume -> Continue becomes enabled
    activateRadixTab(savedTab);
    await waitFor(() => expect(screen.getByText("Platform Resume")).toBeTruthy());
    fireEvent.click(screen.getByText("Platform Resume"));
    expect(screen.getByRole("button", { name: /continue/i }).disabled).toBe(false);

    // Switch to Upload PDF, then back to My Resumes while reload is pending -> Continue MUST be disabled
    activateRadixTab(uploadTab);
    activateRadixTab(savedTab);
    expect(screen.getByRole("status").textContent).toMatch(/Loading your resumes/i);
    expect(screen.getByRole("button", { name: /continue/i }).disabled).toBe(true);

    // Reload fails -> Continue stays disabled in error state
    await act(async () => {
      rejectReload(new Error("Temporary summary failure"));
    });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Temporary summary failure/i));
    expect(screen.getByRole("button", { name: /continue/i }).disabled).toBe(true);

    // Rapid same-tick double-click on Retry -> must issue only ONE additional listResumes call
    const retryBtn = screen.getByRole("button", { name: /retry/i });
    const callsBeforeRetry = mockResumeApi.listResumes.mock.calls.length;
    fireEvent.click(retryBtn);
    fireEvent.click(retryBtn);
    expect(mockResumeApi.listResumes).toHaveBeenCalledTimes(callsBeforeRetry + 1);

    await act(async () => {
      resolveRetry({ items: [resumeA] });
    });
    await waitFor(() => expect(screen.getByText("Platform Resume")).toBeTruthy());

    // Stale rejection arriving after a newer successful load must NOT overwrite fresh results
    activateRadixTab(uploadTab);
    activateRadixTab(savedTab); // starts stale request (will reject late)
    activateRadixTab(uploadTab);
    activateRadixTab(savedTab); // starts fresh request (will resolve)

    await act(async () => {
      resolveFreshTabLoad({ items: [resumeA] });
    });
    await waitFor(() => expect(screen.getByText("Platform Resume")).toBeTruthy());

    await act(async () => {
      rejectStaleTabLoad(new Error("Stale timeout"));
    });
    expect(screen.getByText("Platform Resume")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("completes the saved-resume workflow cleanly under React.StrictMode and cleans up in-flight listResumes and analyzeSkillGap on unmount", async () => {
    const strictSummary = {
      id: "00000000-0000-4000-8000-000000000041",
      title: "StrictMode Resume",
      full_name: "Margaret Hamilton",
      role: "Director of Software",
      updated_at: "2026-06-12T00:00:00Z",
    };
    const strictFull = {
      ...strictSummary,
      content: {
        summary: "<p>Fault-tolerant flight software</p>",
        skills: [{ id: "s1", name: "Systems Engineering", level: 3 }],
        experience: [{ id: "e1", title: "Director", company: "MIT" }],
        education: [{ id: "ed1", degree: "B.A. Math", school: "Earlham" }],
      },
    };

    mockResumeApi.listResumes.mockResolvedValue({ items: [strictSummary] });
    mockResumeApi.getResumeById.mockResolvedValueOnce(strictFull);
    mockSkillGapApi.analyzeSkillGap.mockResolvedValueOnce(SAMPLE_ANALYSIS_RESULT);
    mockSkillGapApi.saveSkillGapAnalysis.mockResolvedValueOnce({ id: "sg-strict" });

    const { unmount: unmountStrict } = render(
      <React.StrictMode>
        <ToastProvider>
          <MemoryRouter initialEntries={["/skill-gap"]}>
            <Routes>
              <Route path="/skill-gap" element={<SkillGapAnalyzer />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </React.StrictMode>
    );

    activateRadixTab(screen.getByRole("tab", { name: /my resumes/i }));
    await waitFor(() => expect(screen.getByText("StrictMode Resume")).toBeTruthy());
    fireEvent.click(screen.getByText("StrictMode Resume"));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    const jdInput = await screen.findByLabelText(/job description/i);
    expect(mockResumeApi.getResumeById).toHaveBeenCalledWith(strictSummary.id);
    fireEvent.change(jdInput, {
      target: {
        value:
          "Looking for a Director of Software experienced in fault-tolerant real-time systems engineering and mission-critical software.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /analyze skill gap/i }));
    await waitFor(() => expect(screen.getByText("Analysis saved to your history.")).toBeTruthy());
    unmountStrict();

    // Unmount during in-flight listResumes
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let resolvePendingList;
    mockResumeApi.listResumes.mockImplementationOnce(
      () => new Promise((resolve) => { resolvePendingList = resolve; })
    );
    const { unmount: unmountList } = renderSkillGapAnalyzer();
    activateRadixTab(screen.getByRole("tab", { name: /my resumes/i }));
    unmountList();
    await act(async () => {
      resolvePendingList({ items: [strictSummary] });
    });

    // Unmount during in-flight analyzeSkillGap
    mockSkillGapApi.parseResumeWithAI.mockResolvedValueOnce({
      name: "Margaret Hamilton",
      role: "Director",
      skills: ["Systems Engineering"],
      experience_years: 10,
      experience: [],
      education: [],
      summary: "",
    });
    let resolvePendingAnalyze;
    mockSkillGapApi.analyzeSkillGap.mockImplementationOnce(
      () => new Promise((resolve) => { resolvePendingAnalyze = resolve; })
    );
    const { unmount: unmountAnalyze } = renderSkillGapAnalyzer();
    const pdf = new File(["%PDF-1.4"], "mh.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/upload resume pdf/i), { target: { files: [pdf] } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    const jdInput2 = await screen.findByLabelText(/job description/i);
    fireEvent.change(jdInput2, {
      target: {
        value:
          "Looking for a Director of Software experienced in fault-tolerant real-time systems engineering and mission-critical software.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /analyze skill gap/i }));
    unmountAnalyze();
    await act(async () => {
      resolvePendingAnalyze(SAMPLE_ANALYSIS_RESULT);
    });

    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});
