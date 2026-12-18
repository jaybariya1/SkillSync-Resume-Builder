import React, { useContext, useEffect, useId, useRef, useState } from "react";
import { ResumeInfoContext } from "../../../context/ResumeInfoContext";
import { TEMPLATES } from "../templates";
import { uploadProfilePhoto } from "../../../services/resumeApi";
import { isStoragePhotoRef } from "../../../lib/resumeSchema";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import {
  User,
  Github,
  Trash,
  Camera,
  Lock,
  X,
  Upload,
} from "lucide-react";

const ALLOWED_PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const PHOTO_AUTH_ERROR_CODES = new Set([
  "AUTH_REQUIRED",
  "AUTH_SESSION_ERROR",
  "AUTH_EXPIRED",
  "AUTH_INVALID_TOKEN",
  "AUTH_MISSING_HEADER",
  "AUTH_MALFORMED_HEADER",
  "AUTH_MISSING_TOKEN",
  "AUTH_VERIFICATION_FAILED",
]);

const PHOTO_UPLOAD_ERROR_MESSAGES = {
  PHOTO_UPLOAD_RATE_LIMIT_EXCEEDED: "Too many photo uploads. Please wait a few minutes and try again.",
  RATE_LIMIT_EXCEEDED: "Too many photo uploads. Please wait a few minutes and try again.",
  PHOTO_TOO_LARGE: "Photo must be smaller than 2 MB.",
  PAYLOAD_TOO_LARGE: "Photo must be smaller than 2 MB.",
  PHOTO_INVALID_TYPE: "Please select a valid PNG, JPEG, or WebP image.",
  INVALID_PHOTO_SIGNATURE: "Please select a valid PNG, JPEG, or WebP image.",
  PHOTO_EMPTY: "Please select a valid image file to upload.",
  PHOTO_MISSING: "Please select a valid image file to upload.",
  INVALID_UPLOAD: "Please select a valid image file to upload.",
  FORBIDDEN: "You do not have permission to upload this photo.",
  NETWORK_ERROR: "Unable to reach the server. Please check your connection and try again.",
};

function getSafePhotoUploadError(err) {
  const code = typeof err?.code === "string" ? err.code : "";
  const status = typeof err?.status === "number" ? err.status : 0;

  if (status === 401 || PHOTO_AUTH_ERROR_CODES.has(code)) {
    return "Your session has expired. Please sign in again.";
  }

  if (Object.prototype.hasOwnProperty.call(PHOTO_UPLOAD_ERROR_MESSAGES, code)) {
    return PHOTO_UPLOAD_ERROR_MESSAGES[code];
  }

  if (status === 429) {
    return "Too many photo uploads. Please wait a few minutes and try again.";
  }
  if (status === 413) {
    return "Photo must be smaller than 2 MB.";
  }
  if (status === 415) {
    return "Please select a valid PNG, JPEG, or WebP image.";
  }

  return "Failed to upload photo. Please try again.";
}

const PersonalInfoStep = () => {
  const { resumeData, setResumeData, inputFields, setInputFields, refreshPhotoUrl, markPhotoLoaded } =
    useContext(ResumeInfoContext);

  const idPrefix = useId();
  const fieldId = (name) => `${idPrefix}-${name}`;

  const fileInputRef = useRef(null);
  const uploadSeqRef = useRef(0);
  const isMountedRef = useRef(true);
  const [photoError, setPhotoError] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const hasLinkedin = typeof resumeData?.linkedin === "string" && resumeData.linkedin.trim().length > 0;
  const hasGithub = typeof resumeData?.github === "string" && resumeData.github.trim().length > 0;
  const showLinkedin = Boolean(inputFields?.linkedin || hasLinkedin);
  const showGithub = Boolean(inputFields?.github || hasGithub);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Ensure loaded LinkedIn/GitHub values remain visible in edit mode without overwriting data
  useEffect(() => {
    if (typeof setInputFields !== "function") return;
    if ((hasLinkedin && !inputFields?.linkedin) || (hasGithub && !inputFields?.github)) {
      setInputFields((prev) => ({
        ...prev,
        ...(hasLinkedin ? { linkedin: true } : {}),
        ...(hasGithub ? { github: true } : {}),
      }));
    }
  }, [hasLinkedin, hasGithub, inputFields?.linkedin, inputFields?.github, setInputFields]);

  // ─── Derive whether the selected template supports photos ──────────────────
  const templateId = resumeData.templateId || "modern";
  const templateMeta = TEMPLATES[templateId];
  const supportsPhoto = templateMeta?.supportsPhoto ?? false;

  // ─── Helpers ───────────────────────────────────────────────────────────────
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setResumeData((prev) => ({ ...prev, [name]: value }));
  };

  const showOptionalField = (field) => {
    setInputFields?.((prev) => ({ ...prev, [field]: true }));
  };

  const removeOptionalField = (field) => {
    setInputFields?.((prev) => ({ ...prev, [field]: false }));
    setResumeData((prev) => ({ ...prev, [field]: "" }));
  };

  // ─── Photo upload (multipart to Express -> private Supabase Storage) ──────
  const handlePhotoChange = async (e) => {
    setPhotoError("");
    const file = e.target.files?.[0];
    // Reset input immediately so selecting the same file again fires onChange
    e.target.value = "";
    if (!file || uploadingPhoto) return;

    // Validate exact supported MIME types
    const mimeType = (file.type || "").toLowerCase();
    if (!ALLOWED_PHOTO_TYPES.has(mimeType)) {
      setPhotoError("Please select a PNG, JPEG, or WebP image.");
      return;
    }
    // Validate size — 2 MB limit matching backend and Storage bucket
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError("Photo must be smaller than 2 MB.");
      return;
    }

    const seq = ++uploadSeqRef.current;
    setUploadingPhoto(true);
    try {
      const res = await uploadProfilePhoto(file);
      if (!isMountedRef.current || seq !== uploadSeqRef.current) return;

      const persistentRef = typeof res?.profile_photo === "string" ? res.profile_photo : "";
      if (!persistentRef) {
        setPhotoError("Upload succeeded but did not return a valid photo reference.");
        return;
      }

      const displayUrl = typeof res?.profile_photo_url === "string" ? res.profile_photo_url : "";
      setResumeData((prev) => ({
        ...prev,
        profilePhotoRef: persistentRef,
        profilePhoto: displayUrl,
        showPhoto: true,
      }));
    } catch (err) {
      if (!isMountedRef.current || seq !== uploadSeqRef.current) return;
      setPhotoError(getSafePhotoUploadError(err));
    } finally {
      if (isMountedRef.current && seq === uploadSeqRef.current) {
        setUploadingPhoto(false);
      }
    }
  };

  const handleRemovePhoto = () => {
    // Invalidate any in-flight upload so an older response cannot overwrite removal
    uploadSeqRef.current += 1;
    setUploadingPhoto(false);
    setPhotoError("");
    setResumeData((prev) => ({
      ...prev,
      profilePhoto: "",
      profilePhotoRef: "",
    }));
  };

  const handlePhotoImgError = () => {
    const ref = resumeData.profilePhotoRef;
    if (isStoragePhotoRef(ref) && typeof refreshPhotoUrl === "function") {
      refreshPhotoUrl(ref);
    }
  };

  const handlePhotoImgLoad = () => {
    const ref = resumeData.profilePhotoRef;
    if (isStoragePhotoRef(ref) && typeof markPhotoLoaded === "function") {
      markPhotoLoaded(ref);
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">

      {/* ── PROFILE PHOTO ────────────────────────────────────────────────── */}
      <div>
        {supportsPhoto ? (
          <Label htmlFor={fieldId("profilePhoto")} className="mb-2 block">
            Profile Photo
          </Label>
        ) : (
          <p className="mb-2 block font-sans text-sm leading-none font-medium text-foreground">
            Profile Photo
          </p>
        )}

        {supportsPhoto ? (
          /* Supported — show uploader */
          <div className="flex items-center gap-5">
            {/* Preview / placeholder circle */}
            <div
              className={`relative flex-shrink-0 w-20 h-20 rounded-full border-2 border-dashed border-border overflow-hidden bg-muted flex items-center justify-center transition-colors ${
                uploadingPhoto ? "opacity-60 cursor-wait" : "cursor-pointer hover:border-primary"
              }`}
              onClick={() => !uploadingPhoto && fileInputRef.current?.click()}
              title={uploadingPhoto ? "Uploading photo..." : "Click to upload photo"}
            >
              {resumeData.profilePhoto ? (
                <img
                  src={resumeData.profilePhoto}
                  alt="Profile preview"
                  className="w-full h-full object-cover"
                  onLoad={handlePhotoImgLoad}
                  onError={handlePhotoImgError}
                />
              ) : (
                <User className="w-8 h-8 text-muted-foreground/50" aria-hidden="true" />
              )}
              {/* Hover overlay */}
              <div className="absolute inset-0 bg-black/30 opacity-0 hover:opacity-100 flex items-center justify-center rounded-full transition-opacity">
                <Camera className="w-5 h-5 text-white" aria-hidden="true" />
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingPhoto}
                className="flex items-center gap-2 text-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                {uploadingPhoto
                  ? "Uploading…"
                  : resumeData.profilePhoto || resumeData.profilePhotoRef
                    ? "Change Photo"
                    : "Upload Photo"}
              </Button>

              {(resumeData.profilePhoto || resumeData.profilePhotoRef) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="flex items-center gap-2 text-sm text-destructive hover:text-destructive hover:bg-destructive-soft"
                  onClick={handleRemovePhoto}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  Remove Photo
                </Button>
              )}

              <p className="text-xs text-muted-foreground">JPG, PNG or WebP · max 2 MB</p>
              {photoError && (
                <p role="alert" className="text-xs text-destructive">
                  {photoError}
                </p>
              )}
            </div>

            {/* Hidden file input */}
            <input
              id={fieldId("profilePhoto")}
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={uploadingPhoto}
              className="hidden"
              onChange={handlePhotoChange}
            />
          </div>
        ) : (
          /* Not supported — locked state */
          <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-muted border border-border select-none">
            <div className="w-10 h-10 rounded-full bg-secondary flex items-center justify-center flex-shrink-0">
              <Lock className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground-secondary">
                Photo upload not available
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                The <span className="font-semibold">{templateMeta?.name ?? "selected"}</span> template doesn't support a profile photo.
                Switch to <span className="font-semibold">Executive</span> or <span className="font-semibold">Elegant</span> to enable this feature.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ── BASIC INFORMATION ────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <Label htmlFor={fieldId("firstName")}>First Name</Label>
          <Input
            id={fieldId("firstName")}
            name="firstName"
            className="my-2"
            value={resumeData.firstName || ""}
            onChange={handleInputChange}
            placeholder="John"
          />
        </div>
        <div>
          <Label htmlFor={fieldId("lastName")}>Last Name</Label>
          <Input
            id={fieldId("lastName")}
            name="lastName"
            className="my-2"
            value={resumeData?.lastName || ""}
            onChange={handleInputChange}
            placeholder="Doe"
          />
        </div>
        <div>
          <Label htmlFor={fieldId("phone")}>Phone</Label>
          <Input
            id={fieldId("phone")}
            name="phone"
            className="my-2"
            value={resumeData?.phone || ""}
            onChange={handleInputChange}
            placeholder="(555) 123-4567"
          />
        </div>
        <div>
          <Label htmlFor={fieldId("email")}>Email</Label>
          <Input
            id={fieldId("email")}
            name="email"
            className="my-2"
            type="email"
            value={resumeData?.email || ""}
            onChange={handleInputChange}
            placeholder="john@example.com"
          />
        </div>
        <div>
          <Label htmlFor={fieldId("city")}>City</Label>
          <Input
            id={fieldId("city")}
            name="city"
            className="my-2"
            value={resumeData?.city || ""}
            onChange={handleInputChange}
            placeholder="New York"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <Label htmlFor={fieldId("country")}>Country</Label>
            <Input
              id={fieldId("country")}
              name="country"
              className="my-2"
              value={resumeData?.country || ""}
              onChange={handleInputChange}
              placeholder="USA"
            />
          </div>
          <div>
            <Label htmlFor={fieldId("pinCode")}>Pin Code</Label>
            <Input
              id={fieldId("pinCode")}
              name="pinCode"
              className="my-2"
              value={resumeData?.pinCode || ""}
              onChange={handleInputChange}
              placeholder="10001"
            />
          </div>
        </div>
      </div>

      {/* ── JOB PROFESSION ───────────────────────────────────────────────── */}
      <div>
        <Label htmlFor={fieldId("role")}>Job Profession</Label>
        <Input
          id={fieldId("role")}
          name="role"
          className="my-2"
          value={resumeData?.role || ""}
          onChange={handleInputChange}
          placeholder="Web Developer"
        />
      </div>

      {/* ── PROFESSIONAL LINKS ───────────────────────────────────────────── */}
      {(showLinkedin || showGithub) && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {showLinkedin && (
              <div>
                <Label htmlFor={fieldId("linkedin")} className="flex items-center gap-2">
                  LinkedIn
                </Label>
                <div className="flex items-center relative">
                  <Input
                    id={fieldId("linkedin")}
                    name="linkedin"
                    className="my-2 pr-10"
                    value={resumeData?.linkedin || ""}
                    onChange={handleInputChange}
                    placeholder="https://linkedin.com/in/yourname"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove LinkedIn"
                    title="Remove LinkedIn"
                    className="absolute right-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive-soft"
                    onClick={() => removeOptionalField("linkedin")}
                  >
                    <Trash className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}

            {showGithub && (
              <div>
                <Label htmlFor={fieldId("github")} className="flex items-center gap-2">
                  <Github className="w-4 h-4" aria-hidden="true" />
                  GitHub Profile
                </Label>
                <div className="flex items-center relative">
                  <Input
                    id={fieldId("github")}
                    name="github"
                    className="my-2 pr-10"
                    value={resumeData?.github || ""}
                    onChange={handleInputChange}
                    placeholder="https://github.com/yourusername"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove GitHub"
                    title="Remove GitHub"
                    className="absolute right-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive-soft"
                    onClick={() => removeOptionalField("github")}
                  >
                    <Trash className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {!(showLinkedin && showGithub) && (
        <p className="text-sm font-medium text-foreground">
          Add additional information to your resume (optional)
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        {!showLinkedin && (
          <Button type="button" variant="outline" name="linkedin" onClick={() => showOptionalField("linkedin")}>
            LinkedIn +
          </Button>
        )}
        {!showGithub && (
          <Button type="button" variant="outline" name="github" onClick={() => showOptionalField("github")}>
            Github +
          </Button>
        )}
      </div>
    </div>
  );
};

export default PersonalInfoStep;
