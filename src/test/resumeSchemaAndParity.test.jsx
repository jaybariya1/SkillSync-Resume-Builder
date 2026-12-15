import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { Packer } from "docx";
import {
  normalizeResumeData,
  formatFullLocation,
  getSectionTitle,
  normalizeSkillLevel,
  normalizeSkill,
} from "../lib/resumeSchema";
import { rowToResumeData, buildPayload } from "../lib/resumePayload";
import { TEMPLATES } from "../components/resume/templates";
import { buildTxtContent, buildDocxDocument } from "../hooks/useExport";

afterEach(() => {
  cleanup();
});

const LEGACY_SUPABASE_ROW = {
  id: "legacy-row-1",
  title: "Legacy Full Stack Resume",
  full_name: "Maya Lin",
  role: "Principal Engineer",
  email: "maya@example.com",
  template_id: "modern",
  accent_color: "#ea580c",
  step_order: null,
  section_titles: { 1: "Career Highlights" },
  hide_skill_level: false,
  profile_photo: null,
  content: {
    phone: "555-0142",
    city: "Austin",
    country: "USA",
    location: "",
    summary: "<p>Built reliable cloud platforms.</p>",
    experience: [
      {
        id: "e1",
        jobTitle: "Staff Engineer",
        organization: "CloudCorp",
        startDate: "2021-01",
        currentlyWorking: true,
        responsibilities: "<ul><li>Scaled API to 10M req/day</li></ul>",
      },
    ],
    education: [
      {
        id: "ed1",
        degree: "B.S. Computer Science",
        institution: "UT Austin",
        graduationDate: "2019",
      },
    ],
    skills: ["Go", { id: "s2", name: "PostgreSQL", level: 3 }],
    project: [
      {
        id: "p1",
        name: "SkillSync Engine",
        technologies: "React, Node.js",
        link: "https://github.com/maya/skillsync",
        description: "<ul><li>Automated resume matching</li></ul>",
      },
    ],
    certifications: [
      { id: "c1", name: "AWS Solutions Architect", issuer: "Amazon", date: "2024" },
    ],
    languages: [
      { id: "l1", language: "Japanese", level: "Fluent" },
    ],
    volunteer: [
      { id: "v1", role: "Code Mentor", organization: "Girls Who Code", startDate: "2022", endDate: "Present", description: "Mentored 20 students" },
    ],
    awards: [
      { id: "a1", name: "Best Engineer 2025", organization: "CloudCorp", date: "2025", description: "Recognized for reliability" },
    ],
  },
};

describe("resumeSchema & backward compatibility", () => {
  it("normalizes legacy Supabase rows without losing any field", () => {
    const normalized = rowToResumeData(LEGACY_SUPABASE_ROW);

    expect(normalized.id).toBe("legacy-row-1");
    expect(normalized.firstName).toBe("Maya");
    expect(normalized.lastName).toBe("Lin");
    expect(normalized.fullLocation).toBe("Austin, USA");
    expect(normalized.stepOrder).toEqual([1, 2, 3, 4, 5]);
    expect(normalized.experience[0]).toMatchObject({
      title: "Staff Engineer",
      company: "CloudCorp",
      current: true,
    });
    expect(normalized.education[0].school).toBe("UT Austin");
    expect(normalized.skills.map((s) => s.name)).toEqual(["Go", "PostgreSQL"]);
    expect(normalized.project[0]).toMatchObject({
      title: "SkillSync Engine",
      tech: "React, Node.js",
      url: "https://github.com/maya/skillsync",
    });
    expect(normalized.languages[0]).toMatchObject({
      name: "Japanese",
      proficiency: "Fluent",
    });
    expect(normalized.awards[0]).toMatchObject({
      title: "Best Engineer 2025",
      issuer: "CloudCorp",
    });
  });

  it("handles null, undefined, and missing arrays safely", () => {
    const empty = normalizeResumeData(null);
    expect(empty.firstName).toBe("");
    expect(empty.fullLocation).toBe("");
    expect(empty.experience).toEqual([]);
    expect(empty.education).toEqual([]);
    expect(empty.skills).toEqual([]);
    expect(empty.project).toEqual([]);
    expect(empty.certifications).toEqual([]);
    expect(empty.languages).toEqual([]);
    expect(empty.volunteer).toEqual([]);
    expect(empty.awards).toEqual([]);
  });
});

describe("Templates 1–9 schema parity", () => {
  const resumeData = rowToResumeData(LEGACY_SUPABASE_ROW);

  for (const [templateKey, meta] of Object.entries(TEMPLATES)) {
    it(`renders all core, project, location, and additional sections in template "${templateKey}"`, () => {
      const Component = meta.component;
      const { container } = render(<Component data={resumeData} />);
      const text = container.textContent || "";

      expect(text).toContain("Maya");
      expect(text).toContain("Lin");
      expect(text).toContain("Austin, USA");
      expect(text).toContain("Career Highlights");
      expect(text).toContain("Built reliable cloud platforms.");
      expect(text).toContain("Staff Engineer");
      expect(text).toContain("UT Austin");
      expect(text).toContain("PostgreSQL");
      expect(text).toContain("SkillSync Engine");
      expect(text).toContain("React, Node.js");
      expect(text).toContain("AWS Solutions Architect");
      expect(text).toContain("Japanese");
      expect(text).toContain("Fluent");
      expect(text).toContain("Code Mentor");
      expect(text).toContain("Girls Who Code");
      expect(text).toContain("Best Engineer 2025");
    });
  }
});

describe("Export consistency (TXT & DOCX) with canonical and legacy fields", () => {
  it("buildTxtContent includes canonical project title/tech/url, legacy languages, location, and all additional sections", () => {
    const resumeData = rowToResumeData(LEGACY_SUPABASE_ROW);
    const txt = buildTxtContent(resumeData);

    expect(txt).toContain("MAYA LIN");
    expect(txt).toContain("Austin, USA");
    expect(txt).toContain("CAREER HIGHLIGHTS");
    expect(txt).toContain("SkillSync Engine  ·  React, Node.js  ·  https://github.com/maya/skillsync");
    expect(txt).toContain("AWS Solutions Architect  ·  Amazon  ·  2024");
    expect(txt).toContain("Japanese (Fluent)");
    expect(txt).toContain("Code Mentor  ·  Girls Who Code  ·  2022 – Present");
    expect(txt).toContain("Best Engineer 2025  ·  CloudCorp  ·  2025");
  });

  it("buildDocxDocument generates a valid DOCX archive from canonical/legacy resume data", async () => {
    const resumeData = rowToResumeData(LEGACY_SUPABASE_ROW);
    const doc = await buildDocxDocument(resumeData);
    const buffer = await Packer.toBuffer(doc);

    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
    expect(buffer.byteLength).toBeGreaterThan(2000);
  });
});

describe("Task 1.1 audit regressions: legacy ResumeStartModal projects & sectionTitles", () => {
  const LEGACY_START_MODAL_ROW = {
    id: "legacy-start-modal-1",
    title: "Imported Resume",
    full_name: "Alex Rivera",
    role: "Software Engineer",
    email: "alex@example.com",
    section_titles: {
      1: "Executive Profile",
      2: "Work History",
      3: "Academic Background",
      4: "Core Competencies",
      5: "Selected Projects",
      // Step 6 in ResumeEditor is "Additional Sections" — must NOT overwrite Languages!
      6: "Extra Details",
    },
    content: {
      summary: "<p>Full-stack engineer.</p>",
      experience: [{ id: "e1", title: "Engineer", company: "Acme", startDate: "2022", current: true }],
      education: [{ id: "ed1", degree: "B.S. CS", school: "State U", graduationDate: "2021" }],
      skills: [{ id: "s1", name: "TypeScript", level: 3 }],
      // Legacy ResumeStartModal stored techStack inside `organization` and omitted `tech`
      project: [
        {
          id: "p-legacy",
          title: "Analytics Portal",
          url: "https://github.com/alex/analytics",
          organization: "React, PostgreSQL, Docker",
          description: "<p>Built real-time dashboards.</p>",
        },
      ],
      languages: [{ id: "l1", name: "Spanish", proficiency: "Native" }],
      certifications: [{ id: "c1", name: "GCP Associate", issuer: "Google", date: "2024" }],
      volunteer: [{ id: "v1", role: "Mentor", organization: "Code.org", startDate: "2023", endDate: "Present" }],
      awards: [{ id: "a1", title: "Hackathon Winner", issuer: "TechConf", date: "2024" }],
      // Unknown extra field on content must not be dropped during normalization
      legacyCustomNote: "Preserve untouched",
    },
  };

  it("preserves legacy ResumeStartModal project organization without silently reinterpreting into tech", () => {
    const normalized = rowToResumeData(LEGACY_START_MODAL_ROW);

    expect(normalized.project[0].title).toBe("Analytics Portal");
    expect(normalized.project[0].organization).toBe("React, PostgreSQL, Docker");
    expect(normalized.project[0].tech).toBe("");
    expect(normalized.legacyCustomNote).toBe("Preserve untouched");
  });

  it("renders legacy project organization across all 9 templates and respects sectionTitles without step-6 collision", () => {
    const normalized = rowToResumeData(LEGACY_START_MODAL_ROW);

    for (const [, meta] of Object.entries(TEMPLATES)) {
      const Component = meta.component;
      const { container } = render(<Component data={normalized} />);
      const text = container.textContent || "";

      // Legacy project organization is visible in every template
      expect(text).toContain("Analytics Portal");
      expect(text).toContain("React, PostgreSQL, Docker");

      // Core sectionTitles[1..5] (including Summary in Templates 5 & 7)
      expect(text).toContain("Executive Profile");
      expect(text).toContain("Work History");
      expect(text).toContain("Academic Background");
      expect(text).toContain("Core Competencies");
      expect(text).toContain("Selected Projects");

      // Step 6 ("Additional Sections") rename must NOT overwrite Languages heading
      expect(text).toContain("Languages");
      expect(text).not.toContain("Extra Details");
      cleanup();
    }
  });

  it("uses consistent sectionTitles mapping in TXT and DOCX exports and preserves legacy project organization", async () => {
    const normalized = rowToResumeData(LEGACY_START_MODAL_ROW);
    const txt = buildTxtContent(normalized);

    expect(txt).toContain("EXECUTIVE PROFILE");
    expect(txt).toContain("WORK HISTORY");
    expect(txt).toContain("ACADEMIC BACKGROUND");
    expect(txt).toContain("CORE COMPETENCIES");
    expect(txt).toContain("SELECTED PROJECTS");
    expect(txt).toContain("LANGUAGES");
    expect(txt).not.toContain("EXTRA DETAILS");
    expect(txt).toContain("Analytics Portal  ·  React, PostgreSQL, Docker  ·  https://github.com/alex/analytics");

    const doc = await buildDocxDocument(normalized);
    const buffer = await Packer.toBuffer(doc);
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
    expect(buffer.byteLength).toBeGreaterThan(2000);

    // Direct helper verification
    expect(getSectionTitle(normalized.sectionTitles, "summary", "Summary")).toBe("Executive Profile");
    expect(getSectionTitle(normalized.sectionTitles, "languages", "Languages")).toBe("Languages");
    expect(getSectionTitle({ languages: "Spoken Languages" }, "languages", "Languages")).toBe("Spoken Languages");
  });

  it("normalizes skill levels to integers 0-3 and renders all templates safely on invalid or missing levels", () => {
    expect(normalizeSkillLevel(0)).toBe(0);
    expect(normalizeSkillLevel(1)).toBe(1);
    expect(normalizeSkillLevel(2)).toBe(2);
    expect(normalizeSkillLevel(3)).toBe(3);
    expect(normalizeSkillLevel("0")).toBe(0);
    expect(normalizeSkillLevel("2")).toBe(2);
    expect(normalizeSkillLevel(" 3 ")).toBe(3);
    expect(normalizeSkillLevel(-2)).toBe(0);
    expect(normalizeSkillLevel("-5")).toBe(0);
    expect(normalizeSkillLevel(5)).toBe(3);
    expect(normalizeSkillLevel("10")).toBe(3);
    expect(normalizeSkillLevel(1.4)).toBe(1);
    expect(normalizeSkillLevel(1.6)).toBe(2);
    expect(Object.is(normalizeSkillLevel(-0.2), 0)).toBe(true);
    expect(normalizeSkillLevel("invalid")).toBe(2);
    expect(normalizeSkillLevel("")).toBe(2);
    expect(normalizeSkillLevel(null)).toBe(2);
    expect(normalizeSkillLevel(undefined)).toBe(2);

    expect(normalizeSkill("React", 0)).toEqual({ id: "skill-0", name: "React", level: 2 });
    expect(normalizeSkill({ id: "s1", name: "Node", level: 9, extra: true }, 1)).toEqual({
      id: "s1",
      name: "Node",
      level: 3,
      extra: true,
    });

    const dataWithEdgeSkills = normalizeResumeData({
      firstName: "Ada",
      lastName: "Lovelace",
      hideSkillLevel: false,
      skills: [
        "PlainStringSkill",
        { id: "a", name: "NegSkill", level: -4 },
        { id: "b", name: "HighSkill", level: 99 },
        { id: "c", name: "DecSkill", level: 1.6 },
        { id: "d", name: "InvalidSkill", level: "bad" },
        { id: "e", name: "MissingLevelSkill" },
      ],
    });

    expect(dataWithEdgeSkills.skills.map((s) => s.level)).toEqual([2, 0, 3, 2, 2, 2]);

    for (const template of Object.values(TEMPLATES)) {
      const Component = template.component;
      const { container } = render(<Component data={dataWithEdgeSkills} />);
      const text = container.textContent || "";
      expect(text).toContain("PlainStringSkill");
      expect(text).toContain("NegSkill");
      expect(text).toContain("HighSkill");
      expect(text).toContain("InvalidSkill");
      expect(text).toContain("MissingLevelSkill");
      expect(text).not.toContain("undefined");
      cleanup();
    }
  });

  it("omits derived fullLocation from buildPayload while keeping legacy fullLocation records readable in templates and exports", async () => {
    // 1. Raw payload with string-based skills, out-of-range levels, omitted level, and derived fullLocation
    const rawPayload = buildPayload({
      title: "Cloud Engineer",
      firstName: "Grace",
      lastName: "Hopper",
      city: "Seattle",
      country: "USA",
      pinCode: "98101",
      fullLocation: "Seattle, USA 98101",
      skills: [
        "Go",
        { id: "s1", name: "Kubernetes", level: "3" },
        { id: "s2", name: "Docker", level: 10 },
        { id: "s3", name: "Linux" },
      ],
    });
    expect(Object.prototype.hasOwnProperty.call(rawPayload.content, "fullLocation")).toBe(false);
    expect(rawPayload.content.city).toBe("Seattle");
    expect(rawPayload.content.country).toBe("USA");
    expect(rawPayload.content.pinCode).toBe("98101");
    expect(rawPayload.content.skills).toEqual([
      "Go",
      { id: "s1", name: "Kubernetes", level: 3 },
      { id: "s2", name: "Docker", level: 3 },
      { id: "s3", name: "Linux" },
    ]);

    // 2. Normalized client state computes fullLocation in-memory but buildPayload strips it
    const clientState = normalizeResumeData({
      title: "Cloud Engineer",
      firstName: "Grace",
      lastName: "Hopper",
      city: "Seattle",
      country: "USA",
      pinCode: "98101",
    });
    expect(clientState.fullLocation).toBe("Seattle, USA 98101");
    expect(Object.prototype.hasOwnProperty.call(buildPayload(clientState).content, "fullLocation")).toBe(false);

    // 3. Existing legacy database record that ONLY stored `fullLocation` remains readable
    //    and saving it via buildPayload transfers legacy-only fullLocation into canonical `location`
    const legacyOnlyRow = {
      id: "legacy-loc-1",
      title: "Legacy Location Resume",
      full_name: "Alan Turing",
      email: "alan@example.com",
      content: {
        fullLocation: "  Manchester, UK  ",
        summary: "Cryptography researcher",
      },
    };
    const loadedLegacy = rowToResumeData(legacyOnlyRow);
    expect(loadedLegacy.fullLocation).toBe("Manchester, UK");
    expect(formatFullLocation({ fullLocation: "Manchester, UK" })).toBe("Manchester, UK");

    const savedLegacyPayload = buildPayload(loadedLegacy);
    expect(Object.prototype.hasOwnProperty.call(savedLegacyPayload.content, "fullLocation")).toBe(false);
    expect(savedLegacyPayload.content.location).toBe("Manchester, UK");
    expect(savedLegacyPayload.content.summary).toBe("Cryptography researcher");

    // 4. Existing canonical location fields take precedence over legacy fullLocation
    const canonicalPrecedencePayload = buildPayload({
      title: "Canonical Precedence",
      city: "Austin",
      country: "USA",
      location: "",
      fullLocation: "Old Legacy Place",
      summary: "Untouched summary",
    });
    expect(Object.prototype.hasOwnProperty.call(canonicalPrecedencePayload.content, "fullLocation")).toBe(false);
    expect(canonicalPrecedencePayload.content.city).toBe("Austin");
    expect(canonicalPrecedencePayload.content.country).toBe("USA");
    expect(canonicalPrecedencePayload.content.location).toBe("");
    expect(canonicalPrecedencePayload.content.summary).toBe("Untouched summary");

    // Template & TXT/DOCX exports render location cleanly
    const FirstTemplate = Object.values(TEMPLATES)[0].component;
    const { container } = render(<FirstTemplate data={loadedLegacy} />);
    expect(container.textContent).toContain("Manchester, UK");
    cleanup();

    const txt = buildTxtContent(loadedLegacy);
    expect(txt).toContain("Manchester, UK");
    const doc = await buildDocxDocument(loadedLegacy);
    const buf = await Packer.toBuffer(doc);
    expect(buf.byteLength).toBeGreaterThan(1000);
  });
});
