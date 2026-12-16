import React, { createContext, useState } from "react";
import { buildPayload, rowToResumeData } from "../lib/resumePayload";
import { createResume, getResumeById, updateResume } from "../services/resumeApi";

export const ResumeInfoContext = createContext();

export const ResumeInfoProvider = ({ children }) => {
  const [resumeData, setResumeData] = useState({
    id: null,
    title: "",
    sectionTitles: {},
    stepOrder: [1, 2, 3, 4, 5],
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    location: "",
    summary: "",
    role: "",
    linkedin: "",
    github: "",
    portfolio: "",
    website: "",
    templateId: "",
    accentColor: null,
    profilePhoto: "",
    profilePhotoRef: "",
    hideSkillLevel: false,
    experience: [],
    education: [],
    skills: [],
    project: [],
    certifications: [],
    languages: [],
    volunteer: [],
    awards: [],
  });

  const [inputFields, setInputFields] = useState({
    linkedin: false,
    github: false,
    portfolio: false,
    website: false,
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [loading, setLoading] = useState(false);

  const clearDraft = () => {
    setResumeData((prev) => ({ ...prev, id: null }));
  };

  // ── saveResume (via Express API; user_id derived server-side from JWT) ───
  const saveResume = async (mode, resumeId, currentData) => {
    const payload = buildPayload(currentData);

    if (resumeId !== null && resumeId !== undefined) {
      await updateResume(resumeId, payload);
      return resumeId;
    }

    const created = await createResume(payload);
    if (mode === "create" && (resumeId === null || resumeId === undefined)) {
      return created?.id ?? null;
    }
    return created?.id ?? resumeId;
  };

  // ── loadResumeById (via Express API) ─────────────────────────────────────
  const loadResumeById = async (resumeId) => {
    setLoading(true);
    try {
      const data = await getResumeById(resumeId);
      if (!data) {
        setLoading(false);
        return null;
      }

      const normalized = rowToResumeData(data);
      setResumeData(normalized);
      setLoading(false);
      return normalized;
    } catch (error) {
      console.error("Failed to load resume:", error);
      setLoading(false);
      return null;
    }
  };

  return (
    <ResumeInfoContext.Provider
      value={{
        resumeData, setResumeData,
        inputFields, setInputFields,
        isGenerating, setIsGenerating,
        saveResume, loading,
        loadResumeById, clearDraft,
      }}
    >
      {children}
    </ResumeInfoContext.Provider>
  );
};
