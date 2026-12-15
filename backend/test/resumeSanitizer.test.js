import { describe, it, expect } from "vitest";
import {
  sanitizeResumeHtml,
  sanitizeResumeContent,
  normalizeSkillLevel,
} from "../src/services/resumeSanitizer.js";
import { normalizeHtmlBullets } from "../src/services/aiNormalizers.js";

describe("sanitizeResumeHtml", () => {
  it("preserves legitimate rich-text resume formatting", () => {
    const html = [
      "<h3>Summary</h3>",
      "<p>Built <strong>scalable</strong> and <b>fast</b> services using <em>Node.js</em>, <i>React</i>, and <u>PostgreSQL</u>.<br />Line two.</p>",
      "<ul><li>Reduced latency by 40%</li><li>Led team of 5</li></ul>",
      "<ol><li>Designed API</li><li>Shipped v2</li></ol>",
      '<p>Portfolio: <a href="https://example.com/work" title="My Work">View Work</a> and <a href="mailto:dev@example.com">Email</a></p>',
    ].join("");

    const out = sanitizeResumeHtml(html);

    expect(out).toContain("<h3>Summary</h3>");
    expect(out).toContain("<strong>scalable</strong>");
    expect(out).toContain("<b>fast</b>");
    expect(out).toContain("<em>Node.js</em>");
    expect(out).toContain("<i>React</i>");
    expect(out).toContain("<u>PostgreSQL</u>");
    expect(out).toContain("<br />");
    expect(out).toContain("<ul><li>Reduced latency by 40%</li><li>Led team of 5</li></ul>");
    expect(out).toContain("<ol><li>Designed API</li><li>Shipped v2</li></ol>");
    expect(out).toContain('href="https://example.com/work"');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('title="My Work"');
    expect(out).toContain('href="mailto:dev@example.com"');
  });

  it("removes script tags and neutralizes nested obfuscated script tags", () => {
    const dirty =
      '<p>Hello</p><script>alert("xss")</script><scr<script>ipt>alert(2)</scr</script>ipt><p>World</p>';
    const out = sanitizeResumeHtml(dirty);

    expect(out).toContain("<p>Hello</p>");
    expect(out).toContain("<p>World</p>");
    expect(out).not.toContain('alert("xss")');
    expect(out.toLowerCase()).not.toContain("<script");
    expect(out.toLowerCase()).not.toContain("</script");
  });

  it("removes event-handler attributes across tags", () => {
    const dirty =
      '<p onclick="alert(1)" onmouseover="steal()">Text</p><img src="x" onerror="alert(2)" /><a href="https://example.com" onload="bad()">Link</a>';
    const out = sanitizeResumeHtml(dirty);

    expect(out).toContain("<p>Text</p>");
    expect(out).toContain('href="https://example.com"');
    expect(out.toLowerCase()).not.toContain("onclick");
    expect(out.toLowerCase()).not.toContain("onmouseover");
    expect(out.toLowerCase()).not.toContain("onerror");
    expect(out.toLowerCase()).not.toContain("onload");
    expect(out.toLowerCase()).not.toContain("<img");
  });

  it("strips javascript:, data:, vbscript:, and protocol-relative link URLs", () => {
    const dirty = [
      '<a href="javascript:alert(1)">JS</a>',
      '<a href="JaVaScRiPt:alert(2)">MixedJS</a>',
      '<a href="data:text/html,<script>alert(3)</script>">Data</a>',
      '<a href="vbscript:msgbox(1)">VB</a>',
      '<a href="//evil.example.com/phish">ProtoRel</a>',
    ].join(" ");

    const out = sanitizeResumeHtml(dirty);

    expect(out).toContain("<a>JS</a>");
    expect(out).toContain("<a>MixedJS</a>");
    expect(out).toContain("<a>Data</a>");
    expect(out).toContain("<a>VB</a>");
    expect(out).toContain("<a>ProtoRel</a>");
    expect(out.toLowerCase()).not.toContain("javascript:");
    expect(out.toLowerCase()).not.toContain("data:");
    expect(out.toLowerCase()).not.toContain("vbscript:");
    expect(out).not.toContain("evil.example.com");
  });

  it("removes dangerous embedded elements and unsafe CSS/attributes", () => {
    const dirty = [
      '<style>body { background: url(javascript:alert(1)); }</style>',
      '<iframe src="https://evil.com"></iframe>',
      '<object data="evil.swf"></object>',
      '<embed src="evil.swf" />',
      '<svg onload="alert(1)"><circle /></svg>',
      '<math><mtext>x</mtext></math>',
      '<p style="position:fixed;background:url(javascript:alert(1))" class="x" id="y" data-x="1">Safe text</p>',
    ].join("");

    const out = sanitizeResumeHtml(dirty);

    expect(out).toBe("<p>Safe text</p>");
  });

  it("overwrites unsafe rel values on external links with noopener noreferrer", () => {
    const out = sanitizeResumeHtml('<a href="https://example.com" target="_blank" rel="opener">Docs</a>');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).not.toContain('rel="opener"');
  });

  it("preserves plain text, empty strings, null, and undefined without coercion", () => {
    expect(sanitizeResumeHtml("Built distributed systems in Go and Node.js.")).toBe(
      "Built distributed systems in Go and Node.js."
    );
    expect(sanitizeResumeHtml("")).toBe("");
    expect(sanitizeResumeHtml(null)).toBeNull();
    expect(sanitizeResumeHtml(undefined)).toBeUndefined();
  });

  it("remains compatible with AI-generated bullet HTML from normalizeHtmlBullets", () => {
    const aiHtml = normalizeHtmlBullets(
      "- **Led** migration to Express 5\n- Reduced cold-start latency by 35%"
    );
    expect(sanitizeResumeHtml(aiHtml)).toBe(aiHtml);
  });
});

describe("sanitizeResumeContent", () => {
  it("sanitizes all 8 HTML-bearing fields while preserving safe markup, plain text, empty strings, and passthrough fields", () => {
    const input = {
      fullName: "Ada <Lovelace>",
      summary: '<p>Experienced <strong>engineer</strong></p><script>alert(1)</script>',
      experience: [
        {
          title: "Senior Engineer",
          company: "Acme Corp",
          description: '<ul onclick="bad()"><li>Built <em>APIs</em></li></ul><iframe src="x"></iframe>',
          responsibilities: '<p>Legacy <a href="javascript:alert(1)">link</a> <b>task</b></p>',
          legacyCustomField: "keep-me",
        },
        {
          title: "Junior Engineer",
          description: "",
          responsibilities: null,
        },
      ],
      education: [
        {
          degree: "B.S. CS",
          school: "MIT",
          description: '<p>Dean list<img src=x onerror=alert(1)></p>',
          honorsExtra: "cum laude",
        },
      ],
      project: [
        {
          name: "SkillSync",
          description: '<ul><li><a href="https://skillsync.example.com">Live</a></li></ul><script>x()</script>',
          extraMeta: 42,
        },
      ],
      projects: [
        {
          title: "LegacyProj",
          description: '<p style="color:red" onclick="x()">Legacy <i>project</i></p>',
        },
      ],
      volunteer: [
        {
          role: "Mentor",
          description: '<p>Mentored students</p><svg onload="alert(1)"></svg>',
        },
      ],
      awards: [
        {
          title: "Hackathon Winner",
          description: 'Plain text award description<script>evil()</script>',
        },
      ],
      skills: [{ name: "React", level: 3 }],
      unknownTopLevel: { preserved: true },
    };

    const snapshot = structuredClone(input);
    const sanitized = sanitizeResumeContent(input);

    // Input must not be mutated
    expect(input).toEqual(snapshot);

    // Non-HTML fields and passthrough fields untouched
    expect(sanitized.fullName).toBe("Ada <Lovelace>");
    expect(sanitized.skills).toEqual([{ name: "React", level: 3 }]);
    expect(sanitized.unknownTopLevel).toEqual({ preserved: true });
    expect(sanitized.experience[0].company).toBe("Acme Corp");
    expect(sanitized.experience[0].legacyCustomField).toBe("keep-me");
    expect(sanitized.education[0].honorsExtra).toBe("cum laude");
    expect(sanitized.project[0].extraMeta).toBe(42);

    // All 8 HTML-bearing fields sanitized
    expect(sanitized.summary).toBe("<p>Experienced <strong>engineer</strong></p>");
    expect(sanitized.experience[0].description).toBe("<ul><li>Built <em>APIs</em></li></ul>");
    expect(sanitized.experience[0].responsibilities).toBe("<p>Legacy <a>link</a> <b>task</b></p>");
    expect(sanitized.experience[1].description).toBe("");
    expect(sanitized.experience[1].responsibilities).toBeNull();
    expect(sanitized.education[0].description).toBe("<p>Dean list</p>");
    expect(sanitized.project[0].description).toBe(
      '<ul><li><a href="https://skillsync.example.com" target="_blank" rel="noopener noreferrer">Live</a></li></ul>'
    );
    expect(sanitized.projects[0].description).toBe("<p>Legacy <i>project</i></p>");
    expect(sanitized.volunteer[0].description).toBe("<p>Mentored students</p>");
    expect(sanitized.awards[0].description).toBe("Plain text award description");
  });

  it("handles null, undefined, and empty objects safely", () => {
    expect(sanitizeResumeContent(null)).toBeNull();
    expect(sanitizeResumeContent(undefined)).toBeUndefined();
    expect(sanitizeResumeContent({})).toEqual({});
  });

  it("normalizes skill levels (0-3, numeric strings, negatives, >3, decimals, invalid strings) and strips derived fullLocation without mutating input", () => {
    expect(normalizeSkillLevel(0)).toBe(0);
    expect(normalizeSkillLevel(1)).toBe(1);
    expect(normalizeSkillLevel(2)).toBe(2);
    expect(normalizeSkillLevel(3)).toBe(3);
    expect(normalizeSkillLevel("0")).toBe(0);
    expect(normalizeSkillLevel("3")).toBe(3);
    expect(normalizeSkillLevel(" 1 ")).toBe(1);
    expect(normalizeSkillLevel(-5)).toBe(0);
    expect(normalizeSkillLevel("-2")).toBe(0);
    expect(normalizeSkillLevel(5)).toBe(3);
    expect(normalizeSkillLevel("99")).toBe(3);
    expect(normalizeSkillLevel(1.2)).toBe(1);
    expect(normalizeSkillLevel(1.6)).toBe(2);
    expect(normalizeSkillLevel(2.5)).toBe(3);
    expect(Object.is(normalizeSkillLevel(-0.2), 0)).toBe(true);
    expect(normalizeSkillLevel("2.7")).toBe(3);
    expect(normalizeSkillLevel("invalid")).toBe(2);
    expect(normalizeSkillLevel("")).toBe(2);
    expect(normalizeSkillLevel("   ")).toBe(2);
    expect(normalizeSkillLevel(NaN)).toBe(2);
    expect(normalizeSkillLevel(Infinity)).toBe(2);

    const input = {
      city: "Austin",
      country: "USA",
      fullLocation: "Austin, USA",
      skills: [
        "TypeScript",
        { id: "s0", name: "HTML", level: 0 },
        { id: "s1", name: "CSS", level: "1" },
        { id: "s2", name: "Neg", level: -4 },
        { id: "s3", name: "High", level: 7, category: "backend" },
        { id: "s4", name: "Dec", level: 1.6 },
        { id: "s5", name: "Bad", level: "not-a-number" },
        { id: "s6", name: "Omitted" },
        { id: "s7", name: "NullLevel", level: null },
      ],
    };
    const snapshot = structuredClone(input);

    const out = sanitizeResumeContent(input);

    expect(input).toEqual(snapshot);
    expect(Object.prototype.hasOwnProperty.call(out, "fullLocation")).toBe(false);
    expect(out.city).toBe("Austin");
    expect(out.country).toBe("USA");
    expect(out.skills).toEqual([
      "TypeScript",
      { id: "s0", name: "HTML", level: 0 },
      { id: "s1", name: "CSS", level: 1 },
      { id: "s2", name: "Neg", level: 0 },
      { id: "s3", name: "High", level: 3, category: "backend" },
      { id: "s4", name: "Dec", level: 2 },
      { id: "s5", name: "Bad", level: 2 },
      { id: "s6", name: "Omitted" },
      { id: "s7", name: "NullLevel", level: null },
    ]);
  });

  it("transfers legacy-only fullLocation into canonical location while letting existing canonical fields take precedence", () => {
    const legacyOnly = {
      fullLocation: "  Manchester, UK  ",
      location: "",
      city: "   ",
      country: "",
      pinCode: "",
      summary: "Legacy summary",
    };
    const snapshot = structuredClone(legacyOnly);
    const cleanedLegacy = sanitizeResumeContent(legacyOnly);

    expect(legacyOnly).toEqual(snapshot);
    expect(Object.prototype.hasOwnProperty.call(cleanedLegacy, "fullLocation")).toBe(false);
    expect(cleanedLegacy.location).toBe("Manchester, UK");
    expect(cleanedLegacy.summary).toBe("Legacy summary");

    const withCanonical = {
      fullLocation: "Old Fallback City",
      location: "",
      city: "Toronto",
      country: "Canada",
      summary: "Canonical summary",
    };
    const cleanedCanonical = sanitizeResumeContent(withCanonical);

    expect(Object.prototype.hasOwnProperty.call(cleanedCanonical, "fullLocation")).toBe(false);
    expect(cleanedCanonical.location).toBe("");
    expect(cleanedCanonical.city).toBe("Toronto");
    expect(cleanedCanonical.country).toBe("Canada");
    expect(cleanedCanonical.summary).toBe("Canonical summary");
  });
});
