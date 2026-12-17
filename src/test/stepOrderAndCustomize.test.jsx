import React, { useState } from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent, screen, within, waitFor } from "@testing-library/react";
import {
  DEFAULT_STEP_ORDER,
  PAGE_MARGIN_MAP,
  resolveStepOrder,
  parsePageMargin,
  normalizeResumeData,
} from "../lib/resumeSchema";
import { rowToResumeData } from "../lib/resumePayload";
import { TEMPLATES } from "../components/resume/templates";
import ResumePreview from "../components/resume/ResumePreview";
import CustomizePanel from "../components/resume/CustomizePanel";
import { ResumeInfoContext } from "../context/ResumeInfoContext";
import { exportPDF } from "../hooks/useExport";

afterEach(() => {
  cleanup();
  document.getElementById("resume-print-style")?.remove();
  document.getElementById("resume-print-container")?.remove();
  vi.restoreAllMocks();
});

const FULL_RESUME = {
  id: "r-100",
  title: "Senior Engineer Resume",
  firstName: "Jordan",
  lastName: "Patel",
  role: "Staff Engineer",
  email: "jordan@example.com",
  phone: "555-0199",
  location: "Seattle, WA",
  summary: "<p>Distributed systems architect.</p>",
  experience: [
    { id: "e1", title: "Staff Engineer", company: "Nimbus", startDate: "2022", current: true, description: "<p>Led core infra.</p>" },
  ],
  education: [
    { id: "ed1", degree: "M.S. CS", school: "UW", graduationDate: "2018" },
  ],
  skills: [
    { id: "s1", name: "TypeScript", level: 3 },
    { id: "s2", name: "Rust", level: 2 },
    { id: "s3", name: "Kubernetes", level: 3 },
  ],
  project: [
    { id: "p1", title: "EdgeKV", tech: "Rust", url: "https://example.com/edgekv", description: "<p>Global KV store.</p>" },
  ],
  certifications: [{ id: "c1", name: "CKA", issuer: "CNCF", date: "2024" }],
  languages: [{ id: "l1", name: "English", proficiency: "Native" }],
  volunteer: [{ id: "v1", role: "Mentor", organization: "LocalTech", startDate: "2023", endDate: "Present" }],
  awards: [{ id: "a1", title: "Innovator Award", issuer: "Nimbus", date: "2024" }],
};

describe("resolveStepOrder & parsePageMargin helpers", () => {
  it("returns default order when stepOrder is missing, null, empty, or invalid", () => {
    expect(resolveStepOrder(undefined)).toEqual(DEFAULT_STEP_ORDER);
    expect(resolveStepOrder(null)).toEqual(DEFAULT_STEP_ORDER);
    expect(resolveStepOrder([])).toEqual(DEFAULT_STEP_ORDER);
    expect(resolveStepOrder("invalid")).toEqual(DEFAULT_STEP_ORDER);
    expect(resolveStepOrder([0, 6, 99, "abc", null])).toEqual(DEFAULT_STEP_ORDER);
  });

  it("respects custom order, deduplicates, ignores invalid IDs, and appends missing IDs", () => {
    const input = [5, 2, 5, 99, "bad", 4];
    const snapshot = [...input];
    const result = resolveStepOrder(input);

    expect(result).toEqual([5, 2, 4, 1, 3]);
    // Must not mutate input
    expect(input).toEqual(snapshot);
  });

  it("handles legacy Supabase rows without step_order safely and without mutating input", () => {
    const legacyRow = {
      id: "legacy-1",
      title: "Old Resume",
      full_name: "Sam Lee",
      step_order: null,
      content: { summary: "<p>Hello</p>", customExtra: "keep-me" },
    };
    const normalized = rowToResumeData(legacyRow);
    expect(normalized.stepOrder).toEqual([1, 2, 3, 4, 5]);
    expect(normalized.compactSpacing).toBe(false);
    expect(normalized.showPhoto).toBe(false);
    expect(normalized.twoColumnSkills).toBe(false);
    expect(normalized.pageMargin).toBe("");
    expect(normalized.customExtra).toBe("keep-me");
  });

  it("parses valid pageMargin values and returns null for empty or invalid strings", () => {
    expect(parsePageMargin(PAGE_MARGIN_MAP.Narrow)).toEqual({ paddingY: 32, paddingX: 40, css: "32px 40px" });
    expect(parsePageMargin(PAGE_MARGIN_MAP.Wide)).toEqual({ paddingY: 64, paddingX: 80, css: "64px 80px" });
    expect(parsePageMargin("")).toBeNull();
    expect(parsePageMargin("invalid")).toBeNull();
  });
});

describe("All 9 templates respect stepOrder", () => {
  const customOrder = [5, 4, 3, 2, 1];
  const singleColumnTemplates = ["modern", "elegant", "minimal", "traditional", "impact", "timeline", "academic"];

  for (const templateId of singleColumnTemplates) {
    it(`renders core sections in custom stepOrder in single-column template "${templateId}"`, () => {
      const Component = TEMPLATES[templateId].component;
      const { container } = render(<Component data={{ ...FULL_RESUME, stepOrder: customOrder }} />);
      const ids = Array.from(container.querySelectorAll("[data-section-id]")).map((el) =>
        Number(el.getAttribute("data-section-id"))
      );
      expect(ids).toEqual([5, 4, 3, 2, 1]);
      // Optional additional sections are still rendered
      expect(container.textContent).toContain("CKA");
      expect(container.textContent).toContain("English");
      expect(container.textContent).toContain("LocalTech");
      expect(container.textContent).toContain("Innovator Award");
    });
  }

  it("orders sidebar and main sections independently by stepOrder in Template2 (sidebar)", () => {
    const Component = TEMPLATES.sidebar.component;
    const { container } = render(<Component data={{ ...FULL_RESUME, stepOrder: [5, 2, 1, 3, 4] }} />);

    const sidebarIds = Array.from(container.querySelectorAll("aside [data-section-id]")).map((el) =>
      Number(el.getAttribute("data-section-id"))
    );
    const mainIds = Array.from(container.querySelectorAll("aside + div [data-section-id]")).map((el) =>
      Number(el.getAttribute("data-section-id"))
    );

    expect(sidebarIds).toEqual([3, 4]);
    expect(mainIds).toEqual([5, 2, 1]);
  });

  it("orders main sections by stepOrder while preserving sidebar skills in Template8 (helsinki)", () => {
    const Component = TEMPLATES.helsinki.component;
    const { container } = render(<Component data={{ ...FULL_RESUME, stepOrder: [5, 1, 3, 2, 4] }} />);

    const mainIds = Array.from(container.querySelectorAll("aside + div [data-section-id]")).map((el) =>
      Number(el.getAttribute("data-section-id"))
    );
    expect(mainIds).toEqual([5, 1, 3, 2]);
    expect(container.querySelector("aside").textContent).toContain("TypeScript");
  });
});

describe("CustomizePanel options wired into templates", () => {
  it("applies compactSpacing and pageMargin across all 9 templates", () => {
    for (const [templateId, meta] of Object.entries(TEMPLATES)) {
      const Component = meta.component;
      const { container } = render(
        <Component
          data={{
            ...FULL_RESUME,
            compactSpacing: true,
            pageMargin: PAGE_MARGIN_MAP.Narrow,
          }}
        />
      );
      const main = container.querySelector("main");
      expect(main.getAttribute("data-compact"), `compactSpacing on ${templateId}`).toBe("true");
      expect(container.innerHTML, `pageMargin on ${templateId}`).toMatch(/32px|40px/);
      cleanup();
    }
  });

  it("applies twoColumnSkills on supporting templates without breaking sidebar templates", () => {
    for (const templateId of ["modern", "minimal", "traditional", "impact", "timeline"]) {
      const Component = TEMPLATES[templateId].component;
      const { container: offContainer } = render(<Component data={{ ...FULL_RESUME, twoColumnSkills: false }} />);
      const offCols = offContainer.querySelector("[data-skills-columns]")?.getAttribute("data-skills-columns");
      expect(offCols).not.toBe("2");
      cleanup();

      const { container: onContainer } = render(<Component data={{ ...FULL_RESUME, twoColumnSkills: true }} />);
      const onCols = onContainer.querySelector("[data-skills-columns]")?.getAttribute("data-skills-columns");
      expect(onCols, `twoColumnSkills on ${templateId}`).toBe("2");
      cleanup();
    }
  });

  it("applies showPhoto accurately for real uploaded photos, placeholders, legacy rows, and non-photo templates", () => {
    const samplePhoto = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    for (const [templateId, meta] of Object.entries(TEMPLATES)) {
      const Component = meta.component;

      // 1. showPhoto: true, no profilePhoto -> placeholder only on photo-supporting templates
      const { container: c1 } = render(<Component data={{ ...FULL_RESUME, profilePhoto: "", showPhoto: true }} />);
      if (meta.supportsPhoto) {
        expect(c1.querySelector('[data-testid="photo-placeholder"]'), `${templateId} placeholder`).not.toBeNull();
        expect(c1.querySelector('img[alt="Profile"]'), `${templateId} no img`).toBeNull();
      } else {
        expect(c1.querySelector('[data-testid="photo-placeholder"]'), `${templateId} no placeholder`).toBeNull();
        expect(c1.querySelector('img[alt="Profile"]'), `${templateId} no img`).toBeNull();
      }
      cleanup();

      // 2. showPhoto: true, real uploaded profilePhoto -> real <img> only on photo-supporting templates
      const { container: c2 } = render(<Component data={{ ...FULL_RESUME, profilePhoto: samplePhoto, showPhoto: true }} />);
      if (meta.supportsPhoto) {
        const img = c2.querySelector('img[alt="Profile"]');
        expect(img, `${templateId} img shown`).not.toBeNull();
        expect(img.getAttribute("src")).toBe(samplePhoto);
        expect(c2.querySelector('[data-testid="photo-placeholder"]'), `${templateId} no placeholder when img shown`).toBeNull();
      } else {
        expect(c2.querySelector('img[alt="Profile"]'), `${templateId} non-photo hides img`).toBeNull();
      }
      cleanup();

      // 3. showPhoto: false, real uploaded profilePhoto -> hides BOTH <img> and placeholder
      const { container: c3 } = render(<Component data={{ ...FULL_RESUME, profilePhoto: samplePhoto, showPhoto: false }} />);
      expect(c3.querySelector('img[alt="Profile"]'), `${templateId} hides uploaded img when showPhoto=false`).toBeNull();
      expect(c3.querySelector('[data-testid="photo-placeholder"]'), `${templateId} hides placeholder when showPhoto=false`).toBeNull();
      cleanup();

      // 4. Legacy resume with real profilePhoto and showPhoto omitted (undefined) -> backward-compatible display on photo templates
      const { container: c4 } = render(<Component data={{ ...FULL_RESUME, profilePhoto: samplePhoto }} />);
      if (meta.supportsPhoto) {
        expect(c4.querySelector('img[alt="Profile"]'), `${templateId} legacy photo preserved`).not.toBeNull();
      } else {
        expect(c4.querySelector('img[alt="Profile"]'), `${templateId} non-photo ignores legacy photo`).toBeNull();
      }
      cleanup();
    }
  });

  it("enables supportsColor for Templates 6–9 and applies custom accentColor in ResumePreview", () => {
    for (const templateId of ["impact", "timeline", "helsinki", "academic"]) {
      expect(TEMPLATES[templateId].supportsColor).toBe(true);
      const { container } = render(
        <ResumePreview
          selectedId={templateId}
          accentColor="#123456"
          data={FULL_RESUME}
        />
      );
      expect(container.innerHTML).toContain("rgb(18, 52, 86)");
      cleanup();
    }
  });
});

describe("CustomizePanel UI switching & persistence", () => {
  function Harness({ initialData = FULL_RESUME, initialTemplate = "modern" }) {
    const [resumeData, setResumeData] = useState(normalizeResumeData({ ...initialData, templateId: initialTemplate }));
    const [selectedId, setSelectedId] = useState(initialTemplate);
    const [accentColor, setAccentColor] = useState(null);

    return (
      <ResumeInfoContext.Provider value={{ resumeData, setResumeData }}>
        <CustomizePanel
          selectedId={selectedId}
          onSelectTemplate={setSelectedId}
          accentColor={accentColor}
          onAccentChange={setAccentColor}
        />
        <ResumePreview
          selectedId={selectedId}
          accentColor={accentColor}
          isExportTarget
        />
      </ResumeInfoContext.Provider>
    );
  }

  it("updates supportsColor when switching from Classic to Impact and preserves layout customizations", () => {
    const { container } = render(<Harness initialTemplate="modern" />);

    // Classic is fixed color
    expect(screen.getByText(/fixed color scheme/i)).toBeTruthy();

    // Switch to Impact (Template 6)
    fireEvent.click(screen.getByText("Impact"));
    expect(screen.queryByText(/fixed color scheme/i)).toBeNull();

    // Open Layout tab, enable Compact spacing & Narrow margin
    fireEvent.click(screen.getByText("Layout"));
    const compactRow = screen.getByText("Compact spacing").closest("div").parentElement;
    fireEvent.click(compactRow.querySelector("button"));
    fireEvent.click(screen.getByText("Narrow"));

    const preview = container.querySelector("#resume-preview");
    expect(preview.getAttribute("data-compact")).toBe("true");
    expect(preview.style.padding).toBe("32px 40px");

    // Switch to Timeline (Template 7) — customizations persist
    fireEvent.click(screen.getByText("Template & Colors"));
    fireEvent.click(screen.getByText("Timeline"));
    const previewAfterSwitch = container.querySelector("#resume-preview");
    expect(previewAfterSwitch.getAttribute("data-compact")).toBe("true");
    expect(previewAfterSwitch.style.padding).toBe("32px 40px");
  });

  it("toggling showPhoto in CustomizePanel hides and restores a real uploaded photo on photo-supporting templates", () => {
    const samplePhoto = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const { container } = render(
      <Harness
        initialTemplate="sidebar"
        initialData={{ ...FULL_RESUME, profilePhoto: samplePhoto, showPhoto: true }}
      />
    );

    // Initially visible
    expect(container.querySelector('#resume-preview img[alt="Profile"]')).not.toBeNull();

    // Toggle showPhoto OFF in Layout tab
    fireEvent.click(screen.getByText("Layout"));
    const photoRow = screen.getByText("Include photo placeholder").closest("div").parentElement;
    fireEvent.click(photoRow.querySelector("button"));
    expect(container.querySelector('#resume-preview img[alt="Profile"]')).toBeNull();
    expect(container.querySelector('#resume-preview [data-testid="photo-placeholder"]')).toBeNull();

    // Toggle showPhoto back ON -> real image returns
    fireEvent.click(photoRow.querySelector("button"));
    expect(container.querySelector('#resume-preview img[alt="Profile"]')?.getAttribute("src")).toBe(samplePhoto);
  });

  it("preserves customized section order and layout styles during exportPDF print lifecycle", async () => {
    vi.spyOn(window, "print").mockImplementation(() => {
      const inPrintContainer = document.querySelector("#resume-print-container #resume-preview");
      expect(inPrintContainer).not.toBeNull();
      expect(inPrintContainer.getAttribute("data-compact")).toBe("true");
      expect(inPrintContainer.style.padding).toBe("32px 40px");
      const ids = Array.from(inPrintContainer.querySelectorAll("[data-section-id]")).map((el) =>
        Number(el.getAttribute("data-section-id"))
      );
      expect(ids).toEqual([5, 3, 2, 4, 1]);
      window.dispatchEvent(new Event("afterprint"));
    });

    render(
      <ResumePreview
        selectedId="impact"
        accentColor="#1d4ed8"
        data={{
          ...FULL_RESUME,
          stepOrder: [5, 3, 2, 4, 1],
          compactSpacing: true,
          pageMargin: PAGE_MARGIN_MAP.Narrow,
        }}
        isExportTarget
      />
    );

    await exportPDF("Jordan Resume");

    // Preview is restored back into DOM after print finishes
    const restored = document.getElementById("resume-preview");
    expect(restored).not.toBeNull();
    expect(restored.parentNode.id).not.toBe("resume-print-container");
  });

  it("renders shared Radix Tabs with accessible roles, keyboard navigation, and working tab panels", async () => {
    const { container } = render(<Harness initialTemplate="impact" />);

    const tablist = screen.getByRole("tablist", { name: /customize resume sections/i });
    expect(tablist.getAttribute("data-slot")).toBe("tabs-list");

    const templatesTab = within(tablist).getByRole("tab", { name: /template & colors/i });
    const textTab = within(tablist).getByRole("tab", { name: /^text$/i });
    const layoutTab = within(tablist).getByRole("tab", { name: /^layout$/i });

    expect(templatesTab.getAttribute("data-slot")).toBe("tabs-trigger");
    expect(templatesTab.getAttribute("aria-selected")).toBe("true");
    expect(textTab.getAttribute("aria-selected")).toBe("false");
    expect(layoutTab.getAttribute("aria-selected")).toBe("false");

    const initialPanel = screen.getByRole("tabpanel");
    expect(initialPanel.getAttribute("id")).toBe(templatesTab.getAttribute("aria-controls"));

    // Keyboard ArrowRight moves focus and activates Text tab
    templatesTab.focus();
    fireEvent.keyDown(templatesTab, { key: "ArrowRight" });
    await waitFor(() => expect(textTab.getAttribute("aria-selected")).toBe("true"));
    expect(document.activeElement).toBe(textTab);
    expect(screen.getByRole("group", { name: /font family/i })).toBeTruthy();

    // Font customization works cleanly inside Text tab
    const georgiaBtn = screen.getByRole("button", { name: /georgia/i });
    expect(georgiaBtn.getAttribute("type")).toBe("button");
    expect(georgiaBtn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(georgiaBtn);
    expect(georgiaBtn.getAttribute("aria-pressed")).toBe("true");

    const size14Btn = screen.getByRole("button", { name: "14" });
    expect(size14Btn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(size14Btn);
    expect(size14Btn.getAttribute("aria-pressed")).toBe("true");
    const previewEl = container.querySelector("#resume-preview");
    expect(previewEl.style.fontFamily).toContain("Georgia");
    expect(previewEl.style.fontSize).toBe("14px");

    // Keyboard ArrowRight moves from Text to Layout tab
    textTab.focus();
    fireEvent.keyDown(textTab, { key: "ArrowRight" });
    await waitFor(() => expect(layoutTab.getAttribute("aria-selected")).toBe("true"));
    expect(document.activeElement).toBe(layoutTab);
    expect(screen.getByRole("group", { name: /page margins/i })).toBeTruthy();

    // Keyboard ArrowLeft moves back to Text tab
    fireEvent.keyDown(layoutTab, { key: "ArrowLeft" });
    await waitFor(() => expect(textTab.getAttribute("aria-selected")).toBe("true"));
    expect(document.activeElement).toBe(textTab);
  });

  it("renders template cards as semantic focusable buttons with aria-pressed, no nested interactive elements, and live preview updates", () => {
    const { container } = render(<Harness initialTemplate="modern" />);

    const classicBtn = screen.getByRole("button", { name: /classic template/i });
    const impactBtn = screen.getByRole("button", { name: /impact template/i });
    const executiveBtn = screen.getByRole("button", { name: /executive template/i });

    for (const btn of [classicBtn, impactBtn, executiveBtn]) {
      expect(btn.tagName).toBe("BUTTON");
      expect(btn.getAttribute("type")).toBe("button");
      expect(btn.querySelector("button, a, input, select, textarea")).toBeNull();
    }

    expect(classicBtn.getAttribute("aria-pressed")).toBe("true");
    expect(impactBtn.getAttribute("aria-pressed")).toBe("false");

    // Filter pills expose aria-pressed and filter template buttons accurately
    const twoColFilter = screen.getByRole("button", { name: "Two column" });
    expect(twoColFilter.getAttribute("type")).toBe("button");
    expect(twoColFilter.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(twoColFilter);
    expect(twoColFilter.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: /classic template/i })).toBeNull();
    expect(screen.getByRole("button", { name: /executive template/i })).toBeTruthy();

    // Reset filter to All and activate Impact template after focusing it
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    const impactAfterFilter = screen.getByRole("button", { name: /impact template/i });
    impactAfterFilter.focus();
    expect(document.activeElement).toBe(impactAfterFilter);
    fireEvent.click(impactAfterFilter);

    expect(impactAfterFilter.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /classic template/i }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText(/fixed color scheme/i)).toBeNull();
    expect(container.querySelector("#resume-preview")).not.toBeNull();
  });

  it("exposes accessible switch semantics, labels, descriptions, and state updates for all Layout toggles", () => {
    const { container } = render(<Harness initialTemplate="modern" />);

    fireEvent.click(screen.getByRole("tab", { name: /^layout$/i }));

    const hideSkillsSwitch = screen.getByRole("switch", { name: /hide skill level bars/i });
    const compactSwitch = screen.getByRole("switch", { name: /compact spacing/i });
    const photoSwitch = screen.getByRole("switch", { name: /include photo placeholder/i });
    const twoColSwitch = screen.getByRole("switch", { name: /two-column skills/i });

    // Associated via Label htmlFor/id and aria-describedby
    expect(screen.getByLabelText(/hide skill level bars/i)).toBe(hideSkillsSwitch);
    expect(screen.getByLabelText(/compact spacing/i)).toBe(compactSwitch);
    expect(screen.getByLabelText(/include photo placeholder/i)).toBe(photoSwitch);
    expect(screen.getByLabelText(/two-column skills/i)).toBe(twoColSwitch);

    for (const sw of [hideSkillsSwitch, compactSwitch, photoSwitch, twoColSwitch]) {
      expect(sw.getAttribute("type")).toBe("button");
      const labelledById = sw.getAttribute("aria-labelledby");
      const describedById = sw.getAttribute("aria-describedby");
      expect(labelledById).toBeTruthy();
      expect(document.getElementById(labelledById)).toBeTruthy();
      expect(describedById).toBeTruthy();
      expect(document.getElementById(describedById)).toBeTruthy();
    }

    // Unsupported photo option is disabled on Classic (modern) and reflects stored false state
    expect(photoSwitch.disabled).toBe(true);
    expect(photoSwitch.getAttribute("aria-checked")).toBe("false");
    expect(document.getElementById(photoSwitch.getAttribute("aria-describedby")).textContent).toContain(
      "Not supported by this template"
    );

    // Focus and activate Compact spacing and Two-column skills
    compactSwitch.focus();
    expect(document.activeElement).toBe(compactSwitch);
    expect(compactSwitch.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(compactSwitch);
    expect(compactSwitch.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector("#resume-preview").getAttribute("data-compact")).toBe("true");

    twoColSwitch.focus();
    fireEvent.click(twoColSwitch);
    expect(twoColSwitch.getAttribute("aria-checked")).toBe("true");
    expect(
      container.querySelector("#resume-preview [data-skills-columns]")?.getAttribute("data-skills-columns")
    ).toBe("2");

    // Clicking the visible label also toggles Hide skill level bars
    expect(hideSkillsSwitch.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByText("Hide skill level bars"));
    expect(hideSkillsSwitch.getAttribute("aria-checked")).toBe("true");

    // Page margins expose aria-pressed and update preview padding
    const wideBtn = screen.getByRole("button", { name: "Wide" });
    expect(wideBtn.getAttribute("type")).toBe("button");
    expect(wideBtn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(wideBtn);
    expect(wideBtn.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector("#resume-preview").innerHTML).toMatch(/64px|80px/);
  });

  it("preserves aria-checked='true' on disabled switches when stored setting is true and blocks activation", () => {
    render(
      <Harness
        initialTemplate="modern"
        initialData={{ ...FULL_RESUME, showPhoto: true, compactSpacing: true }}
      />
    );

    fireEvent.click(screen.getByRole("tab", { name: /^layout$/i }));

    // Enabled switch with on={true} exposes aria-checked="true"
    const compactSwitch = screen.getByRole("switch", { name: /compact spacing/i });
    expect(compactSwitch.disabled).toBe(false);
    expect(compactSwitch.getAttribute("aria-checked")).toBe("true");

    // Disabled switch with on={true} still exposes aria-checked="true" and preserves accessible name/description
    const photoSwitch = screen.getByRole("switch", { name: /include photo placeholder/i });
    expect(photoSwitch.disabled).toBe(true);
    expect(photoSwitch.getAttribute("aria-checked")).toBe("true");
    expect(document.getElementById(photoSwitch.getAttribute("aria-labelledby")).textContent).toBe(
      "Include photo placeholder"
    );
    expect(document.getElementById(photoSwitch.getAttribute("aria-describedby")).textContent).toContain(
      "Not supported by this template"
    );

    // Attempting to activate the disabled switch or its label does not toggle or mutate the stored setting
    fireEvent.click(photoSwitch);
    fireEvent.click(screen.getByText("Include photo placeholder"));
    expect(photoSwitch.getAttribute("aria-checked")).toBe("true");

    // Switching to a photo-supporting template (Executive/sidebar) shows the preserved true setting as enabled
    fireEvent.click(screen.getByRole("tab", { name: /template & colors/i }));
    fireEvent.click(screen.getByRole("button", { name: /executive template/i }));
    fireEvent.click(screen.getByRole("tab", { name: /^layout$/i }));

    const photoSwitchOnSidebar = screen.getByRole("switch", { name: /include photo placeholder/i });
    expect(photoSwitchOnSidebar.disabled).toBe(false);
    expect(photoSwitchOnSidebar.getAttribute("aria-checked")).toBe("true");
  });

  it("exposes descriptive accessible names, aria-pressed, and live preview updates for color swatches and custom color input", () => {
    const { container } = render(<Harness initialTemplate="impact" />);

    const swatchGroup = screen.getByRole("group", { name: /accent color presets/i });
    const defaultGoldSwatch = within(swatchGroup).getByRole("button", {
      name: /select gold accent color \(#d4a017\)/i,
    });
    const royalBlueSwatch = within(swatchGroup).getByRole("button", {
      name: /select royal blue accent color \(#1d4ed8\)/i,
    });

    expect(defaultGoldSwatch.getAttribute("type")).toBe("button");
    expect(defaultGoldSwatch.getAttribute("aria-pressed")).toBe("true");
    expect(defaultGoldSwatch.querySelector("svg")).not.toBeNull();
    expect(royalBlueSwatch.getAttribute("aria-pressed")).toBe("false");
    expect(royalBlueSwatch.querySelector("svg")).toBeNull();

    // Focus and select Royal Blue swatch -> updates aria-pressed, check indicator, and live preview
    royalBlueSwatch.focus();
    expect(document.activeElement).toBe(royalBlueSwatch);
    fireEvent.click(royalBlueSwatch);

    expect(royalBlueSwatch.getAttribute("aria-pressed")).toBe("true");
    expect(royalBlueSwatch.querySelector("svg")).not.toBeNull();
    expect(defaultGoldSwatch.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector("#resume-preview").innerHTML).toContain("rgb(29, 78, 216)");

    // Custom color input has descriptive accessible label and updates preview with exact hex value
    const customPicker = screen.getByLabelText(/choose custom accent color/i);
    expect(customPicker.getAttribute("type")).toBe("color");
    fireEvent.change(customPicker, { target: { value: "#123456" } });
    expect(container.querySelector("#resume-preview").innerHTML).toContain("rgb(18, 52, 86)");
    expect(royalBlueSwatch.getAttribute("aria-pressed")).toBe("false");
  });
});
