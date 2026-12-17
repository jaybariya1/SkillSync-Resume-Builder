import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act, cleanup } from "@testing-library/react";
import { Packer } from "docx";
import { htmlToText, buildTxtContent, buildDocxDocument, useExport } from "../hooks/useExport";
import { ResumeInfoContext } from "../context/ResumeInfoContext";
import { ToastProvider } from "../components/ui/toast.jsx";

describe("useExport helpers", () => {
  it("htmlToText converts HTML lists, breaks, and entities to readable plain text", () => {
    const html = "<p>Summary &amp; highlights</p><ul><li>Built API</li><li>Cut latency &lt; 50ms</li></ul>";
    const text = htmlToText(html);

    expect(text).toContain("Summary & highlights");
    expect(text).toContain("• Built API");
    expect(text).toContain("• Cut latency < 50ms");
    expect(text).not.toContain("<p>");
    expect(text).not.toContain("<li>");
  });

  it("buildTxtContent formats header, summary, experience, education, and skills", () => {
    const txt = buildTxtContent({
      firstName: "Jane",
      lastName: "Doe",
      role: "Full-Stack Developer",
      email: "jane@example.com",
      city: "Austin",
      country: "USA",
      summary: "<p>Experienced engineer</p>",
      experience: [
        {
          title: "Senior Dev",
          company: "Acme",
          startDate: "2022-01",
          current: true,
          description: "<ul><li>Shipped features</li></ul>",
        },
      ],
      education: [{ degree: "B.S. CS", school: "UT Austin", graduationDate: "2020" }],
      skills: [{ name: "React" }, { name: "Node.js" }],
      sectionTitles: { 1: "Profile" },
    });

    expect(txt).toContain("JANE DOE");
    expect(txt).toContain("Full-Stack Developer");
    expect(txt).toContain("jane@example.com  |  Austin, USA");
    expect(txt).toContain("PROFILE");
    expect(txt).toContain("Senior Dev  ·  Acme  ·  2022-01 – Present");
    expect(txt).toContain("• Shipped features");
    expect(txt).toContain("B.S. CS  ·  UT Austin  ·  2020");
    expect(txt).toContain("React, Node.js");
  });

  it("buildDocxDocument generates a valid DOCX archive with resume sections", async () => {
    const doc = await buildDocxDocument({
      firstName: "Jane",
      lastName: "Doe",
      role: "Software Engineer",
      email: "jane@example.com",
      phone: "555-0199",
      location: "Austin, TX",
      summary: "<p>Built scalable web applications.</p>",
      experience: [
        {
          title: "Backend Engineer",
          company: "Acme Corp",
          location: "Remote",
          startDate: "2021-05",
          current: true,
          description: "<ul><li>Designed REST APIs</li><li>Reduced query latency</li></ul>",
        },
      ],
      education: [
        {
          degree: "B.S. Computer Science",
          school: "State University",
          graduationDate: "2021",
          gpa: "3.9",
        },
      ],
      skills: [{ name: "TypeScript" }, { name: "PostgreSQL" }],
      certifications: [{ name: "AWS Developer", issuer: "AWS", date: "2024" }],
      volunteer: [{ role: "Mentor", organization: "Code Club", startDate: "2023", description: "Mentored students" }],
      awards: [{ title: "Hackathon Winner", issuer: "DevConf", date: "2023" }],
      sectionTitles: { 1: "Executive Summary" },
    });

    const buffer = await Packer.toBuffer(doc);
    expect(buffer).toBeTruthy();
    expect(buffer.byteLength).toBeGreaterThan(1000);
    // DOCX files are ZIP archives starting with "PK" (0x50, 0x4b)
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);

    // Verify expected OOXML structure entries exist in the generated archive
    const rawArchive = new TextDecoder("latin1").decode(buffer);
    expect(rawArchive).toContain("word/document.xml");
    expect(rawArchive).toContain("[Content_Types].xml");
  });

  it("buildDocxDocument handles minimal empty resume data gracefully", async () => {
    const doc = await buildDocxDocument({});
    const buffer = await Packer.toBuffer(doc);

    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
  });
});

describe("useExport hook — toast notifications, PDF error propagation & unmount safety", () => {
  const SAMPLE_RESUME = {
    title: "Staff Engineer Resume",
    firstName: "Ada",
    lastName: "Lovelace",
    role: "Staff Engineer",
    email: "ada@example.com",
    summary: "<p>Distributed systems leader</p>",
    experience: [],
    education: [],
    skills: [{ id: "s1", name: "TypeScript", level: 3 }],
  };

  function ExportHarness() {
    const { handleExport, exporting } = useExport();
    return React.createElement(
      "div",
      null,
      React.createElement("span", { "data-testid": "exporting-state" }, exporting || "idle"),
      React.createElement(
        "button",
        { type: "button", onClick: () => handleExport("pdf") },
        "Export PDF"
      ),
      React.createElement(
        "button",
        { type: "button", onClick: () => handleExport("docx") },
        "Export DOCX"
      ),
      React.createElement(
        "button",
        { type: "button", onClick: () => handleExport("txt") },
        "Export TXT"
      )
    );
  }

  function renderExportHarness({ showHarness = true, resumeData = SAMPLE_RESUME } = {}) {
    return render(
      React.createElement(
        ToastProvider,
        null,
        React.createElement(
          ResumeInfoContext.Provider,
          { value: { resumeData } },
          showHarness
            ? React.createElement(ExportHarness, { resumeData })
            : React.createElement("div", { "data-testid": "unmounted-export" }, "Unmounted")
        )
      )
    );
  }

  afterEach(() => {
    cleanup();
    document.getElementById("resume-preview")?.parentElement?.remove();
    document.getElementById("resume-print-container")?.remove();
    document.getElementById("resume-print-style")?.remove();
    vi.restoreAllMocks();
  });

  it("shows one destructive toast and resets loading when PDF preview is missing or window.print throws, while cleaning up DOM", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    renderExportHarness();

    // 1. Missing #resume-preview -> destructive toast + loading resets
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    const missingAlert = await screen.findByRole("alert");
    expect(missingAlert.getAttribute("data-variant")).toBe("destructive");
    expect(missingAlert.textContent).toContain("PDF export failed");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByTestId("exporting-state").textContent).toBe("idle");

    // Dismiss prior toast before checking window.print failure
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByRole("alert")).toBeNull();

    // 2. window.print() throws -> restores #resume-preview DOM, clears print style, shows destructive toast
    const host = document.createElement("div");
    const preview = document.createElement("div");
    preview.id = "resume-preview";
    host.appendChild(preview);
    document.body.appendChild(host);

    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      throw new Error("Print dialog unavailable");
    });

    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    const printAlert = await screen.findByRole("alert");
    expect(printAlert.getAttribute("data-variant")).toBe("destructive");
    expect(printAlert.textContent).toContain("PDF export failed");
    expect(printAlert.textContent).not.toContain("Print dialog unavailable");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByTestId("exporting-state").textContent).toBe("idle");
    expect(preview.parentNode).toBe(host);
    expect(document.getElementById("resume-print-style")?.textContent).toBe("");

    printSpy.mockRestore();
    host.remove();
    errorSpy.mockRestore();
  });

  it("does not emit a duplicate success toast on successful PDF export", async () => {
    const host = document.createElement("div");
    const preview = document.createElement("div");
    preview.id = "resume-preview";
    host.appendChild(preview);
    document.body.appendChild(host);

    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      window.dispatchEvent(new Event("afterprint"));
    });

    renderExportHarness();
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));

    await waitFor(() => {
      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("exporting-state").textContent).toBe("idle");
    });
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();

    printSpy.mockRestore();
    host.remove();
  });

  it("shows success toast on successful DOCX and TXT downloads and destructive toast on failure", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const createUrlMock = vi.fn(() => "blob:mock-download");
    const revokeUrlMock = vi.fn();
    URL.createObjectURL = createUrlMock;
    URL.revokeObjectURL = revokeUrlMock;
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      renderExportHarness();

      // Successful TXT export -> success toast
      fireEvent.click(screen.getByRole("button", { name: "Export TXT" }));
      const txtToast = await screen.findByRole("status");
      expect(txtToast.getAttribute("data-variant")).toBe("success");
      expect(txtToast.textContent).toContain("TXT downloaded");
      expect(screen.getByTestId("exporting-state").textContent).toBe("idle");
      fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));

      // Successful DOCX export -> success toast
      fireEvent.click(screen.getByRole("button", { name: "Export DOCX" }));
      const docxToast = await screen.findByRole("status");
      expect(docxToast.getAttribute("data-variant")).toBe("success");
      expect(docxToast.textContent).toContain("DOCX downloaded");
      expect(screen.getByTestId("exporting-state").textContent).toBe("idle");
      fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));

      // Failing TXT export -> destructive toast, no success toast, loading resets
      createUrlMock.mockImplementationOnce(() => {
        throw new Error("Blob allocation failed");
      });
      fireEvent.click(screen.getByRole("button", { name: "Export TXT" }));
      const txtError = await screen.findByRole("alert");
      expect(txtError.getAttribute("data-variant")).toBe("destructive");
      expect(txtError.textContent).toContain("TXT export failed");
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.getByTestId("exporting-state").textContent).toBe("idle");
      fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));

      // Failing DOCX export -> destructive toast, no success toast, loading resets
      const toBlobSpy = vi.spyOn(Packer, "toBlob").mockRejectedValueOnce(new Error("Packer crashed"));
      fireEvent.click(screen.getByRole("button", { name: "Export DOCX" }));
      const docxError = await screen.findByRole("alert");
      expect(docxError.getAttribute("data-variant")).toBe("destructive");
      expect(docxError.textContent).toContain("DOCX export failed");
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.getByTestId("exporting-state").textContent).toBe("idle");
      toBlobSpy.mockRestore();
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      anchorClickSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("does not dispatch success or error toasts if consumer unmounts while export is pending", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let resolveBlob;
    const toBlobSpy = vi.spyOn(Packer, "toBlob").mockImplementationOnce(
      () => new Promise((resolve) => { resolveBlob = resolve; })
    );
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:late-docx");
    URL.revokeObjectURL = vi.fn();
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      const { rerender } = renderExportHarness({ showHarness: true });
      fireEvent.click(screen.getByRole("button", { name: "Export DOCX" }));
      await waitFor(() => expect(toBlobSpy).toHaveBeenCalledTimes(1));

      // Unmount ExportHarness while keeping ToastProvider mounted
      rerender(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(
            ResumeInfoContext.Provider,
            { value: { resumeData: SAMPLE_RESUME } },
            React.createElement("div", { "data-testid": "unmounted-export" }, "Unmounted")
          )
        )
      );
      expect(screen.getByTestId("unmounted-export")).toBeTruthy();

      await act(async () => {
        resolveBlob(new Blob(["docx"]));
        await Promise.resolve();
      });

      expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();

      // Also verify rejection after unmount dispatches no error toast
      let rejectBlob;
      toBlobSpy.mockImplementationOnce(
        () => new Promise((_, reject) => { rejectBlob = reject; })
      );
      rerender(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(
            ResumeInfoContext.Provider,
            { value: { resumeData: SAMPLE_RESUME } },
            React.createElement(ExportHarness, { resumeData: SAMPLE_RESUME })
          )
        )
      );
      fireEvent.click(screen.getByRole("button", { name: "Export DOCX" }));
      await waitFor(() => expect(toBlobSpy).toHaveBeenCalledTimes(2));

      rerender(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(
            ResumeInfoContext.Provider,
            { value: { resumeData: SAMPLE_RESUME } },
            React.createElement("div", { "data-testid": "unmounted-export-2" }, "Unmounted 2")
          )
        )
      );

      await act(async () => {
        rejectBlob(new Error("Late docx failure"));
        await Promise.resolve();
      });

      expect(screen.getByRole("region", { name: "Notifications" })).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByRole("status")).toBeNull();
    } finally {
      toBlobSpy.mockRestore();
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      anchorClickSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
