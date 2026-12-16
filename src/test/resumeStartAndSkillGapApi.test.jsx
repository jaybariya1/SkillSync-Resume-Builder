import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const mockApiPost = vi.fn();

vi.mock("../services/apiClient", () => ({
  apiPost: (...args) => mockApiPost(...args),
}));

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }),
    },
    from: vi.fn(),
  },
}));

vi.mock("../components/resume/ResumeEditor", () => {
  function MockResumeEditor({ mode }) {
    const [clicks, setClicks] = React.useState(0);
    return (
      <div data-testid="mock-resume-editor">
        <span>Editor ({mode})</span>
        <button type="button" onClick={() => setClicks((c) => c + 1)}>
          Editor Action ({clicks})
        </button>
      </div>
    );
  }
  return { default: MockResumeEditor };
});

import ResumeStartModal from "../components/resume/ResumeStartModal";
import CreateResume from "../pages/CreateResume";
import { ResumeInfoContext } from "../context/ResumeInfoContext";
import { parseResumeWithAI, analyzeSkillGap } from "../services/skillGapAnalyzer";

beforeEach(() => {
  mockApiPost.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("ResumeStartModal — Express API PDF & LinkedIn migration", () => {
  it("uploads PDF via FormData with format=editor to /api/ai/parse-resume and applies parsed data", async () => {
    const setResumeData = vi.fn();
    const onSelect = vi.fn();
    mockApiPost.mockResolvedValueOnce({
      firstName: "Grace",
      lastName: "Hopper",
      email: "grace@navy.mil",
      role: "Compiler Engineer",
      skills: ["COBOL", "Compilers"],
      experience: [{ title: "Rear Admiral", company: "US Navy", startDate: "1943", endDate: "1986", current: false, description: "Built COBOL" }],
      education: [{ degree: "Ph.D. Mathematics", school: "Yale", graduationDate: "1934" }],
      project: [{ title: "A-0 System", tech: "Assembly", description: "First compiler" }],
    });

    const { getByText, container } = render(
      <ResumeInfoContext.Provider value={{ setResumeData }}>
        <ResumeStartModal onSelect={onSelect} onClose={vi.fn()} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(getByText("Upload existing resume"));

    const input = container.querySelector('input[type="file"]');
    const file = new File(["%PDF-1.4 sample"], "grace.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(getByText("Resume parsed successfully!")).toBeTruthy());

    expect(mockApiPost).toHaveBeenCalledTimes(1);
    const [path, body] = mockApiPost.mock.calls[0];
    expect(path).toBe("/api/ai/parse-resume");
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("format")).toBe("editor");
    expect(body.get("file")).toBeInstanceOf(File);

    fireEvent.click(getByText(/fill my resume with this data/i));
    expect(setResumeData).toHaveBeenCalledTimes(1);
    const applied = setResumeData.mock.calls[0][0];
    expect(applied.firstName).toBe("Grace");
    expect(applied.lastName).toBe("Hopper");
    expect(applied.skills.map((s) => s.name)).toEqual(["COBOL", "Compilers"]);
    expect(onSelect).toHaveBeenCalledWith("prefilled");
  });

  it("handles LinkedIn 422 LINKEDIN_UNAVAILABLE with actionable guidance and PDF fallback button", async () => {
    const err = new Error(
      "LinkedIn blocks automated profile fetching. Please export your LinkedIn profile as a PDF (More → Save to PDF) and upload it instead."
    );
    err.status = 422;
    err.code = "LINKEDIN_UNAVAILABLE";
    mockApiPost.mockRejectedValueOnce(err);

    const { getByText, getByPlaceholderText } = render(
      <ResumeInfoContext.Provider value={{ setResumeData: vi.fn() }}>
        <ResumeStartModal onSelect={vi.fn()} onClose={vi.fn()} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(getByText("Import from LinkedIn"));
    fireEvent.change(getByPlaceholderText("https://linkedin.com/in/your-name"), {
      target: { value: "https://www.linkedin.com/in/jane-doe" },
    });
    fireEvent.click(getByText("Import my LinkedIn profile"));

    await waitFor(() => expect(getByText(/LinkedIn blocks automated profile fetching/i)).toBeTruthy());
    expect(mockApiPost).toHaveBeenCalledWith("/api/ai/parse-linkedin", {
      linkedinUrl: "https://www.linkedin.com/in/jane-doe",
    });

    // Clicking "Upload PDF instead" switches cleanly to the PDF upload view
    fireEvent.click(getByText("Upload PDF instead"));
    expect(getByText("Click to upload your PDF")).toBeTruthy();
  });

  it("provides Dialog ARIA semantics, handles controlled open/close, Escape dismissal while idle, and restores focus to trigger", async () => {
    function ControlledHarness() {
      const [open, setOpen] = useState(false);
      return (
        <ResumeInfoContext.Provider value={{ setResumeData: vi.fn() }}>
          <button type="button" onClick={() => setOpen(true)}>
            Start New Resume
          </button>
          <ResumeStartModal
            isOpen={open}
            onSelect={vi.fn()}
            onClose={() => setOpen(false)}
          />
        </ResumeInfoContext.Provider>
      );
    }

    render(<ControlledHarness />);
    const trigger = screen.getByRole("button", { name: "Start New Resume" });
    trigger.focus();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-labelledby")).toBe(
      screen.getByText("Create a new resume").id
    );
    expect(dialog.getAttribute("aria-describedby")).toBe(
      screen.getByText("Choose how you'd like to get started").id
    );

    // Escape closes while idle and restores focus to trigger
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));

    // Close button also closes cleanly
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("invokes onSelect('scratch') when Start from scratch is clicked", () => {
    const onSelect = vi.fn();
    render(
      <ResumeInfoContext.Provider value={{ setResumeData: vi.fn() }}>
        <ResumeStartModal onSelect={onSelect} onClose={vi.fn()} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /start from scratch/i }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("scratch");
  });

  it("enforces PDF file input accept='.pdf' and rejects PDFs exceeding 10 MB without calling apiPost", () => {
    const { container } = render(
      <ResumeInfoContext.Provider value={{ setResumeData: vi.fn() }}>
        <ResumeStartModal onSelect={vi.fn()} onClose={vi.fn()} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /upload existing resume/i }));

    const fileInput = container.querySelector('input[type="file"]');
    expect(fileInput).toBeTruthy();
    expect(fileInput.getAttribute("accept")).toBe(".pdf");

    const oversizedPdf = new File(["%PDF-1.4 oversized"], "huge.pdf", {
      type: "application/pdf",
    });
    Object.defineProperty(oversizedPdf, "size", {
      value: 10 * 1024 * 1024 + 1,
    });

    fireEvent.change(fileInput, { target: { files: [oversizedPdf] } });
    expect(screen.getByRole("alert").textContent).toContain(
      "PDF file exceeds the 10 MB size limit."
    );
    expect(mockApiPost).not.toHaveBeenCalled();
  });

  it("handles PDF upload loading, dismissal protection, duplicate upload prevention, failure, and retry", async () => {
    let rejectFirst;
    mockApiPost
      .mockImplementationOnce(
        () =>
          new Promise((_, rej) => {
            rejectFirst = rej;
          })
      )
      .mockResolvedValueOnce({
        firstName: "Katherine",
        lastName: "Johnson",
        email: "kj@nasa.gov",
        role: "Orbital Mathematician",
        skills: ["Orbital Mechanics"],
        experience: [],
        education: [],
        project: [],
      });

    const onClose = vi.fn();
    const { container } = render(
      <ResumeInfoContext.Provider value={{ setResumeData: vi.fn() }}>
        <ResumeStartModal onSelect={vi.fn()} onClose={onClose} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /upload existing resume/i }));
    const fileInput = container.querySelector('input[type="file"]');

    // Reject non-PDF cleanly
    const txtFile = new File(["plain text"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [txtFile] } });
    expect(screen.getByRole("alert").textContent).toContain("Only PDF files are supported.");
    expect(mockApiPost).not.toHaveBeenCalled();

    // Retry and upload valid PDF -> enters loading state
    fireEvent.click(screen.getByRole("button", { name: /try another file/i }));
    const pdf1 = new File(["%PDF-1.4 one"], "one.pdf", { type: "application/pdf" });
    const pdf2 = new File(["%PDF-1.4 two"], "two.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [pdf1] } });
    // Duplicate upload during active loading is blocked
    fireEvent.change(fileInput, { target: { files: [pdf2] } });
    expect(mockApiPost).toHaveBeenCalledTimes(1);

    // Loading state disables back button, hides Close button, blocks Escape & overlay
    expect(screen.getByRole("status").textContent).toContain("Reading your resume with AI");
    expect(screen.getByRole("button", { name: /back to start options/i }).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();

    // Allow Radix DismissableLayer's setTimeout(0) listener registration to complete
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    expect(overlay).toBeTruthy();
    fireEvent.pointerDown(overlay);
    fireEvent.click(overlay);
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();

    // First upload fails -> surfaces error & allows retry
    await act(async () => {
      rejectFirst(new Error("PDF parsing timed out"));
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("PDF parsing timed out");
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();

    // Retry succeeds
    fireEvent.click(screen.getByRole("button", { name: /try another file/i }));
    fireEvent.change(fileInput, { target: { files: [pdf2] } });
    await waitFor(() => expect(screen.getByText("Resume parsed successfully!")).toBeTruthy());
    expect(mockApiPost).toHaveBeenCalledTimes(2);
  });

  it("handles LinkedIn validation, duplicate-submission prevention, loading protection, and successful import", async () => {
    let resolveImport;
    mockApiPost.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveImport = res;
        })
    );

    const setResumeData = vi.fn();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    render(
      <ResumeInfoContext.Provider value={{ setResumeData }}>
        <ResumeStartModal onSelect={onSelect} onClose={onClose} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /import from linkedin/i }));

    // Invalid URL triggers validation error
    const urlInput = screen.getByLabelText(/linkedin profile url/i);
    fireEvent.change(urlInput, { target: { value: "https://example.com/not-linkedin" } });
    fireEvent.click(screen.getByRole("button", { name: /import my linkedin profile/i }));
    expect(screen.getByRole("alert").textContent).toContain(
      "Please enter a valid LinkedIn profile URL."
    );
    expect(mockApiPost).not.toHaveBeenCalled();

    // Retry with valid URL and fire rapid double-click -> only 1 API call
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    const retryUrlInput = screen.getByLabelText(/linkedin profile url/i);
    fireEvent.change(retryUrlInput, {
      target: { value: "https://linkedin.com/in/margaret-hamilton" },
    });
    const importBtn = screen.getByRole("button", { name: /import my linkedin profile/i });
    fireEvent.click(importBtn);
    fireEvent.click(importBtn);
    expect(mockApiPost).toHaveBeenCalledTimes(1);

    // Loading hides Close button, disables Back, and blocks Escape & overlay dismissal
    expect(screen.getByRole("status").textContent).toContain(
      "Fetching and parsing your LinkedIn profile"
    );
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.getByRole("button", { name: /back to start options/i }).disabled).toBe(true);

    // Wait for Radix DismissableLayer listener registration before interacting with overlay
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    expect(overlay).toBeTruthy();
    fireEvent.pointerDown(overlay);
    fireEvent.click(overlay);
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();

    await act(async () => {
      resolveImport({
        firstName: "Margaret",
        lastName: "Hamilton",
        email: "margaret@mit.edu",
        role: "Director of Software Engineering",
        skills: ["Systems Engineering"],
        experience: [{ title: "Director", company: "MIT Instrumentation Lab" }],
        education: [],
        project: [],
      });
    });

    await waitFor(() => expect(screen.getByText("LinkedIn profile imported!")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /fill my resume with this data/i }));
    expect(setResumeData).toHaveBeenCalledTimes(1);
    expect(setResumeData.mock.calls[0][0].firstName).toBe("Margaret");
    expect(onSelect).toHaveBeenCalledWith("prefilled");
  });

  it("does not trigger post-unmount callbacks when a pending PDF upload resolves after unmount", async () => {
    let resolveUpload;
    mockApiPost.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveUpload = res;
        })
    );

    const setResumeData = vi.fn();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    const { container, unmount } = render(
      <ResumeInfoContext.Provider value={{ setResumeData }}>
        <ResumeStartModal onSelect={onSelect} onClose={onClose} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /upload existing resume/i }));
    const fileInput = container.querySelector('input[type="file"]');
    const pdf = new File(["%PDF-1.4 sample"], "unmount-resolve.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [pdf] } });

    expect(mockApiPost).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toBeTruthy();

    unmount();

    await act(async () => {
      resolveUpload({
        firstName: "Grace",
        lastName: "Hopper",
        skills: ["COBOL"],
      });
      await Promise.resolve();
    });

    expect(setResumeData).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.getAttribute("data-scroll-locked")).toBeNull();
  });

  it("does not trigger post-unmount callbacks when a pending PDF upload rejects after unmount", async () => {
    let rejectUpload;
    mockApiPost.mockImplementationOnce(
      () =>
        new Promise((_, rej) => {
          rejectUpload = rej;
        })
    );

    const setResumeData = vi.fn();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    const { container, unmount } = render(
      <ResumeInfoContext.Provider value={{ setResumeData }}>
        <ResumeStartModal onSelect={onSelect} onClose={onClose} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /upload existing resume/i }));
    const fileInput = container.querySelector('input[type="file"]');
    const pdf = new File(["%PDF-1.4 sample"], "unmount-reject.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [pdf] } });

    expect(mockApiPost).toHaveBeenCalledTimes(1);
    unmount();

    await act(async () => {
      rejectUpload(new Error("Upload aborted after unmount"));
      await Promise.resolve();
    });

    expect(setResumeData).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.getAttribute("data-scroll-locked")).toBeNull();
  });

  it("does not trigger post-unmount callbacks when a pending LinkedIn import resolves after unmount", async () => {
    let resolveImport;
    mockApiPost.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveImport = res;
        })
    );

    const setResumeData = vi.fn();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    const { unmount } = render(
      <ResumeInfoContext.Provider value={{ setResumeData }}>
        <ResumeStartModal onSelect={onSelect} onClose={onClose} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /import from linkedin/i }));
    fireEvent.change(screen.getByLabelText(/linkedin profile url/i), {
      target: { value: "https://linkedin.com/in/unmount-resolve" },
    });
    fireEvent.click(screen.getByRole("button", { name: /import my linkedin profile/i }));

    expect(mockApiPost).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toBeTruthy();

    unmount();

    await act(async () => {
      resolveImport({
        firstName: "Margaret",
        lastName: "Hamilton",
        skills: ["Systems Engineering"],
      });
      await Promise.resolve();
    });

    expect(setResumeData).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.getAttribute("data-scroll-locked")).toBeNull();
  });

  it("does not trigger post-unmount callbacks when a pending LinkedIn import rejects after unmount", async () => {
    let rejectImport;
    mockApiPost.mockImplementationOnce(
      () =>
        new Promise((_, rej) => {
          rejectImport = rej;
        })
    );

    const setResumeData = vi.fn();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    const { unmount } = render(
      <ResumeInfoContext.Provider value={{ setResumeData }}>
        <ResumeStartModal onSelect={onSelect} onClose={onClose} />
      </ResumeInfoContext.Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: /import from linkedin/i }));
    fireEvent.change(screen.getByLabelText(/linkedin profile url/i), {
      target: { value: "https://linkedin.com/in/unmount-reject" },
    });
    fireEvent.click(screen.getByRole("button", { name: /import my linkedin profile/i }));

    expect(mockApiPost).toHaveBeenCalledTimes(1);
    unmount();

    await act(async () => {
      rejectImport(new Error("LinkedIn fetch failed after unmount"));
      await Promise.resolve();
    });

    expect(setResumeData).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.getAttribute("data-scroll-locked")).toBeNull();
  });

  it("integrates with CreateResume parent: unmounts dialog cleanly, releases body scroll lock, and leaves destination screen usable", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/resume/new"]}>
        <Routes>
          <Route path="/resume/new" element={<CreateResume mode="create" />} />
          <Route path="/dashboard" element={<div data-testid="dashboard-page">Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    // CreateResume opens ResumeStartModal initially with Radix scroll lock active
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeTruthy();
    expect(document.body.getAttribute("data-scroll-locked")).toBeTruthy();

    // Scratch creation unmounts modal, cleans up overlay & scroll lock, and renders usable editor
    fireEvent.click(screen.getByRole("button", { name: /start from scratch/i }));
    await waitFor(() => expect(screen.getByTestId("mock-resume-editor")).toBeTruthy());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeNull();
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();
    await waitFor(() => expect(document.body.getAttribute("data-scroll-locked")).toBeNull());
    expect(!document.activeElement || document.activeElement.isConnected).toBe(true);

    const editorAction = screen.getByRole("button", { name: "Editor Action (0)" });
    fireEvent.click(editorAction);
    expect(screen.getByRole("button", { name: "Editor Action (1)" })).toBeTruthy();
    unmount();

    // Closing ResumeStartModal navigates back to /dashboard, releases scroll lock, and leaves Dashboard usable
    const onDashboardClick = vi.fn();
    render(
      <MemoryRouter initialEntries={["/resume/new"]}>
        <Routes>
          <Route path="/resume/new" element={<CreateResume mode="create" />} />
          <Route
            path="/dashboard"
            element={
              <div data-testid="dashboard-page">
                <span>Dashboard</span>
                <button type="button" onClick={onDashboardClick}>
                  Dashboard Action
                </button>
              </div>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    const dialog = screen.getByRole("dialog");
    expect(document.body.getAttribute("data-scroll-locked")).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "Escape" });

    await waitFor(() => expect(screen.getByTestId("dashboard-page")).toBeTruthy());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeNull();
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();
    await waitFor(() => expect(document.body.getAttribute("data-scroll-locked")).toBeNull());
    expect(!document.activeElement || document.activeElement.isConnected).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Dashboard Action" }));
    expect(onDashboardClick).toHaveBeenCalledTimes(1);
  });
});

describe("skillGapAnalyzer service — Express API migration", () => {
  it("parseResumeWithAI sends FormData with format=skill_gap for PDF File inputs", async () => {
    mockApiPost.mockResolvedValueOnce({
      name: "Ada Lovelace",
      role: "Mathematician",
      skills: ["Algorithms"],
      experience_years: 5,
      experience: [],
      education: [],
      summary: "Pioneer",
    });

    const file = new File(["%PDF-1.4 content"], "ada.pdf", { type: "application/pdf" });
    const parsed = await parseResumeWithAI(file);

    expect(parsed.name).toBe("Ada Lovelace");
    const [path, body] = mockApiPost.mock.calls[0];
    expect(path).toBe("/api/ai/parse-resume");
    expect(body).toBeInstanceOf(FormData);
    expect(body.get("format")).toBe("skill_gap");
    expect(body.get("file")).toBeInstanceOf(File);
  });

  it("parseResumeWithAI sends JSON with format=skill_gap for plain text inputs", async () => {
    mockApiPost.mockResolvedValueOnce({
      name: "Alan Turing",
      role: "Computer Scientist",
      skills: ["Cryptography"],
      experience_years: 10,
      experience: [],
      education: [],
      summary: "",
    });

    const parsed = await parseResumeWithAI("Alan Turing — Computer Scientist specializing in cryptography.");
    expect(parsed.name).toBe("Alan Turing");
    expect(mockApiPost).toHaveBeenCalledWith("/api/ai/parse-resume", {
      resumeText: "Alan Turing — Computer Scientist specializing in cryptography.",
      format: "skill_gap",
    });
  });

  it("analyzeSkillGap sends structured JSON to /api/skill-gap/analyze and returns analysis result", async () => {
    const expected = {
      job_title: "Full Stack Engineer",
      match_score: 78,
      matched_skills: ["React", "Node.js"],
      missing_skills: [{ skill: "Docker", priority: "high", reason: "Required for deployments" }],
      jd_required_skills: ["React", "Node.js", "Docker"],
      strengths: ["Strong JavaScript foundation"],
      weaknesses: ["No container experience"],
      overall_assessment: "Strong candidate with minor DevOps gap.",
      roadmap: [{ phase: 1, title: "Containers", items: [{ action: "Learn Docker", resource: "Docker Docs", time: "1 week", type: "course" }] }],
      resume_tips: ["Quantify API latency improvements"],
    };
    mockApiPost.mockResolvedValueOnce(expected);

    const resumeData = { name: "Jane", role: "Engineer", skills: ["React", "Node.js"], experience_years: 3 };
    const jd = "We are hiring a Full Stack Engineer proficient in React, Node.js, and Docker for cloud deployments.";
    const result = await analyzeSkillGap(resumeData, jd);

    expect(result).toEqual(expected);
    expect(mockApiPost).toHaveBeenCalledWith("/api/skill-gap/analyze", {
      resumeData,
      jobDescription: jd,
    });
  });
});
