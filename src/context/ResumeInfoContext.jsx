import React, { createContext, useCallback, useEffect, useRef, useState } from "react";
import { buildPayload, rowToResumeData } from "../lib/resumePayload";
import { isStoragePhotoRef } from "../lib/resumeSchema";
import {
  createResume,
  getResumeById,
  refreshProfilePhotoUrl,
  updateResume,
} from "../services/resumeApi";

function createResumeNotFoundError() {
  const err = new Error("Resume not found");
  err.name = "ResumeNotFoundError";
  err.status = 404;
  err.code = "RESUME_NOT_FOUND";
  return err;
}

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

  // Track Storage photo refs that have already attempted a signed-URL refresh in this cycle
  const refreshedPhotoRefsRef = useRef(new Set());
  const inFlightRefreshRef = useRef(new Map());
  const loadSeqRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      loadSeqRef.current += 1;
    };
  }, []);

  const clearDraft = () => {
    refreshedPhotoRefsRef.current.clear();
    inFlightRefreshRef.current.clear();
    setResumeData((prev) => ({ ...prev, id: null }));
  };

  /**
   * Controlled, single-retry signed-URL refresh for Storage-backed profile photos.
   * - Only runs for `storage:resume-photos/...` refs (never legacy Base64/HTTPS).
   * - Attempts at most once per ref per failure cycle and deduplicates concurrent calls.
   * - Guards against overwriting a newer selection or explicit removal.
   * - On failure, clears display `profilePhoto` while preserving `profilePhotoRef`.
   */
  const refreshPhotoUrl = useCallback(async (photoRef) => {
    if (!isStoragePhotoRef(photoRef)) return null;
    if (inFlightRefreshRef.current.has(photoRef)) {
      return inFlightRefreshRef.current.get(photoRef);
    }
    if (refreshedPhotoRefsRef.current.has(photoRef)) {
      return null;
    }

    refreshedPhotoRefsRef.current.add(photoRef);

    const promise = (async () => {
      try {
        const res = await refreshProfilePhotoUrl(photoRef);
        const nextUrl = typeof res?.profile_photo_url === "string" ? res.profile_photo_url : "";
        setResumeData((prev) => {
          if (prev.profilePhotoRef !== photoRef) return prev;
          return { ...prev, profilePhoto: nextUrl };
        });
        return nextUrl || null;
      } catch {
        setResumeData((prev) => {
          if (prev.profilePhotoRef !== photoRef) return prev;
          return { ...prev, profilePhoto: "" };
        });
        return null;
      } finally {
        inFlightRefreshRef.current.delete(photoRef);
      }
    })();

    inFlightRefreshRef.current.set(photoRef, promise);
    return promise;
  }, []);

  /**
   * Reset the per-cycle retry guard once a Storage-backed photo loads successfully,
   * so a later expiration in the same editor session can trigger a fresh signed URL.
   */
  const markPhotoLoaded = useCallback((photoRef) => {
    if (isStoragePhotoRef(photoRef)) {
      refreshedPhotoRefsRef.current.delete(photoRef);
    }
  }, []);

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
  const loadResumeById = useCallback(async (resumeId, { throwOnError = false } = {}) => {
    const seq = ++loadSeqRef.current;
    if (isMountedRef.current) {
      setLoading(true);
    }
    try {
      const data = await getResumeById(resumeId);
      if (!isMountedRef.current || seq !== loadSeqRef.current) {
        return null;
      }
      if (!data) {
        setLoading(false);
        if (throwOnError) {
          throw createResumeNotFoundError();
        }
        return null;
      }

      const normalized = rowToResumeData(data);
      refreshedPhotoRefsRef.current.clear();
      inFlightRefreshRef.current.clear();
      setResumeData(normalized);
      setLoading(false);
      return normalized;
    } catch (error) {
      if (isMountedRef.current && seq === loadSeqRef.current) {
        console.error("Failed to load resume:", error);
        setLoading(false);
      }
      if (throwOnError) {
        throw error;
      }
      return null;
    }
  }, []);

  return (
    <ResumeInfoContext.Provider
      value={{
        resumeData, setResumeData,
        inputFields, setInputFields,
        isGenerating, setIsGenerating,
        saveResume, loading,
        loadResumeById, clearDraft,
        refreshPhotoUrl, markPhotoLoaded,
      }}
    >
      {children}
    </ResumeInfoContext.Provider>
  );
};
