import React, { useContext } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, cleanup } from "@testing-library/react";

const mockUploadProfilePhoto = vi.hoisted(() => vi.fn());
const mockApiPost = vi.hoisted(() => vi.fn());

vi.mock("../services/resumeApi", () => ({
  uploadProfilePhoto: (...args) => mockUploadProfilePhoto(...args),
  refreshProfilePhotoUrl: vi.fn(),
  createResume: vi.fn(),
  updateResume: vi.fn(),
  getResumeById: vi.fn(),
}));

vi.mock("../services/apiClient", () => ({
  apiPost: (...args) => mockApiPost(...args),
}));

import { ResumeInfoContext, ResumeInfoProvider } from "../context/ResumeInfoContext";
import PersonalInfoStep from "../components/resume/steps/PersonalInfoStep";
import SummaryStep from "../components/resume/steps/SummaryStep";
import AdditionalStep from "../components/resume/steps/AdditionalStep";
import ExperienceStep from "../components/resume/steps/ExperienceStep";
import EducationStep from "../components/resume/steps/EducationStep";
import ProjectStep from "../components/resume/steps/ProjectStep";
import SkillsStep from "../components/resume/steps/SkillsStep";
import { ToastProvider } from "../components/ui/toast.jsx";

function ContextSeed({ initialPatch, onState }) {
  const ctx = useContext(ResumeInfoContext);
  const seededRef = React.useRef(false);

  React.useEffect(() => {
    if (!seededRef.current && initialPatch) {
      seededRef.current = true;
      ctx.setResumeData((prev) => ({ ...prev, ...initialPatch }));
    }
  }, [ctx, initialPatch]);

  React.useEffect(() => {
    onState?.(ctx.resumeData, ctx.inputFields);
  }, [ctx.resumeData, ctx.inputFields, onState]);

  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  if (typeof Element !== "undefined") {
    if (!Element.prototype.hasPointerCapture) {
      Element.prototype.hasPointerCapture = () => false;
    }
    if (!Element.prototype.setPointerCapture) {
      Element.prototype.setPointerCapture = () => {};
    }
    if (!Element.prototype.releasePointerCapture) {
      Element.prototype.releasePointerCapture = () => {};
    }
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {};
    }
  }
});

afterEach(() => {
  cleanup();
});

describe("PersonalInfoStep — label/input associations, LinkedIn/GitHub hydration & safe upload errors", () => {
  it("associates every profile input with its Label via matching htmlFor/id and updates context values", async () => {
    let latestData = null;

    render(
      <ResumeInfoProvider>
        <ContextSeed
          initialPatch={{
            linkedin: "https://linkedin.com/in/ada",
            github: "https://github.com/ada",
          }}
          onState={(d) => {
            latestData = d;
          }}
        />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    const fields = [
      { label: /^first name$/i, name: "firstName", value: "Ada" },
      { label: /^last name$/i, name: "lastName", value: "Lovelace" },
      { label: /^phone$/i, name: "phone", value: "555-0100" },
      { label: /^email$/i, name: "email", value: "ada@example.com" },
      { label: /^city$/i, name: "city", value: "London" },
      { label: /^country$/i, name: "country", value: "UK" },
      { label: /^pin code$/i, name: "pinCode", value: "SW1A" },
      { label: /^job profession$/i, name: "role", value: "Principal Engineer" },
      { label: /^linkedin$/i, name: "linkedin", value: "https://linkedin.com/in/adalovelace" },
      { label: /^github profile$/i, name: "github", value: "https://github.com/adalovelace" },
    ];

    for (const { label, name, value } of fields) {
      const input = await screen.findByLabelText(label);
      expect(input.getAttribute("id")).toBeTruthy();
      expect(input.getAttribute("name")).toBe(name);
      fireEvent.change(input, { target: { name, value } });
      expect(latestData?.[name]).toBe(value);
    }
  });

  it("shows loaded LinkedIn and GitHub values immediately in edit mode across all 4 presence combinations and supports keyboard-accessible add/remove", async () => {
    // 1. LinkedIn only
    let latestData = null;
    const { unmount: unmount1 } = render(
      <ResumeInfoProvider>
        <ContextSeed
          initialPatch={{ linkedin: "https://linkedin.com/in/only-li", github: "" }}
          onState={(d) => {
            latestData = d;
          }}
        />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    const liInput = await screen.findByLabelText(/^linkedin$/i);
    expect(liInput.value).toBe("https://linkedin.com/in/only-li");
    expect(screen.queryByRole("button", { name: /linkedin \+/i })).toBeNull();
    expect(screen.getByRole("button", { name: /github \+/i })).toBeTruthy();
    expect(screen.queryByLabelText(/^github profile$/i)).toBeNull();

    // Clearing the text while editing must NOT abruptly hide the input
    fireEvent.change(liInput, { target: { name: "linkedin", value: "" } });
    expect(screen.getByLabelText(/^linkedin$/i)).toBeTruthy();
    fireEvent.change(liInput, { target: { name: "linkedin", value: "https://linkedin.com/in/updated" } });
    expect(latestData.linkedin).toBe("https://linkedin.com/in/updated");

    // Keyboard-accessible Remove LinkedIn button removes field and clears value
    const removeLiBtn = screen.getByRole("button", { name: /remove linkedin/i });
    expect(removeLiBtn.getAttribute("type")).toBe("button");
    expect(removeLiBtn.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    removeLiBtn.focus();
    fireEvent.click(removeLiBtn);
    await waitFor(() => expect(screen.queryByLabelText(/^linkedin$/i)).toBeNull());
    expect(latestData.linkedin).toBe("");
    expect(screen.getByRole("button", { name: /linkedin \+/i })).toBeTruthy();
    unmount1();

    // 2. GitHub only
    const { unmount: unmount2 } = render(
      <ResumeInfoProvider>
        <ContextSeed initialPatch={{ linkedin: "", github: "https://github.com/only-gh" }} />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );
    const ghInput = await screen.findByLabelText(/^github profile$/i);
    expect(ghInput.value).toBe("https://github.com/only-gh");
    expect(screen.queryByRole("button", { name: /github \+/i })).toBeNull();
    expect(screen.getByRole("button", { name: /linkedin \+/i })).toBeTruthy();
    unmount2();

    // 3. Both present
    const { unmount: unmount3 } = render(
      <ResumeInfoProvider>
        <ContextSeed
          initialPatch={{
            linkedin: "https://linkedin.com/in/both",
            github: "https://github.com/both",
          }}
        />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );
    expect((await screen.findByLabelText(/^linkedin$/i)).value).toBe("https://linkedin.com/in/both");
    expect((await screen.findByLabelText(/^github profile$/i)).value).toBe("https://github.com/both");
    expect(screen.queryByText(/add additional information/i)).toBeNull();
    unmount3();

    // 4. Neither present -> add & remove both via buttons
    let latestData4 = null;
    render(
      <ResumeInfoProvider>
        <ContextSeed
          initialPatch={{ linkedin: "", github: "" }}
          onState={(d) => {
            latestData4 = d;
          }}
        />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );
    expect(screen.queryByLabelText(/^linkedin$/i)).toBeNull();
    expect(screen.queryByLabelText(/^github profile$/i)).toBeNull();
    expect(screen.getByText(/add additional information/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /github \+/i }));
    const addedGh = await screen.findByLabelText(/^github profile$/i);
    fireEvent.change(addedGh, { target: { name: "github", value: "https://github.com/new" } });
    expect(latestData4.github).toBe("https://github.com/new");

    const removeGhBtn = screen.getByRole("button", { name: /remove github/i });
    expect(removeGhBtn.getAttribute("type")).toBe("button");
    fireEvent.click(removeGhBtn);
    await waitFor(() => expect(screen.queryByLabelText(/^github profile$/i)).toBeNull());
    expect(latestData4.github).toBe("");
  });

  it("maps known photo-upload error codes to static role=alert messages and hides arbitrary internal error text", async () => {
    const { container } = render(
      <ResumeInfoProvider>
        <ContextSeed initialPatch={{ templateId: "sidebar" }} />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    const fileInput = await waitFor(() => {
      const el = container.querySelector('input[type="file"]');
      expect(el).toBeTruthy();
      return el;
    });

    const cases = [
      {
        error: Object.assign(new Error("Redis key user:123 exceeded"), {
          status: 429,
          code: "PHOTO_UPLOAD_RATE_LIMIT_EXCEEDED",
        }),
        expected: "Too many photo uploads. Please wait a few minutes and try again.",
        forbidden: ["Redis", "user:123"],
      },
      {
        error: Object.assign(new Error("Multer LIMIT_FILE_SIZE 2097153"), {
          status: 413,
          code: "PHOTO_TOO_LARGE",
        }),
        expected: "Photo must be smaller than 2 MB.",
        forbidden: ["Multer", "2097153"],
      },
      {
        error: Object.assign(new Error("Magic bytes mismatch 0x504B0304"), {
          status: 400,
          code: "INVALID_PHOTO_SIGNATURE",
        }),
        expected: "Please select a valid PNG, JPEG, or WebP image.",
        forbidden: ["Magic bytes", "0x504B0304"],
      },
      {
        error: Object.assign(new Error("Malformed Authorization header. Expected: Bearer <token>"), {
          status: 401,
          code: "AUTH_MALFORMED_HEADER",
        }),
        expected: "Your session has expired. Please sign in again.",
        forbidden: ["Bearer", "Authorization"],
      },
      {
        error: Object.assign(new Error("getaddrinfo EAI_AGAIN internal.local"), {
          status: 0,
          code: "NETWORK_ERROR",
        }),
        expected: "Unable to reach the server. Please check your connection and try again.",
        forbidden: ["EAI_AGAIN", "internal.local"],
      },
      {
        error: Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), {
          status: 502,
          code: "DB_ERROR",
        }),
        expected: "Failed to upload photo. Please try again.",
        forbidden: ["ECONNREFUSED", "5432"],
      },
      {
        error: new Error("Internal SQL error\n at upload (storage.js:99)"),
        expected: "Failed to upload photo. Please try again.",
        forbidden: ["Internal SQL", "storage.js"],
      },
    ];

    for (const { error, expected, forbidden } of cases) {
      mockUploadProfilePhoto.mockRejectedValueOnce(error);
      fireEvent.change(fileInput, {
        target: { files: [new File(["png"], "photo.png", { type: "image/png" })] },
      });

      await waitFor(() => {
        const alert = screen.getByRole("alert");
        expect(alert.textContent).toContain(expected);
      });
      for (const secret of forbidden) {
        expect(document.body.textContent).not.toContain(secret);
      }
    }
  });
});

describe("SummaryStep — shared Label/Input integration, title suggestions & AI workflow", () => {
  it("renders Job Title / Role using shared Label and Input primitives with proper htmlFor/id association and updates context", async () => {
    let latestData = null;
    mockApiPost
      .mockResolvedValueOnce(["Staff Frontend Engineer", "Principal UI Architect"])
      .mockResolvedValueOnce("<p>Staff engineer building resilient web apps.</p>");

    render(
      <ToastProvider>
        <ResumeInfoProvider>
          <ContextSeed
            initialPatch={{ role: "", summary: "", skills: [{ id: "s1", name: "React" }] }}
            onState={(d) => {
              latestData = d;
            }}
          />
          <SummaryStep />
        </ResumeInfoProvider>
      </ToastProvider>
    );

    const roleInput = screen.getByLabelText(/job title \/ role/i);
    expect(roleInput.getAttribute("data-slot")).toBe("input");
    expect(roleInput.getAttribute("id")).toBeTruthy();

    fireEvent.change(roleInput, { target: { value: "Senior Engineer" } });
    expect(latestData.role).toBe("Senior Engineer");

    // Title suggestions update role via accessible button
    fireEvent.click(screen.getByRole("button", { name: /suggest titles/i }));
    const suggestionBtn = await screen.findByRole("button", { name: "Staff Frontend Engineer" });
    expect(suggestionBtn.getAttribute("type")).toBe("button");
    fireEvent.click(suggestionBtn);
    expect(latestData.role).toBe("Staff Frontend Engineer");

    // AI Assistant workflow remains intact
    fireEvent.click(screen.getByRole("button", { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    await waitFor(() =>
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain(
        "Staff engineer building resilient web apps."
      )
    );
    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() =>
      expect(latestData.summary).toContain("Staff engineer building resilient web apps.")
    );
  });
});

describe("AdditionalStep — Radix Select, legacy proficiency preservation, Textarea & responsive a11y", () => {
  it("renders Radix Select with accessible label, supports keyboard open/navigation/selection, and updates context proficiency", async () => {
    let latestData = null;

    const { container } = render(
      <ResumeInfoProvider>
        <ContextSeed
          initialPatch={{
            languages: [{ id: "lang-1", name: "Spanish", proficiency: "Conversational" }],
          }}
          onState={(d) => {
            latestData = d;
          }}
        />
        <AdditionalStep />
      </ResumeInfoProvider>
    );

    // Must use Radix Select trigger, never a raw <select>
    expect(container.querySelector("select")).toBeNull();
    const trigger = await screen.findByLabelText(/^proficiency$/i);
    expect(trigger.getAttribute("role")).toBe("combobox");
    expect(trigger.getAttribute("data-slot")).toBe("select-trigger");
    expect(trigger.textContent).toContain("Conversational");

    // Keyboard open with ArrowDown + navigate + Enter selects option
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByRole("option", { name: "Native" })).toBeTruthy();
    expect(within(listbox).getByRole("option", { name: "Fluent" })).toBeTruthy();
    expect(within(listbox).getByRole("option", { name: "Professional" })).toBeTruthy();
    expect(within(listbox).getByRole("option", { name: "Conversational" })).toBeTruthy();
    expect(within(listbox).getByRole("option", { name: "Elementary" })).toBeTruthy();

    // Select "Native" via keyboard/option activation
    const nativeOption = within(listbox).getByRole("option", { name: "Native" });
    fireEvent.click(nativeOption);

    await waitFor(() => {
      expect(latestData?.languages?.[0]?.proficiency).toBe("Native");
    });
    expect(trigger.textContent).toContain("Native");
  });

  it("preserves non-standard legacy proficiency values (Bilingual, lowercase fluent) and handles empty proficiency safely", async () => {
    let latestData = null;

    render(
      <ResumeInfoProvider>
        <ContextSeed
          initialPatch={{
            languages: [
              { id: "lang-bilingual", name: "Hindi", proficiency: "Bilingual" },
              { id: "lang-lower", name: "French", proficiency: "", level: "fluent" },
              { id: "lang-empty", name: "German", proficiency: "" },
            ],
          }}
          onState={(d) => {
            latestData = d;
          }}
        />
        <AdditionalStep />
      </ResumeInfoProvider>
    );

    const triggers = await screen.findAllByLabelText(/^proficiency$/i);
    expect(triggers).toHaveLength(3);

    // 1. "Bilingual" remains visible and untouched in context
    expect(triggers[0].textContent).toContain("Bilingual");
    expect(latestData.languages[0].proficiency).toBe("Bilingual");

    // 2. Lowercase "fluent" (even via legacy `level`) remains visible and untouched in context
    expect(triggers[1].textContent).toContain("fluent");
    expect(latestData.languages[1].level).toBe("fluent");
    expect(latestData.languages[1].proficiency).toBe("");

    // 3. Empty proficiency renders placeholder safely without overwriting with a default
    expect(triggers[2].textContent).toContain("Select proficiency");
    expect(latestData.languages[2].proficiency).toBe("");

    // 4. Explicitly replacing "Bilingual" with "Professional" updates only that item
    fireEvent.keyDown(triggers[0], { key: "ArrowDown" });
    const listbox = await screen.findByRole("listbox");
    expect(within(listbox).getByRole("option", { name: "Bilingual" })).toBeTruthy();
    fireEvent.click(within(listbox).getByRole("option", { name: "Professional" }));

    await waitFor(() => {
      expect(latestData.languages[0].proficiency).toBe("Professional");
    });
    expect(latestData.languages[1].level).toBe("fluent");
    expect(latestData.languages[2].proficiency).toBe("");
  });

  it("uses shared Textarea with associated labels, accessible Remove buttons, and single-column mobile grid", async () => {
    let latestData = null;

    const { container } = render(
      <ResumeInfoProvider>
        <ContextSeed
          initialPatch={{
            volunteer: [
              {
                id: "vol-1",
                role: "Volunteer Coordinator",
                organization: "Red Cross",
                startDate: "Jan 2022",
                endDate: "Present",
                description: "Led local drives",
              },
            ],
            awards: [
              {
                id: "aw-1",
                title: "Engineering Excellence",
                issuer: "Acme",
                date: "2025",
                description: "Top contributor",
              },
            ],
          }}
          onState={(d) => {
            latestData = d;
          }}
        />
        <AdditionalStep />
      </ResumeInfoProvider>
    );

    // Shared Textarea primitive associated via htmlFor/id updates context
    const descriptions = await screen.findAllByLabelText(/^description$/i);
    expect(descriptions).toHaveLength(2);
    expect(descriptions[0].getAttribute("data-slot")).toBe("textarea");
    expect(descriptions[1].getAttribute("data-slot")).toBe("textarea");

    fireEvent.change(descriptions[0], { target: { value: "Organized 12 regional food drives" } });
    expect(latestData.volunteer[0].description).toBe("Organized 12 regional food drives");

    fireEvent.change(descriptions[1], { target: { value: "Recognized for architecture reliability" } });
    expect(latestData.awards[0].description).toBe("Recognized for architecture reliability");

    // Responsive grid uses single-column mobile layout (grid-cols-1 sm:grid-cols-2)
    const fieldGrids = container.querySelectorAll('[data-slot="additional-fields-grid"]');
    expect(fieldGrids.length).toBeGreaterThanOrEqual(2);
    for (const grid of fieldGrids) {
      expect(grid.className).toContain("grid-cols-1");
      expect(grid.className).toContain("sm:grid-cols-2");
    }

    // Accessible Remove controls have descriptive names, type="button", hidden decorative icon, and remove only targeted item
    const removeVolunteerBtn = screen.getByRole("button", { name: /^remove volunteer coordinator$/i });
    expect(removeVolunteerBtn.getAttribute("type")).toBe("button");
    expect(removeVolunteerBtn.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(removeVolunteerBtn);

    await waitFor(() => expect(latestData.volunteer).toHaveLength(0));
    expect(latestData.awards).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^remove engineering excellence$/i })).toBeTruthy();

    // Adding a new language entry works cleanly with default Conversational proficiency
    fireEvent.click(screen.getByRole("button", { name: /add languages/i }));
    const newProficiency = await screen.findByLabelText(/^proficiency$/i);
    expect(newProficiency.textContent).toContain("Conversational");
    expect(latestData.languages).toHaveLength(1);
  });
});

function StepStateProvider({ initialData, onState, children }) {
  const [resumeData, setResumeData] = React.useState(initialData);

  const updateData = React.useCallback(
    (updater) => {
      setResumeData((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        onState?.(next);
        return next;
      });
    },
    [onState]
  );

  React.useEffect(() => {
    onState?.(resumeData);
  }, [resumeData, onState]);

  return (
    <ToastProvider>
      <ResumeInfoContext.Provider value={{ resumeData, setResumeData: updateData }}>
        {children}
      </ResumeInfoContext.Provider>
    </ToastProvider>
  );
}

describe("ExperienceStep — label/input associations, collapse/remove a11y & AI integration", () => {
  it("associates all experience inputs with labels, toggles End Date via current checkbox, and supports accessible collapse/remove and AI modal", async () => {
    let latestData = null;
    mockApiPost.mockResolvedValueOnce("<ul><li>Scaled API throughput by 3x</li></ul>");

    render(
      <StepStateProvider
        initialData={{
          role: "Senior Engineer",
          skills: [{ id: "s1", name: "React", level: 3 }],
          experience: [
            {
              id: "exp-1",
              title: "Staff Engineer",
              company: "Acme Corp",
              location: "Remote",
              startDate: "2023-01",
              endDate: "2025-02",
              current: false,
              description: "",
            },
          ],
        }}
        onState={(d) => {
          latestData = d;
        }}
      >
        <ExperienceStep />
      </StepStateProvider>
    );

    // Every input is associated via matching htmlFor / id
    const titleInput = screen.getByLabelText(/^job title$/i);
    const companyInput = screen.getByLabelText(/^company$/i);
    const locationInput = screen.getByLabelText(/^location$/i);
    const startInput = screen.getByLabelText(/^start date$/i);
    const endInput = screen.getByLabelText(/^end date$/i);
    const currentCheckbox = screen.getByLabelText(/currently working here/i);

    for (const el of [titleInput, companyInput, locationInput, startInput, endInput, currentCheckbox]) {
      expect(el.getAttribute("id")).toBeTruthy();
    }

    fireEvent.change(titleInput, { target: { value: "Principal Engineer" } });
    fireEvent.change(companyInput, { target: { value: "SkillSync" } });
    fireEvent.change(locationInput, { target: { value: "Austin, TX" } });
    fireEvent.change(startInput, { target: { value: "2022-06" } });
    expect(latestData.experience[0].title).toBe("Principal Engineer");
    expect(latestData.experience[0].company).toBe("SkillSync");
    expect(latestData.experience[0].location).toBe("Austin, TX");
    expect(latestData.experience[0].startDate).toBe("2022-06");

    // Current checkbox disables End Date
    expect(endInput.disabled).toBe(false);
    fireEvent.click(currentCheckbox);
    expect(latestData.experience[0].current).toBe(true);
    expect(screen.getByLabelText(/^end date$/i).disabled).toBe(true);

    // AI Assistant workflow works cleanly
    fireEvent.click(screen.getByRole("button", { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    await waitFor(() =>
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain(
        "Scaled API throughput by 3x"
      )
    );
    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() =>
      expect(latestData.experience[0].description).toContain("Scaled API throughput by 3x")
    );

    // Collapse / Expand control uses type="button", aria-expanded, and aria-controls
    const collapseBtn = screen.getByRole("button", {
      name: /collapse principal engineer at skillsync/i,
    });
    expect(collapseBtn.getAttribute("type")).toBe("button");
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true");
    const panelId = collapseBtn.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    expect(document.getElementById(panelId)).toBeTruthy();

    fireEvent.click(collapseBtn);
    const expandBtn = screen.getByRole("button", {
      name: /expand principal engineer at skillsync/i,
    });
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(panelId)).toBeNull();

    // Remove button has descriptive aria-label, type="button", hidden SVG, and removes entry
    const removeBtn = screen.getByRole("button", {
      name: /remove principal engineer at skillsync/i,
    });
    expect(removeBtn.getAttribute("type")).toBe("button");
    expect(removeBtn.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(removeBtn);
    expect(latestData.experience).toHaveLength(0);
  });
});

describe("EducationStep — label/input associations, disabled AI Optimize & collapse/remove a11y", () => {
  it("associates all education fields with labels, updates context, preserves disabled AI Optimize, and supports collapse/remove", () => {
    let latestData = null;

    render(
      <StepStateProvider
        initialData={{
          education: [
            {
              id: "edu-1",
              degree: "B.S. Computer Science",
              school: "State University",
              location: "Boston, MA",
              graduationDate: "2024-05",
              gpa: "",
              description: "<p>Dean's List</p>",
            },
          ],
        }}
        onState={(d) => {
          latestData = d;
        }}
      >
        <EducationStep />
      </StepStateProvider>
    );

    const degreeInput = screen.getByLabelText(/^degree$/i);
    const schoolInput = screen.getByLabelText(/^school$/i);
    const locationInput = screen.getByLabelText(/^location$/i);
    const gradInput = screen.getByLabelText(/^graduation date$/i);

    for (const el of [degreeInput, schoolInput, locationInput, gradInput]) {
      expect(el.getAttribute("id")).toBeTruthy();
    }
    expect(gradInput.getAttribute("type")).toBe("month");

    fireEvent.change(degreeInput, { target: { value: "M.S. Distributed Systems" } });
    fireEvent.change(schoolInput, { target: { value: "Tech Institute" } });
    fireEvent.change(locationInput, { target: { value: "Cambridge, MA" } });
    fireEvent.change(gradInput, { target: { value: "2026-05" } });

    expect(latestData.education[0].degree).toBe("M.S. Distributed Systems");
    expect(latestData.education[0].school).toBe("Tech Institute");
    expect(latestData.education[0].location).toBe("Cambridge, MA");
    expect(latestData.education[0].graduationDate).toBe("2026-05");

    // Disabled AI Optimize button and unavailable notice preserved
    const aiOptimizeBtn = screen.getByRole("button", { name: /ai optimize/i });
    expect(aiOptimizeBtn.disabled).toBe(true);
    expect(aiOptimizeBtn.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText(/education ai optimization is temporarily unavailable/i)).toBeTruthy();

    // Collapse & Remove controls are accessible
    const collapseBtn = screen.getByRole("button", {
      name: /collapse m\.s\. distributed systems/i,
    });
    expect(collapseBtn.getAttribute("type")).toBe("button");
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true");
    const panelId = collapseBtn.getAttribute("aria-controls");
    expect(document.getElementById(panelId)).toBeTruthy();

    fireEvent.click(collapseBtn);
    expect(document.getElementById(panelId)).toBeNull();

    const removeBtn = screen.getByRole("button", {
      name: /remove m\.s\. distributed systems/i,
    });
    expect(removeBtn.getAttribute("type")).toBe("button");
    expect(removeBtn.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(removeBtn);
    expect(latestData.education).toHaveLength(0);
  });
});

describe("ProjectStep — label/input associations, current toggle, collapse/remove a11y & AI integration", () => {
  it("associates all project inputs with labels, toggles End Date via current checkbox, and supports collapse/remove and AI modal", async () => {
    let latestData = null;
    mockApiPost.mockResolvedValueOnce("<ul><li>Built zero-downtime deployment pipeline</li></ul>");

    render(
      <StepStateProvider
        initialData={{
          project: [
            {
              id: "proj-1",
              title: "DeployFlow",
              url: "https://github.com/acme/deployflow",
              tech: "TypeScript, Docker",
              organization: "Open Source",
              startDate: "2024-01",
              endDate: "2024-09",
              current: false,
              description: "",
            },
          ],
        }}
        onState={(d) => {
          latestData = d;
        }}
      >
        <ProjectStep />
      </StepStateProvider>
    );

    const titleInput = screen.getByLabelText(/^project title$/i);
    const urlInput = screen.getByLabelText(/^project url$/i);
    const techInput = screen.getByLabelText(/^technologies used$/i);
    const orgInput = screen.getByLabelText(/^organization$/i);
    const startInput = screen.getByLabelText(/^start date$/i);
    const endInput = screen.getByLabelText(/^end date$/i);
    const currentCheckbox = screen.getByLabelText(/currently working on this/i);

    for (const el of [titleInput, urlInput, techInput, orgInput, startInput, endInput, currentCheckbox]) {
      expect(el.getAttribute("id")).toBeTruthy();
    }

    fireEvent.change(titleInput, { target: { value: "SkillSync Engine" } });
    fireEvent.change(urlInput, { target: { value: "https://github.com/acme/skillsync" } });
    fireEvent.change(techInput, { target: { value: "React, Express" } });
    fireEvent.change(orgInput, { target: { value: "SkillSync Labs" } });
    expect(latestData.project[0].title).toBe("SkillSync Engine");
    expect(latestData.project[0].url).toBe("https://github.com/acme/skillsync");
    expect(latestData.project[0].tech).toBe("React, Express");
    expect(latestData.project[0].organization).toBe("SkillSync Labs");

    expect(endInput.disabled).toBe(false);
    fireEvent.click(currentCheckbox);
    expect(latestData.project[0].current).toBe(true);
    expect(screen.getByLabelText(/^end date$/i).disabled).toBe(true);

    // AI Assistant modal integration
    fireEvent.click(screen.getByRole("button", { name: /ai assistant/i }));
    fireEvent.click(screen.getByRole("button", { name: /generate with ai/i }));
    await waitFor(() =>
      expect(screen.getByTestId("ai-result-preview").innerHTML).toContain(
        "Built zero-downtime deployment pipeline"
      )
    );
    fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));
    await waitFor(() =>
      expect(latestData.project[0].description).toContain("Built zero-downtime deployment pipeline")
    );

    // Collapse / Expand & Remove
    const collapseBtn = screen.getByRole("button", {
      name: /collapse skillsync engine/i,
    });
    expect(collapseBtn.getAttribute("type")).toBe("button");
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true");
    const panelId = collapseBtn.getAttribute("aria-controls");
    expect(document.getElementById(panelId)).toBeTruthy();

    fireEvent.click(collapseBtn);
    expect(document.getElementById(panelId)).toBeNull();

    const removeBtn = screen.getByRole("button", {
      name: /remove skillsync engine/i,
    });
    expect(removeBtn.getAttribute("type")).toBe("button");
    fireEvent.click(removeBtn);
    expect(latestData.project).toHaveLength(0);
  });
});

describe("SkillsStep — legacy string/mixed/malformed compatibility, hide-levels switch & SkillLevelBar a11y", () => {
  it("renders legacy string-only skills visibly, edits/removes non-destructively, and filters AI suggestions case-insensitively", async () => {
    let latestData = null;
    mockApiPost.mockResolvedValueOnce(["react", "TYPESCRIPT", "GraphQL"]);

    render(
      <StepStateProvider
        initialData={{
          role: "Frontend Engineer",
          skills: ["React", "TypeScript"],
          experience: [],
        }}
        onState={(d) => {
          latestData = d;
        }}
      >
        <SkillsStep />
      </StepStateProvider>
    );

    const skill1 = screen.getByLabelText(/skill 1 name/i);
    const skill2 = screen.getByLabelText(/skill 2 name/i);
    expect(skill1.value).toBe("React");
    expect(skill2.value).toBe("TypeScript");

    // Rendering must NOT destructively convert legacy string entries into objects
    expect(latestData.skills).toEqual(["React", "TypeScript"]);

    // Case-insensitive AI suggestion filtering works with legacy string skills without crashing
    fireEvent.click(screen.getByRole("button", { name: /suggest skills/i }));
    const graphqlChip = await screen.findByRole("button", { name: /graphql/i });
    expect(screen.queryByRole("button", { name: /^react$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^typescript$/i })).toBeNull();
    expect(graphqlChip.getAttribute("type")).toBe("button");

    // Editing a string skill preserves its string format
    fireEvent.change(skill1, { target: { value: "React 19" } });
    expect(latestData.skills).toEqual(["React 19", "TypeScript"]);

    // Removing one string skill removes only that entry
    fireEvent.click(screen.getByRole("button", { name: /^remove typescript$/i }));
    expect(latestData.skills).toEqual(["React 19"]);
  });

  it("handles mixed string and object skills safely, deduplicates suggestions across both, and removes targets accurately", async () => {
    let latestData = null;
    mockApiPost.mockResolvedValueOnce(["REACT", "node.js", "PostgreSQL"]);

    render(
      <StepStateProvider
        initialData={{
          role: "Full Stack Engineer",
          skills: ["React", { id: "s1", name: "Node.js", level: 3 }],
          experience: [],
        }}
        onState={(d) => {
          latestData = d;
        }}
      >
        <SkillsStep />
      </StepStateProvider>
    );

    expect(screen.getByLabelText(/skill 1 name/i).value).toBe("React");
    expect(screen.getByLabelText(/skill 2 name/i).value).toBe("Node.js");

    fireEvent.click(screen.getByRole("button", { name: /suggest skills/i }));
    const pgChip = await screen.findByRole("button", { name: /^postgresql$/i });
    expect(screen.queryByRole("button", { name: /^react$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^node\.js$/i })).toBeNull();

    // Adding suggested skill appends object while leaving existing legacy string intact
    fireEvent.click(pgChip);
    expect(latestData.skills[0]).toBe("React");
    expect(latestData.skills[1]).toEqual({ id: "s1", name: "Node.js", level: 3 });
    expect(latestData.skills[2].name).toBe("PostgreSQL");

    // Removing the object skill removes only that object and keeps the string intact
    fireEvent.click(screen.getByRole("button", { name: /^remove node\.js$/i }));
    expect(latestData.skills).toHaveLength(2);
    expect(latestData.skills[0]).toBe("React");
    expect(latestData.skills[1].name).toBe("PostgreSQL");
  });

  it("handles malformed and empty legacy skill entries safely without crashing", async () => {
    let latestData = null;
    mockApiPost.mockResolvedValueOnce(["Go", "Rust"]);

    render(
      <StepStateProvider
        initialData={{
          role: "Systems Engineer",
          skills: [null, undefined, "", {}, { skill: "Go" }],
          experience: [],
        }}
        onState={(d) => {
          latestData = d;
        }}
      >
        <SkillsStep />
      </StepStateProvider>
    );

    expect(screen.getByLabelText(/skill 1 name/i).value).toBe("");
    expect(screen.getByLabelText(/skill 5 name/i).value).toBe("Go");

    // AI suggestions deduplicate against legacy `{ skill: "Go" }` and skip null/undefined/{} safely
    fireEvent.click(screen.getByRole("button", { name: /suggest skills/i }));
    expect(await screen.findByRole("button", { name: /rust/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^go$/i })).toBeNull();

    // Removing malformed first item removes only index 0
    fireEvent.click(screen.getByRole("button", { name: /^remove skill 1$/i }));
    expect(latestData.skills).toHaveLength(4);
    expect(latestData.skills[3]).toEqual({ skill: "Go" });
  });

  it("associates Hide skill levels switch accessibly and exposes accessible SkillLevelBar controls with keyboard/click updates", () => {
    let latestData = null;

    render(
      <StepStateProvider
        initialData={{
          role: "Engineer",
          hideSkillLevel: false,
          skills: [{ id: "s1", name: "TypeScript", level: 2 }],
          experience: [],
        }}
        onState={(d) => {
          latestData = d;
        }}
      >
        <SkillsStep />
      </StepStateProvider>
    );

    // Hide skill levels switch is associated with visible label and exposes role="switch" + aria-checked
    const hideSwitch = screen.getByRole("switch", { name: /hide skill levels/i });
    expect(screen.getByLabelText(/hide skill levels/i)).toBe(hideSwitch);
    expect(hideSwitch.getAttribute("aria-checked")).toBe("false");

    // SkillLevelBar has role="group", readable level text, and aria-pressed segment buttons
    const levelGroup = screen.getByRole("group", { name: /proficiency level for typescript/i });
    expect(levelGroup.textContent).toContain("Advanced");
    const advancedBtn = within(levelGroup).getByRole("button", {
      name: /advanced proficiency for typescript/i,
    });
    const expertBtn = within(levelGroup).getByRole("button", {
      name: /expert proficiency for typescript/i,
    });
    expect(advancedBtn.getAttribute("aria-pressed")).toBe("true");
    expect(expertBtn.getAttribute("aria-pressed")).toBe("false");

    // Selecting Expert updates context level and aria-pressed
    fireEvent.click(expertBtn);
    expect(latestData.skills[0].level).toBe(3);
    expect(expertBtn.getAttribute("aria-pressed")).toBe("true");
    expect(advancedBtn.getAttribute("aria-pressed")).toBe("false");
    expect(levelGroup.textContent).toContain("Expert");

    // Collapse/expand proficiency panel uses aria-expanded + aria-controls
    const hideLevelPanelBtn = screen.getByRole("button", {
      name: /hide proficiency level for typescript/i,
    });
    expect(hideLevelPanelBtn.getAttribute("aria-expanded")).toBe("true");
    const levelPanelId = hideLevelPanelBtn.getAttribute("aria-controls");
    expect(document.getElementById(levelPanelId)).toBeTruthy();

    fireEvent.click(hideLevelPanelBtn);
    expect(document.getElementById(levelPanelId)).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: /show proficiency level for typescript/i })
    );
    expect(document.getElementById(levelPanelId)).toBeTruthy();

    // Toggling "Hide skill levels" updates aria-checked, hides SkillLevelBar, and persists hideSkillLevel
    fireEvent.click(hideSwitch);
    expect(hideSwitch.getAttribute("aria-checked")).toBe("true");
    expect(latestData.hideSkillLevel).toBe(true);
    expect(screen.queryByRole("group", { name: /proficiency level for typescript/i })).toBeNull();

    // Clicking the visible label toggles it back off
    fireEvent.click(screen.getByText(/hide skill levels/i));
    expect(hideSwitch.getAttribute("aria-checked")).toBe("false");
    expect(latestData.hideSkillLevel).toBe(false);
    expect(screen.getByRole("group", { name: /proficiency level for typescript/i })).toBeTruthy();
  });
});
