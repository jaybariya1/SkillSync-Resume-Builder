/**
 * useExport – PDF, DOCX, and plain-text export for the resume builder.
 *
 * PDF  → print-dialog approach (same quality as the existing download)
 *         but wrapped in a promise so the dropdown can show a spinner.
 * DOCX → built from scratch with the docx npm package (pure JS, no server).
 * TXT  → strips HTML tags and formats sections as readable plain text.
 */

import { useContext, useCallback, useEffect, useRef, useState } from "react";
import { ResumeInfoContext } from "../context/ResumeInfoContext";
import { normalizeResumeData, getSectionTitle } from "../lib/resumeSchema";
import { useToast } from "../components/ui/toast.jsx";

// ─── tiny HTML → plain-text helper ───────────────────────────────────────────
export function htmlToText(html = "") {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ─── PDF ─────────────────────────────────────────────────────────────────────
export function waitForPreviewImages(rootElement, timeoutMs = 3000) {
  if (!rootElement || typeof rootElement.querySelectorAll !== "function") {
    return Promise.resolve();
  }

  const pendingImages = Array.from(rootElement.querySelectorAll("img")).filter(
    (img) => Boolean(img.getAttribute("src")) && !img.complete
  );

  if (pendingImages.length === 0) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    let remaining = pendingImages.length;
    let settled = false;
    let timer = null;
    const cleanups = [];

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      for (const off of cleanups) off();
      resolve();
    };

    const onOneDone = () => {
      remaining -= 1;
      if (remaining <= 0) finish();
    };

    for (const img of pendingImages) {
      img.addEventListener("load", onOneDone, { once: true });
      img.addEventListener("error", onOneDone, { once: true });
      cleanups.push(() => {
        img.removeEventListener("load", onOneDone);
        img.removeEventListener("error", onOneDone);
      });
    }

    timer = setTimeout(finish, timeoutMs);
  });
}

export function exportPDF(_resumeTitle, { fallbackTimeoutMs = 60000, imageLoadTimeoutMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const element = document.getElementById("resume-preview");
    if (!element) {
      reject(new Error("Resume preview is not ready for PDF export."));
      return;
    }

    const styleId = "resume-print-style";
    let style = document.getElementById(styleId);
    if (!style) {
      style = document.createElement("style");
      style.id = styleId;
      document.head.appendChild(style);
    }
    style.textContent = `
      @media print {
        @page { size: 794px 1123px; margin: 0 !important; }
        body > * { display: none !important; }
        #resume-print-container { display: block !important; position: fixed !important; inset: 0 !important; z-index: 99999 !important; background: white !important; }
        #resume-print-container #resume-preview { width: 794px !important; min-height: 1123px !important; margin: 0 !important; box-shadow: none !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        #resume-print-container .mx-auto { margin-left: 0 !important; margin-right: 0 !important; }
      }`;

    let container = document.getElementById("resume-print-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "resume-print-container";
      container.style.display = "none";
      document.body.appendChild(container);
    }

    const parent = element.parentNode;
    const nextSibling = element.nextSibling;
    container.appendChild(element);

    let cleanedUp = false;
    let fallbackTimer = null;

    const onAfterPrint = () => cleanup();

    const cleanup = (err) => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      window.removeEventListener("afterprint", onAfterPrint);
      if (parent && element.parentNode === container) {
        nextSibling && nextSibling.parentNode === parent
          ? parent.insertBefore(element, nextSibling)
          : parent.appendChild(element);
      }
      style.textContent = "";
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    };

    const startPrint = () => {
      if (cleanedUp) return;
      window.addEventListener("afterprint", onAfterPrint, { once: true });
      fallbackTimer = setTimeout(() => cleanup(), fallbackTimeoutMs);
      try {
        window.print();
      } catch (err) {
        cleanup(err instanceof Error ? err : new Error("Failed to open print dialog."));
      }
    };

    const hasPendingImages = Array.from(element.querySelectorAll("img")).some(
      (img) => Boolean(img.getAttribute("src")) && !img.complete
    );

    if (hasPendingImages) {
      waitForPreviewImages(element, imageLoadTimeoutMs).then(startPrint);
    } else {
      startPrint();
    }
  });
}

// ─── TXT ─────────────────────────────────────────────────────────────────────
export function buildTxtContent(rawData) {
  const {
    firstName, lastName, role, email, phone,
    fullLocation,
    linkedin, github, portfolio, website,
    summary,
    experience, education, skills,
    project, certifications, languages,
    volunteer, awards,
    sectionTitles,
  } = normalizeResumeData(rawData);

  const fullName = [firstName, lastName].filter(Boolean).join(" ");
  const lines = [];

  const sec = (key, fallback) => getSectionTitle(sectionTitles, key, fallback);

  // Header
  lines.push(fullName.toUpperCase());
  if (role) lines.push(role);
  const contact = [email, phone, fullLocation, linkedin, github, portfolio, website].filter(Boolean);
  if (contact.length) lines.push(contact.join("  |  "));
  lines.push("");

  // Summary
  if (summary) {
    lines.push("─".repeat(60));
    lines.push(sec("summary", "PROFESSIONAL SUMMARY").toUpperCase());
    lines.push("─".repeat(60));
    lines.push(htmlToText(summary));
    lines.push("");
  }

  // Experience
  const activeExp = experience.filter((e) => e.title || e.company);
  if (activeExp.length) {
    lines.push("─".repeat(60));
    lines.push(sec("experience", "EXPERIENCE").toUpperCase());
    lines.push("─".repeat(60));
    activeExp.forEach((exp) => {
      const period = [exp.startDate, exp.current ? "Present" : exp.endDate].filter(Boolean).join(" – ");
      lines.push(`${exp.title || ""}${exp.company ? "  ·  " + exp.company : ""}${period ? "  ·  " + period : ""}`);
      if (exp.location) lines.push(exp.location);
      if (exp.description) lines.push(htmlToText(exp.description));
      lines.push("");
    });
  }

  // Education
  const activeEdu = education.filter((e) => e.degree || e.school);
  if (activeEdu.length) {
    lines.push("─".repeat(60));
    lines.push(sec("education", "EDUCATION").toUpperCase());
    lines.push("─".repeat(60));
    activeEdu.forEach((edu) => {
      lines.push(`${edu.degree || ""}${edu.school ? "  ·  " + edu.school : ""}${edu.graduationDate ? "  ·  " + edu.graduationDate : ""}`);
      if (edu.gpa) lines.push(`GPA: ${edu.gpa}`);
      if (edu.description) lines.push(htmlToText(edu.description));
      lines.push("");
    });
  }

  // Skills
  const activeSkills = skills.filter((s) => s.name);
  if (activeSkills.length) {
    lines.push("─".repeat(60));
    lines.push(sec("skills", "SKILLS").toUpperCase());
    lines.push("─".repeat(60));
    lines.push(activeSkills.map((s) => s.name).join(", "));
    lines.push("");
  }

  // Projects
  const activeProjects = project.filter((p) => p.title);
  if (activeProjects.length) {
    lines.push("─".repeat(60));
    lines.push(sec("project", "PROJECTS").toUpperCase());
    lines.push("─".repeat(60));
    activeProjects.forEach((p) => {
      const period = [p.startDate, p.current ? "Present" : p.endDate].filter(Boolean).join(" – ");
      lines.push(
        [p.title, p.tech, p.organization, period, p.url].filter(Boolean).join("  ·  ")
      );
      if (p.description) lines.push(htmlToText(p.description));
      lines.push("");
    });
  }

  // Certifications
  const activeCerts = certifications.filter((c) => c.name);
  if (activeCerts.length) {
    lines.push("─".repeat(60));
    lines.push(sec("certifications", "CERTIFICATIONS").toUpperCase());
    lines.push("─".repeat(60));
    activeCerts.forEach((c) => {
      lines.push([c.name, c.issuer, c.date, c.url].filter(Boolean).join("  ·  "));
    });
    lines.push("");
  }

  // Languages
  const activeLangs = languages.filter((l) => l.name);
  if (activeLangs.length) {
    lines.push("─".repeat(60));
    lines.push(sec("languages", "LANGUAGES").toUpperCase());
    lines.push("─".repeat(60));
    lines.push(activeLangs.map((l) => `${l.name}${l.proficiency ? " (" + l.proficiency + ")" : ""}`).join(", "));
    lines.push("");
  }

  // Volunteer
  const activeVolunteer = volunteer.filter((v) => v.role || v.organization);
  if (activeVolunteer.length) {
    lines.push("─".repeat(60));
    lines.push(sec("volunteer", "VOLUNTEER").toUpperCase());
    lines.push("─".repeat(60));
    activeVolunteer.forEach((v) => {
      const period = [v.startDate, v.endDate].filter(Boolean).join(" – ");
      lines.push([v.role, v.organization, period].filter(Boolean).join("  ·  "));
      if (v.description) lines.push(htmlToText(v.description));
      lines.push("");
    });
  }

  // Awards
  const activeAwards = awards.filter((a) => a.title);
  if (activeAwards.length) {
    lines.push("─".repeat(60));
    lines.push(sec("awards", "AWARDS & ACHIEVEMENTS").toUpperCase());
    lines.push("─".repeat(60));
    activeAwards.forEach((a) => {
      lines.push([a.title, a.issuer, a.date].filter(Boolean).join("  ·  "));
      if (a.description) lines.push(htmlToText(a.description));
      lines.push("");
    });
  }

  return lines.join("\n");
}

function exportTXT(data, title) {
  const blob = new Blob([buildTxtContent(data)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title || "resume"}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── DOCX ─────────────────────────────────────────────────────────────────────
// Built with the `docx` library (https://docx.js.org).
// We dynamically import it so it doesn't bloat the initial bundle.
export async function buildDocxDocument(rawData) {
  const {
    Document, Paragraph, TextRun, HeadingLevel,
    AlignmentType, BorderStyle,
  } = await import("docx");

  const {
    firstName, lastName, role, email, phone,
    fullLocation,
    linkedin, github, portfolio, website,
    summary,
    experience, education, skills,
    project, certifications, languages,
    volunteer, awards,
    sectionTitles,
  } = normalizeResumeData(rawData);

  const fullName = [firstName, lastName].filter(Boolean).join(" ");
  const sec = (key, fallback) => getSectionTitle(sectionTitles, key, fallback).toUpperCase();

  const children = [];

  // ── helpers ────────────────────────────────────────────────────────────────
  const sectionHeading = (text) => new Paragraph({
    text,
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "1e293b", space: 4 } },
    run: { bold: true, size: 22, color: "1e293b" },
  });

  const bodyText = (text, opts = {}) => new Paragraph({
    spacing: { after: 40 },
    children: [new TextRun({ text: text || "", size: 20, color: "374151", ...opts })],
  });

  const boldLabel = (label, value, opts = {}) => {
    if (!value) return null;
    return new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({ text: label, bold: true, size: 20 }),
        new TextRun({ text: value, size: 20, color: "374151", ...opts }),
      ],
    });
  };

  // Parse bullet HTML into Paragraph[]
  const htmlToBullets = (html = "") => {
    if (!html) return [];
    const items = [];
    // Extract <li> items
    const liRegex = /<li[^>]*>(.*?)<\/li>/gis;
    let match;
    let hasBullets = false;
    while ((match = liRegex.exec(html)) !== null) {
      hasBullets = true;
      const text = match[1].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
      if (text) items.push(new Paragraph({
        bullet: { level: 0 },
        spacing: { after: 40 },
        children: [new TextRun({ text, size: 20, color: "374151" })],
      }));
    }
    if (!hasBullets) {
      const plain = htmlToText(html);
      if (plain) items.push(new Paragraph({
        spacing: { after: 40 },
        children: [new TextRun({ text: plain, size: 20, color: "374151" })],
      }));
    }
    return items;
  };

  // ── Name / header ──────────────────────────────────────────────────────────
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 60 },
    children: [new TextRun({ text: fullName || "Your Name", bold: true, size: 36, color: "111827" })],
  }));

  if (role) children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 60 },
    children: [new TextRun({ text: role, size: 22, color: "6b7280", italics: true })],
  }));

  const contactParts = [email, phone, fullLocation, linkedin, github, portfolio, website].filter(Boolean);
  if (contactParts.length) children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 120 },
    children: [new TextRun({ text: contactParts.join("   |   "), size: 18, color: "6b7280" })],
  }));

  // ── Summary ────────────────────────────────────────────────────────────────
  if (summary) {
    children.push(sectionHeading(sec("summary", "Professional Summary")));
    const plain = htmlToText(summary);
    children.push(new Paragraph({
      spacing: { after: 80 },
      children: [new TextRun({ text: plain, size: 20, color: "374151" })],
    }));
  }

  // ── Experience ─────────────────────────────────────────────────────────────
  if (experience?.length) {
    children.push(sectionHeading(sec("experience", "Experience")));
    experience.forEach((exp) => {
      const period = [exp.startDate, exp.current ? "Present" : exp.endDate].filter(Boolean).join(" – ");
      children.push(new Paragraph({
        spacing: { after: 40 },
        children: [
          new TextRun({ text: exp.title || "", bold: true, size: 22, color: "111827" }),
          exp.company ? new TextRun({ text: `  ·  ${exp.company}`, size: 20, color: "374151" }) : null,
          period ? new TextRun({ text: `  ·  ${period}`, size: 18, color: "6b7280", italics: true }) : null,
        ].filter(Boolean),
      }));
      if (exp.location) children.push(bodyText(exp.location, { color: "9ca3af", italics: true }));
      children.push(...htmlToBullets(exp.description));
      children.push(new Paragraph({ spacing: { after: 80 } }));
    });
  }

  // ── Education ─────────────────────────────────────────────────────────────
  if (education?.length) {
    children.push(sectionHeading(sec("education", "Education")));
    education.forEach((edu) => {
      children.push(new Paragraph({
        spacing: { after: 40 },
        children: [
          new TextRun({ text: edu.degree || "", bold: true, size: 22, color: "111827" }),
          edu.school ? new TextRun({ text: `  ·  ${edu.school}`, size: 20, color: "374151" }) : null,
          edu.graduationDate ? new TextRun({ text: `  ·  ${edu.graduationDate}`, size: 18, color: "6b7280", italics: true }) : null,
        ].filter(Boolean),
      }));
      if (edu.gpa) children.push(bodyText(`GPA: ${edu.gpa}`, { color: "6b7280" }));
      if (edu.description) children.push(...htmlToBullets(edu.description));
      children.push(new Paragraph({ spacing: { after: 80 } }));
    });
  }

  // ── Skills ────────────────────────────────────────────────────────────────
  if (skills?.length) {
    children.push(sectionHeading(sec("skills", "Skills")));
    children.push(new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: skills.map((s) => s.name).join("   •   "), size: 20, color: "374151" })],
    }));
  }

  // ── Projects ─────────────────────────────────────────────────────────────
  const activeProjects = project.filter((p) => p.title);
  if (activeProjects.length) {
    children.push(sectionHeading(sec("project", "Projects")));
    activeProjects.forEach((p) => {
      const period = [p.startDate, p.current ? "Present" : p.endDate].filter(Boolean).join(" – ");
      children.push(new Paragraph({
        spacing: { after: 40 },
        children: [
          new TextRun({ text: p.title || "", bold: true, size: 22, color: "111827" }),
          p.tech ? new TextRun({ text: `  ·  ${p.tech}`, size: 18, color: "6b7280", italics: true }) : null,
          p.organization ? new TextRun({ text: `  ·  ${p.organization}`, size: 18, color: "374151" }) : null,
          period ? new TextRun({ text: `  ·  ${period}`, size: 18, color: "6b7280", italics: true }) : null,
          p.url ? new TextRun({ text: `  ·  ${p.url}`, size: 18, color: "2563eb" }) : null,
        ].filter(Boolean),
      }));
      children.push(...htmlToBullets(p.description));
      children.push(new Paragraph({ spacing: { after: 80 } }));
    });
  }

  // ── Certifications ────────────────────────────────────────────────────────
  const activeCerts = certifications.filter((c) => c.name);
  if (activeCerts.length) {
    children.push(sectionHeading(sec("certifications", "Certifications")));
    activeCerts.forEach((c) => {
      children.push(new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({ text: c.name || "", bold: true, size: 20, color: "111827" }),
          c.issuer ? new TextRun({ text: `  ·  ${c.issuer}`, size: 18, color: "374151" }) : null,
          c.date ? new TextRun({ text: `  ·  ${c.date}`, size: 18, color: "6b7280" }) : null,
          c.url ? new TextRun({ text: `  ·  ${c.url}`, size: 18, color: "2563eb" }) : null,
        ].filter(Boolean),
      }));
    });
    children.push(new Paragraph({ spacing: { after: 80 } }));
  }

  // ── Languages ─────────────────────────────────────────────────────────────
  const activeLangs = languages.filter((l) => l.name);
  if (activeLangs.length) {
    children.push(sectionHeading(sec("languages", "Languages")));
    children.push(new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: activeLangs.map((l) => `${l.name}${l.proficiency ? " (" + l.proficiency + ")" : ""}`).join("   •   "), size: 20, color: "374151" })],
    }));
  }

  // ── Volunteer ────────────────────────────────────────────────────────────
  const activeVolunteer = volunteer.filter((v) => v.role || v.organization);
  if (activeVolunteer.length) {
    children.push(sectionHeading(sec("volunteer", "Volunteer")));
    activeVolunteer.forEach((v) => {
      const period = [v.startDate, v.endDate].filter(Boolean).join(" – ");
      children.push(new Paragraph({
        spacing: { after: 40 },
        children: [
          new TextRun({ text: v.role || "", bold: true, size: 22, color: "111827" }),
          v.organization ? new TextRun({ text: `  ·  ${v.organization}`, size: 20, color: "374151" }) : null,
          period ? new TextRun({ text: `  ·  ${period}`, size: 18, color: "6b7280", italics: true }) : null,
        ].filter(Boolean),
      }));
      children.push(...htmlToBullets(v.description));
      children.push(new Paragraph({ spacing: { after: 80 } }));
    });
  }

  // ── Awards ────────────────────────────────────────────────────────────────
  const activeAwards = awards.filter((a) => a.title);
  if (activeAwards.length) {
    children.push(sectionHeading(sec("awards", "Awards & Achievements")));
    activeAwards.forEach((a) => {
      children.push(new Paragraph({
        spacing: { after: 40 },
        children: [
          new TextRun({ text: a.title || "", bold: true, size: 22, color: "111827" }),
          a.issuer ? new TextRun({ text: `  ·  ${a.issuer}`, size: 18, color: "374151" }) : null,
          a.date ? new TextRun({ text: `  ·  ${a.date}`, size: 18, color: "6b7280" }) : null,
        ].filter(Boolean),
      }));
      children.push(...htmlToBullets(a.description));
      children.push(new Paragraph({ spacing: { after: 80 } }));
    });
  }

  // ── Build doc & download ──────────────────────────────────────────────────
  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: "Calibri", size: 20 },
          paragraph: { spacing: { line: 276 } },
        },
      },
      paragraphStyles: [
        {
          id: "Heading2",
          name: "Heading 2",
          basedOn: "Normal",
          next: "Normal",
          run: { bold: true, size: 22, color: "1e293b" },
        },
      ],
    },
    sections: [{ properties: { page: { margin: { top: 720, right: 720, bottom: 720, left: 720 } } }, children }],
  });

  return doc;
}

async function exportDOCX(data, title) {
  const { Packer } = await import("docx");
  const doc = await buildDocxDocument(data);
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title || "resume"}.docx`;
  a.click();
  URL.revokeObjectURL(url);
}

const EXPORT_FORMAT_LABELS = {
  pdf: "PDF",
  docx: "DOCX",
  txt: "TXT",
};

// ─── Hook ─────────────────────────────────────────────────────────────────────
export function useExport() {
  const { resumeData } = useContext(ResumeInfoContext);
  const { toast } = useToast();
  const [exporting, setExporting] = useState(null); // "pdf" | "docx" | "txt" | null
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const title = resumeData?.title || "resume";

  const handleExport = useCallback(async (format) => {
    setExporting(format);
    try {
      if (format === "pdf") {
        await exportPDF(title);
      } else if (format === "docx") {
        await exportDOCX(resumeData, title);
        if (mountedRef.current) {
          toast({
            variant: "success",
            title: "DOCX downloaded",
            description: "Your resume has been exported as a Word document.",
          });
        }
      } else if (format === "txt") {
        exportTXT(resumeData, title);
        if (mountedRef.current) {
          toast({
            variant: "success",
            title: "TXT downloaded",
            description: "Your resume has been exported as plain text.",
          });
        }
      }
    } catch (err) {
      console.error("Export error:", err);
      if (mountedRef.current) {
        const label = EXPORT_FORMAT_LABELS[format] || "Resume";
        toast({
          variant: "destructive",
          title: `${label} export failed`,
          description: "Unable to export your resume right now. Please try again.",
        });
      }
    } finally {
      if (mountedRef.current) {
        setExporting(null);
      }
    }
  }, [resumeData, title, toast]);

  return { handleExport, exporting };
}
