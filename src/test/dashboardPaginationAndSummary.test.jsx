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
});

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

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/skill-gap"]}>
          <Routes>
            <Route path="/skill-gap" element={<SkillGapAnalyzer />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    );

    // Shared AppHeader renders with Skill Gap active and AccountMenu available
    const sgNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(sgNav).getByRole("link", { name: /skill gap/i }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("button", { name: /account menu for dev user/i })).toBeTruthy();

    // Switch to "My Resumes" tab
    fireEvent.click(screen.getByRole("button", { name: /my resumes/i }));

    await waitFor(() => expect(screen.getByText("Backend Engineer Summary")).toBeTruthy());
    expect(mockResumeApi.listResumes).toHaveBeenCalledWith({
      view: "summary",
      limit: 50,
      offset: 0,
    });

    // Select summary resume and click Continue -> failure handled gracefully
    fireEvent.click(screen.getByText("Backend Engineer Summary"));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));

    await waitFor(() => expect(screen.getByText(/Failed to load full resume/i)).toBeTruthy());
    expect(mockResumeApi.getResumeById).toHaveBeenCalledWith(summaryItem.id);
    expect(screen.queryByText(/Paste the Job Description/i)).toBeNull();

    // Retry: re-select from "My Resumes" after step remounts from loading state -> fetches full resume & advances to Step 2
    mockResumeApi.listResumes.mockResolvedValueOnce({
      items: [summaryItem],
      pagination: { limit: 50, offset: 0, total: 1, hasMore: false },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /my resumes/i })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /my resumes/i }));
    await waitFor(() => expect(screen.getByText("Backend Engineer Summary")).toBeTruthy());
    fireEvent.click(screen.getByText("Backend Engineer Summary"));
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    await waitFor(() => expect(screen.getByText(/Paste the Job Description/i)).toBeTruthy());
    expect(mockResumeApi.getResumeById).toHaveBeenCalledTimes(2);

    // Step 2: submit a JD and verify complete fetched resume fields are passed into analyzeSkillGap()
    mockSkillGapApi.analyzeSkillGap.mockResolvedValueOnce({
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
    });
    mockSkillGapApi.saveSkillGapAnalysis.mockResolvedValueOnce({ id: "sg-1" });

    const jdTextarea = screen.getByPlaceholderText(/paste the full job description/i);
    fireEvent.change(jdTextarea, {
      target: {
        value:
          "We are hiring a Staff Backend Engineer with production Node.js, PostgreSQL, and distributed systems experience.",
      },
    });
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
  });
});
