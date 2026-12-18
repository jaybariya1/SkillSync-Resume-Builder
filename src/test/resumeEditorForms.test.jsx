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
import RichTextEditor from "../components/resume/TextEditor";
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

  it("associates Profile Photo label only when the photo input is rendered and avoids dangling htmlFor on non-photo templates", async () => {
    // 1. Photo-supporting template ("sidebar") -> <label htmlFor="..."> references the rendered file input
    const { container: supportedContainer, unmount: unmountSupported } = render(
      <ResumeInfoProvider>
        <ContextSeed initialPatch={{ templateId: "sidebar" }} />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    await waitFor(() => {
      const fileInput = supportedContainer.querySelector('input[type="file"]');
      expect(fileInput).toBeTruthy();
      const label = screen.getByText("Profile Photo");
      expect(label.tagName).toBe("LABEL");
      const forId = label.getAttribute("for");
      expect(forId).toBeTruthy();
      expect(document.getElementById(forId)).toBe(fileInput);
    });
    unmountSupported();

    // 2. Non-photo template ("modern") -> visible text uses non-label element and no label has a dangling htmlFor
    const { container: unsupportedContainer } = render(
      <ResumeInfoProvider>
        <ContextSeed initialPatch={{ templateId: "modern" }} />
        <PersonalInfoStep />
      </ResumeInfoProvider>
    );

    await waitFor(() => {
      expect(unsupportedContainer.querySelector('input[type="file"]')).toBeNull();
      const heading = screen.getByText("Profile Photo");
      expect(heading.tagName).not.toBe("LABEL");
      expect(heading.getAttribute("for")).toBeNull();

      const labels = Array.from(unsupportedContainer.querySelectorAll("label[for]"));
      for (const label of labels) {
        expect(document.getElementById(label.getAttribute("for"))).not.toBeNull();
      }
    });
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

    // Hide skill levels switch is associated with visible label via aria-labelledby and exposes role="switch" + aria-checked
    const hideSwitch = screen.getByRole("switch", { name: /hide skill levels/i });
    expect(screen.getByLabelText(/hide skill levels/i)).toBe(hideSwitch);
    const labelledById = hideSwitch.getAttribute("aria-labelledby");
    expect(labelledById).toBeTruthy();
    const labelEl = document.getElementById(labelledById);
    expect(labelEl).toBeTruthy();
    expect(labelEl.textContent).toBe("Hide skill levels");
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

  it("generates distinct switch and aria-labelledby IDs across multiple SkillsStep instances", () => {
    render(
      <>
        <StepStateProvider
          initialData={{ role: "Frontend", hideSkillLevel: false, skills: [{ id: "a1", name: "React", level: 2 }], experience: [] }}
        >
          <SkillsStep />
        </StepStateProvider>
        <StepStateProvider
          initialData={{ role: "Backend", hideSkillLevel: true, skills: [{ id: "b1", name: "Node", level: 3 }], experience: [] }}
        >
          <SkillsStep />
        </StepStateProvider>
      </>
    );

    const switches = screen.getAllByRole("switch", { name: /hide skill levels/i });
    expect(switches).toHaveLength(2);
    expect(switches[0].getAttribute("aria-checked")).toBe("false");
    expect(switches[1].getAttribute("aria-checked")).toBe("true");

    const switchIds = switches.map((s) => s.getAttribute("id"));
    const labelIds = switches.map((s) => s.getAttribute("aria-labelledby"));
    expect(new Set(switchIds).size).toBe(2);
    expect(new Set(labelIds).size).toBe(2);
    for (const id of labelIds) {
      expect(document.getElementById(id)?.textContent).toBe("Hide skill levels");
    }
  });
});

describe("RichTextEditor (TextEditor) — accessibility, formatting onChange propagation & safe link insertion", () => {
  it("exposes textbox/multiline semantics, connects labels across Summary, Experience, Education & Project steps, and produces unique IDs across multiple instances", () => {
    render(
      <StepStateProvider
        initialData={{
          role: "Principal Engineer",
          summary: "<p>Seasoned architect.</p>",
          experience: [
            { id: "e1", title: "Staff Engineer", company: "Acme", description: "<p>Built APIs</p>" },
            { id: "e2", title: "Senior Engineer", company: "Globex", description: "<p>Led team</p>" },
          ],
          education: [
            { id: "ed1", degree: "B.S. CS", school: "MIT", description: "<p>Honors</p>" },
          ],
          project: [
            { id: "p1", title: "SkillSync", tech: "React", description: "<p>AI builder</p>" },
          ],
          skills: [],
        }}
      >
        <SummaryStep />
        <ExperienceStep />
        <EducationStep />
        <ProjectStep />
      </StepStateProvider>
    );

    const summaryEditor = screen.getByRole("textbox", { name: /^summary$/i });
    const expEditor1 = screen.getByRole("textbox", { name: /description for staff engineer at acme/i });
    const expEditor2 = screen.getByRole("textbox", { name: /description for senior engineer at globex/i });
    const eduEditor = screen.getByRole("textbox", { name: /description for b\.s\. cs/i });
    const projEditor = screen.getByRole("textbox", { name: /description for skillsync/i });

    const editors = [summaryEditor, expEditor1, expEditor2, eduEditor, projEditor];
    const editorIds = [];
    const labelIds = [];

    for (const ed of editors) {
      expect(ed.getAttribute("aria-multiline")).toBe("true");
      expect(ed.getAttribute("contenteditable")).toBe("true");
      expect(ed.getAttribute("aria-placeholder")).toBeTruthy();
      expect(ed.className).toContain("focus-visible:ring-2");

      const id = ed.getAttribute("id");
      const labelledBy = ed.getAttribute("aria-labelledby");
      expect(id).toBeTruthy();
      expect(labelledBy).toBeTruthy();
      expect(document.getElementById(labelledBy)).toBeTruthy();

      editorIds.push(id);
      labelIds.push(labelledBy);
    }

    // Multiple editor instances must never share duplicate IDs or label IDs
    expect(new Set(editorIds).size).toBe(editors.length);
    expect(new Set(labelIds).size).toBe(editors.length);
  });

  it("exposes accessible toolbar semantics, aria-pressed toggle states, hidden icons, and never submits an enclosing form", () => {
    const onSubmit = vi.fn((e) => e.preventDefault());
    const originalQueryCommandState = document.queryCommandState;
    const originalExecCommand = document.execCommand;
    let isBold = false;

    document.queryCommandState = vi.fn((cmd) => (cmd === "bold" ? isBold : false));
    document.execCommand = vi.fn((cmd) => {
      if (cmd === "bold") {
        isBold = !isBold;
        return true;
      }
      return false;
    });

    try {
      render(
        <form onSubmit={onSubmit}>
          <RichTextEditor value="<p>Hello</p>" onChange={vi.fn()} ariaLabel="Resume notes" />
        </form>
      );

      const toolbar = screen.getByRole("toolbar", { name: /text formatting/i });
      const boldBtn = within(toolbar).getByRole("button", { name: /^bold$/i });
      const italicBtn = within(toolbar).getByRole("button", { name: /^italic$/i });
      const underlineBtn = within(toolbar).getByRole("button", { name: /^underline$/i });
      const listBtn = within(toolbar).getByRole("button", { name: /^bullet list$/i });
      const linkBtn = within(toolbar).getByRole("button", { name: /^insert link$/i });
      const undoBtn = within(toolbar).getByRole("button", { name: /^undo$/i });
      const redoBtn = within(toolbar).getByRole("button", { name: /^redo$/i });

      for (const btn of [boldBtn, italicBtn, underlineBtn, listBtn, linkBtn, undoBtn, redoBtn]) {
        expect(btn.getAttribute("type")).toBe("button");
        expect(btn.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      }

      // Toggle formatting controls expose aria-pressed
      expect(boldBtn.getAttribute("aria-pressed")).toBe("false");
      expect(italicBtn.getAttribute("aria-pressed")).toBe("false");
      expect(underlineBtn.getAttribute("aria-pressed")).toBe("false");
      expect(listBtn.getAttribute("aria-pressed")).toBe("false");

      fireEvent.click(boldBtn);
      expect(boldBtn.getAttribute("aria-pressed")).toBe("true");
      expect(onSubmit).not.toHaveBeenCalled();

      fireEvent.click(undoBtn);
      fireEvent.click(redoBtn);
      expect(onSubmit).not.toHaveBeenCalled();
    } finally {
      document.queryCommandState = originalQueryCommandState;
      document.execCommand = originalExecCommand;
    }
  });

  it("propagates formatting commands through onChange exactly once without duplicates and skips unchanged no-op commands", () => {
    const onChange = vi.fn();
    let latestData = null;
    const originalExecCommand = document.execCommand;
    const originalQueryCommandState = document.queryCommandState;

    document.queryCommandState = vi.fn(() => false);
    document.execCommand = vi.fn((cmd) => {
      const active = document.activeElement;
      if (cmd === "bold" && active?.getAttribute("role") === "textbox") {
        active.innerHTML = "<p><strong>Hello</strong></p>";
        return true;
      }
      if (cmd === "italic" && active?.getAttribute("role") === "textbox") {
        // Simulate a browser that ALSO dispatches a synchronous input event inside execCommand
        active.innerHTML = "<p><em><strong>Hello</strong></em></p>";
        fireEvent.input(active);
        return true;
      }
      // Undo simulates a no-op command that does not change DOM HTML
      return false;
    });

    try {
      render(
        <StepStateProvider
          initialData={{ role: "Engineer", summary: "<p>Hello</p>", skills: [], experience: [] }}
          onState={(d) => {
            latestData = d;
          }}
        >
          <RichTextEditor
            value="<p>Hello</p>"
            onChange={(html) => {
              onChange(html);
            }}
            ariaLabel="Standalone editor"
          />
          <SummaryStep />
        </StepStateProvider>
      );

      // 1. Standalone editor: Bold (no native input event) -> invokes onChange exactly once
      const toolbars = screen.getAllByRole("toolbar", { name: /text formatting/i });
      fireEvent.click(within(toolbars[0]).getByRole("button", { name: /^bold$/i }));
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith("<p><strong>Hello</strong></p>");

      // 2. Italic (fires native input event + post-command check) -> still invokes onChange only once (no duplicate)
      fireEvent.click(within(toolbars[0]).getByRole("button", { name: /^italic$/i }));
      expect(onChange).toHaveBeenCalledTimes(2);
      expect(onChange).toHaveBeenLastCalledWith("<p><em><strong>Hello</strong></em></p>");

      // 3. No-op Undo (DOM unchanged) -> zero extra callbacks
      fireEvent.click(within(toolbars[0]).getByRole("button", { name: /^undo$/i }));
      expect(onChange).toHaveBeenCalledTimes(2);

      // 4. Real SummaryStep integration: formatting propagates into resumeData.summary (autosave state)
      fireEvent.click(within(toolbars[1]).getByRole("button", { name: /^bold$/i }));
      expect(latestData.summary).toBe("<p><strong>Hello</strong></p>");
    } finally {
      document.execCommand = originalExecCommand;
      document.queryCommandState = originalQueryCommandState;
    }
  });

  it("replaces window.prompt with inline safe link insertion: accepts https/http/mailto, rejects unsafe/malformed URLs, supports Cancel/Escape/Enter, and triggers onChange", () => {
    const promptSpy = vi.spyOn(window, "prompt").mockImplementation(() => "https://should-not-be-used.example");
    const onChange = vi.fn();
    const onFormSubmit = vi.fn((e) => e.preventDefault());

    try {
      render(
        <form onSubmit={onFormSubmit}>
          <RichTextEditor value="<p>Portfolio: </p>" onChange={onChange} ariaLabel="Project notes" />
        </form>
      );

      const editor = screen.getByRole("textbox", { name: /project notes/i });
      const insertLinkBtn = screen.getByRole("button", { name: /^insert link$/i });

      // Opening inline link bar does NOT call window.prompt and focuses Link URL input
      fireEvent.click(insertLinkBtn);
      expect(promptSpy).not.toHaveBeenCalled();
      expect(insertLinkBtn.getAttribute("aria-expanded")).toBe("true");
      const urlInput = screen.getByLabelText(/link url/i);
      expect(document.activeElement).toBe(urlInput);

      // Cancel closes panel and restores focus to Insert link button without calling onChange
      fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
      expect(screen.queryByLabelText(/link url/i)).toBeNull();
      expect(document.activeElement).toBe(insertLinkBtn);
      expect(onChange).not.toHaveBeenCalled();

      // Escape key also cancels and restores focus
      fireEvent.click(insertLinkBtn);
      fireEvent.keyDown(screen.getByLabelText(/link url/i), { key: "Escape" });
      expect(screen.queryByLabelText(/link url/i)).toBeNull();
      expect(document.activeElement).toBe(insertLinkBtn);

      // Reject unsafe and malformed destinations without modifying editor or calling onChange
      fireEvent.click(insertLinkBtn);
      const invalidCases = [
        "",
        "   ",
        "javascript:alert(1)",
        "  JaVaScRiPt:alert(2)",
        "data:text/html,<script>alert(1)</script>",
        "vbscript:msgbox(1)",
        "ftp://files.example.com/a.pdf",
        "//evil.example/phish",
        "example.com",
        "http:broken",
        "mailto:not-an-email",
      ];

      for (const badUrl of invalidCases) {
        const input = screen.getByLabelText(/link url/i);
        fireEvent.change(input, { target: { value: badUrl } });
        fireEvent.click(screen.getByRole("button", { name: /^insert$/i }));
        const alert = screen.getByRole("alert");
        expect(alert.textContent).toBeTruthy();
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(editor.querySelector("a")).toBeNull();
        expect(onChange).not.toHaveBeenCalled();
      }

      // 1. Valid HTTPS link submitted via Enter key -> inserts safely without submitting outer form
      const httpsInput = screen.getByLabelText(/link url/i);
      fireEvent.change(httpsInput, { target: { value: "https://example.com/work" } });
      fireEvent.keyDown(httpsInput, { key: "Enter" });

      expect(onFormSubmit).not.toHaveBeenCalled();
      expect(screen.queryByLabelText(/link url/i)).toBeNull();
      expect(onChange).toHaveBeenCalledTimes(1);
      const httpsAnchor = editor.querySelector('a[href="https://example.com/work"]');
      expect(httpsAnchor).not.toBeNull();
      expect(httpsAnchor.getAttribute("target")).toBe("_blank");
      expect(httpsAnchor.getAttribute("rel")).toBe("noopener noreferrer");
      expect(onChange).toHaveBeenLastCalledWith(editor.innerHTML);

      // 2. Valid HTTP link via Insert button -> accepted and propagates through onChange
      fireEvent.click(insertLinkBtn);
      fireEvent.change(screen.getByLabelText(/link url/i), {
        target: { value: "http://example.org/docs" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^insert$/i }));

      expect(onChange).toHaveBeenCalledTimes(2);
      const httpAnchor = editor.querySelector('a[href="http://example.org/docs"]');
      expect(httpAnchor).not.toBeNull();
      expect(httpAnchor.getAttribute("target")).toBe("_blank");
      expect(httpAnchor.getAttribute("rel")).toBe("noopener noreferrer");

      // 3. Valid mailto: link -> accepted and propagates through onChange
      fireEvent.click(insertLinkBtn);
      fireEvent.change(screen.getByLabelText(/link url/i), {
        target: { value: "mailto:ada@example.com" },
      });
      fireEvent.click(screen.getByRole("button", { name: /^insert$/i }));

      expect(onChange).toHaveBeenCalledTimes(3);
      const mailtoAnchor = editor.querySelector('a[href="mailto:ada@example.com"]');
      expect(mailtoAnchor).not.toBeNull();
      expect(promptSpy).not.toHaveBeenCalled();
    } finally {
      promptSpy.mockRestore();
    }
  });

  it("preserves active editor selection on toolbar mouse clicks for Bold, Italic, Underline, and wraps selected text on link insertion", () => {
    const selectSubstringInEditor = (editor, substring) => {
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const idx = node.textContent.indexOf(substring);
        if (idx !== -1) {
          editor.focus();
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + substring.length);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          return range;
        }
        node = walker.nextNode();
      }
      throw new Error(`Substring "${substring}" not found in editor`);
    };

    const simulateToolbarMouseClick = (button) => {
      const mouseDownEvent = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
      button.dispatchEvent(mouseDownEvent);
      // Emulate browser default mousedown behavior when not prevented: steal focus & clear selection
      if (!mouseDownEvent.defaultPrevented) {
        button.focus();
        window.getSelection()?.removeAllRanges();
      }
      fireEvent.click(button);
      return mouseDownEvent;
    };

    const originalExecCommand = document.execCommand;
    const originalQueryCommandState = document.queryCommandState;
    const tagByCmd = { bold: "strong", italic: "em", underline: "u" };

    document.queryCommandState = vi.fn(() => false);
    document.execCommand = vi.fn((cmd) => {
      const tag = tagByCmd[cmd];
      if (!tag) return false;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return false;
      const range = sel.getRangeAt(0);
      if (range.collapsed) return false;
      const el = document.createElement(tag);
      el.appendChild(range.extractContents());
      range.insertNode(el);
      return true;
    });

    const onChange = vi.fn();
    try {
      render(
        <RichTextEditor
          value="<p>Build scalable cloud systems and view my portfolio online.</p>"
          onChange={onChange}
          ariaLabel="Selection preservation editor"
        />
      );

      const editor = screen.getByRole("textbox", { name: /selection preservation editor/i });
      const toolbar = screen.getByRole("toolbar", { name: /text formatting/i });
      const boldBtn = within(toolbar).getByRole("button", { name: /^bold$/i });
      const italicBtn = within(toolbar).getByRole("button", { name: /^italic$/i });
      const underlineBtn = within(toolbar).getByRole("button", { name: /^underline$/i });
      const linkBtn = within(toolbar).getByRole("button", { name: /^insert link$/i });

      // 1. Select "scalable" and mouse-click Bold -> selection preserved, text wrapped in <strong>
      selectSubstringInEditor(editor, "scalable");
      const boldDown = simulateToolbarMouseClick(boldBtn);
      expect(boldDown.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(editor);
      expect(editor.querySelector("strong")?.textContent).toBe("scalable");
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenLastCalledWith(editor.innerHTML);

      // 2. Select "cloud" and mouse-click Italic -> selection preserved, text wrapped in <em>
      selectSubstringInEditor(editor, "cloud");
      const italicDown = simulateToolbarMouseClick(italicBtn);
      expect(italicDown.defaultPrevented).toBe(true);
      expect(editor.querySelector("em")?.textContent).toBe("cloud");
      expect(onChange).toHaveBeenCalledTimes(2);

      // 3. Select "systems" and mouse-click Underline -> selection preserved, text wrapped in <u>
      selectSubstringInEditor(editor, "systems");
      const underlineDown = simulateToolbarMouseClick(underlineBtn);
      expect(underlineDown.defaultPrevented).toBe(true);
      expect(editor.querySelector("u")?.textContent).toBe("systems");
      expect(onChange).toHaveBeenCalledTimes(3);

      // 4. Select "my portfolio" and mouse-click Insert link -> wraps selected text rather than appending URL
      selectSubstringInEditor(editor, "my portfolio");
      const linkDown = simulateToolbarMouseClick(linkBtn);
      expect(linkDown.defaultPrevented).toBe(true);

      const urlInput = screen.getByLabelText(/link url/i);
      expect(document.activeElement).toBe(urlInput);

      // Unsafe protocol still rejected and leaves selected text untouched
      fireEvent.change(urlInput, { target: { value: "javascript:alert(1)" } });
      fireEvent.click(screen.getByRole("button", { name: /^insert$/i }));
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(editor.querySelector("a")).toBeNull();
      expect(onChange).toHaveBeenCalledTimes(3);

      // Valid HTTPS URL wraps "my portfolio" in place
      fireEvent.change(urlInput, { target: { value: "https://example.com/portfolio" } });
      fireEvent.click(screen.getByRole("button", { name: /^insert$/i }));

      expect(onChange).toHaveBeenCalledTimes(4);
      const anchor = editor.querySelector('a[href="https://example.com/portfolio"]');
      expect(anchor).not.toBeNull();
      expect(anchor.textContent).toBe("my portfolio");
      expect(anchor.getAttribute("target")).toBe("_blank");
      expect(anchor.getAttribute("rel")).toBe("noopener noreferrer");
      expect(editor.textContent).toBe("Build scalable cloud systems and view my portfolio online.");
      expect(onChange).toHaveBeenLastCalledWith(editor.innerHTML);
    } finally {
      document.execCommand = originalExecCommand;
      document.queryCommandState = originalQueryCommandState;
    }
  });

  it("keeps toolbar buttons keyboard-focusable and restores saved selection when activated via keyboard", () => {
    const selectSubstring = (editor, substring) => {
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const idx = node.textContent.indexOf(substring);
        if (idx !== -1) {
          editor.focus();
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + substring.length);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          fireEvent.keyUp(editor);
          return range;
        }
        node = walker.nextNode();
      }
      throw new Error(`Substring "${substring}" not found`);
    };

    const originalExecCommand = document.execCommand;
    const originalQueryCommandState = document.queryCommandState;
    document.queryCommandState = vi.fn(() => false);
    document.execCommand = vi.fn((cmd) => {
      if (cmd !== "bold") return false;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return false;
      const range = sel.getRangeAt(0);
      if (range.collapsed) return false;
      const strong = document.createElement("strong");
      strong.appendChild(range.extractContents());
      range.insertNode(strong);
      return true;
    });

    const onChange = vi.fn();
    try {
      render(
        <RichTextEditor
          value="<p>Read the engineering blog today.</p>"
          onChange={onChange}
          ariaLabel="Keyboard editor"
        />
      );

      const editor = screen.getByRole("textbox", { name: /keyboard editor/i });
      const toolbar = screen.getByRole("toolbar", { name: /text formatting/i });
      const boldBtn = within(toolbar).getByRole("button", { name: /^bold$/i });
      const linkBtn = within(toolbar).getByRole("button", { name: /^insert link$/i });

      // Keyboard user selects text, tabs to Bold button (editor blurs & clears live selection), and activates Bold
      selectSubstring(editor, "engineering blog");
      fireEvent.blur(editor);
      window.getSelection()?.removeAllRanges();
      boldBtn.focus();
      expect(document.activeElement).toBe(boldBtn);

      fireEvent.click(boldBtn);
      expect(editor.querySelector("strong")?.textContent).toBe("engineering blog");
      expect(onChange).toHaveBeenCalledTimes(1);

      // Keyboard user selects "Read", tabs to Insert link button, activates it, and inserts link via Enter
      selectSubstring(editor, "Read");
      fireEvent.blur(editor);
      window.getSelection()?.removeAllRanges();
      linkBtn.focus();
      expect(document.activeElement).toBe(linkBtn);

      fireEvent.click(linkBtn);
      const urlInput = screen.getByLabelText(/link url/i);
      expect(document.activeElement).toBe(urlInput);
      fireEvent.change(urlInput, { target: { value: "https://blog.example.com" } });
      fireEvent.keyDown(urlInput, { key: "Enter" });

      const anchor = editor.querySelector('a[href="https://blog.example.com"]');
      expect(anchor).not.toBeNull();
      expect(anchor.textContent).toBe("Read");
      expect(editor.textContent).toBe("Read the engineering blog today.");
      expect(onChange).toHaveBeenCalledTimes(2);
    } finally {
      document.execCommand = originalExecCommand;
      document.queryCommandState = originalQueryCommandState;
    }
  });
});
