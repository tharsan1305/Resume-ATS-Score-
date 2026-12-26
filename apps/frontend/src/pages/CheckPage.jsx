import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AppShell from "../components/AppShell.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { IconCheck, IconClose, IconUpload } from "../components/Icons.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { apiRequest, formatDate, friendlyError } from "../lib/api.js";

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusBadgeClass(status) {
  if (status === "completed") return "status-badge status-ok";
  if (status === "failed") return "status-badge status-err";
  if (status === "processing" || status === "uploaded") return "status-badge badge-amber";
  return "status-badge badge-indigo";
}

function formatErrorHint(code, fallback) {
  if (code === "scanned_pdf") {
    return "This PDF looks like a scanned image or image-only PDF. Switch to Paste Resume Text or upload a text-based PDF.";
  }
  if (code === "encrypted_pdf") {
    return "This PDF is password-protected. Export an unlocked PDF or use Paste Resume Text.";
  }
  if (code === "file_too_large") {
    return "File exceeds the 2 MB limit. Compress it or choose a smaller PDF/DOCX.";
  }
  return fallback;
}

export default function CheckPage() {
  const { token, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  // Input mode: "upload" | "paste" (only one input source submitted per analysis)
  const [mode, setMode] = useState("upload");

  const [jobTitle, setJobTitle] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [jobCompany, setJobCompany] = useState("");
  const [jobLocation, setJobLocation] = useState("");
  const [jobUrl, setJobUrl] = useState("");

  // Upload state
  const [dragActive, setDragActive] = useState(false);
  const [selectedFileMeta, setSelectedFileMeta] = useState(null); // { name, size, type }
  const [uploadStage, setUploadStage] = useState("idle"); // idle | uploading | processing | success | error
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadErrorCode, setUploadErrorCode] = useState("");
  const [uploadError, setUploadError] = useState("");

  const [uploadedResume, setUploadedResume] = useState(null); // { id, file_name, file_type, file_size, char_count, stored_in_bucket, extraction_status }
  const [extractedText, setExtractedText] = useState("");
  const [extractedEdited, setExtractedEdited] = useState(false);
  const [quality, setQuality] = useState(null); // { char_count, word_count, line_count, page_count, garbled_char_count, warnings }

  // Paste state
  const [pastedText, setPastedText] = useState("");

  // Submit state
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Optional auto-run AI Resume Coach state
  const [aiStatus, setAiStatus] = useState({ configured: false, model: "", remaining_calls: 0, limit_per_hour: 10 });
  const [runAiAuto, setRunAiAuto] = useState(false);
  const [aiConsent, setAiConsent] = useState(false);

  // Resume management list
  const [resumes, setResumes] = useState([]);
  const [resumesLoading, setResumesLoading] = useState(true);
  const [resumesError, setResumesError] = useState("");
  const [reprocessingId, setReprocessingId] = useState(null);

  // Preview modal
  const [previewResume, setPreviewResume] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null); // { id, file_name, linked_analyses_count }
  const [deleting, setDeleting] = useState(false);

  const loadResumes = useCallback(async () => {
    setResumesLoading(true);
    setResumesError("");
    try {
      const res = await apiRequest("/api/resumes", { token });
      if (res.status === 401) {
        await signOut();
        navigate("/login", { replace: true });
        return;
      }
      if (!res.ok) {
        setResumesError(friendlyError(res.data?.error, "Could not load your uploaded resumes."));
        return;
      }
      setResumes(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setResumesError(friendlyError(err?.message, "Could not reach the server."));
    } finally {
      setResumesLoading(false);
    }
  }, [token, signOut, navigate]);

  useEffect(() => {
    loadResumes();
    apiRequest("/api/ai/status", { token })
      .then((res) => {
        if (res.ok && res.data) {
          setAiStatus(res.data);
          if (res.data.configured && res.data.remaining_calls > 0) {
            setRunAiAuto(true);
          }
        }
      })
      .catch(() => {});
  }, [loadResumes, token]);

  // Close the saved-resume preview with the Escape key
  useEffect(() => {
    if (!previewResume) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setPreviewResume(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewResume]);

  const countWords = (text) => {
    const trimmed = text.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  };
  const resumeWordCount = mode === "upload" ? countWords(extractedText) : countWords(pastedText);
  const resumeReady = resumeWordCount > 0;
  const jdWordCount = countWords(jobDescription);
  const jdReady = jdWordCount >= 40;

  // Opened from Resume Builder ("Check ATS Score"): use that resume's text.
  const location = useLocation();
  const [prefillNote, setPrefillNote] = useState("");
  useEffect(() => {
    const incoming = location.state?.resumeText;
    if (typeof incoming === "string" && incoming.trim()) {
      setMode("paste");
      setPastedText(incoming);
      setPrefillNote(
        `Loaded from Resume Builder: ${location.state.resumeTitle || "your draft"}. Add the job description below, then check.`
      );
      window.history.replaceState({}, "");
    }
    // Runs once on mount; the location state is read only for this handoff.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearUploaded = () => {
    setUploadedResume(null);
    setExtractedText("");
    setExtractedEdited(false);
    setQuality(null);
    setSelectedFileMeta(null);
    setUploadStage("idle");
    setUploadPct(0);
    setUploadError("");
    setUploadErrorCode("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const uploadFile = (file) => {
    setUploadError("");
    setUploadErrorCode("");
    setSubmitError("");
    if (!file) return;

    const lower = file.name.toLowerCase();
    const ext = lower.endsWith(".pdf") ? "PDF" : lower.endsWith(".docx") ? "DOCX" : "Unknown";
    setSelectedFileMeta({
      name: file.name,
      size: file.size,
      type: ext,
    });

    if (lower.endsWith(".doc")) {
      setUploadStage("error");
      setUploadErrorCode("unsupported_format");
      setUploadError("Legacy .doc files are not supported. Save your resume as .docx or .pdf and try again.");
      return;
    }
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      setUploadStage("error");
      setUploadErrorCode("unsupported_format");
      setUploadError("Only PDF (.pdf) and DOCX (.docx) files are allowed.");
      return;
    }
    if (file.size === 0) {
      setUploadStage("error");
      setUploadErrorCode("empty_file");
      setUploadError("The selected file is empty. Please choose a valid PDF or DOCX resume.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadStage("error");
      setUploadErrorCode("file_too_large");
      setUploadError("File is too large. Maximum allowed size is 2 MB.");
      return;
    }

    setMode("upload");
    setUploadStage("uploading");
    setUploadPct(0);
    setUploadedResume(null);
    setExtractedText("");
    setExtractedEdited(false);
    setQuality(null);

    const formData = new FormData();
    formData.append("file", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/resumes/upload");
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        const pct = Math.round((evt.loaded / evt.total) * 100);
        setUploadPct(pct);
        if (pct >= 100) setUploadStage("processing");
      }
    };

    xhr.onload = async () => {
      let body = {};
      try {
        body = JSON.parse(xhr.responseText || "{}");
      } catch {
        body = {};
      }

      if (xhr.status === 401) {
        await signOut();
        navigate("/login", { replace: true });
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const code = body?.code || "";
        const msg = friendlyError(
          body?.error,
          formatErrorHint(code, "Could not upload or extract text from this file.")
        );
        setUploadStage("error");
        setUploadErrorCode(code);
        setUploadError(msg);
        return;
      }

      const r = body.resume || {};
      setUploadedResume({
        id: r.id,
        file_name: r.file_name || file.name,
        file_type: (r.file_type || ext).toUpperCase(),
        file_size: r.file_size ?? file.size,
        char_count: r.char_count ?? (body.extracted_text || "").length,
        stored_in_bucket: Boolean(body.stored_in_bucket),
        extraction_status: r.extraction_status || "completed",
      });
      setExtractedText(body.extracted_text || "");
      setExtractedEdited(false);
      setQuality(body.quality || null);
      setUploadStage("success");
      setUploadPct(100);
      showToast(`Extracted text from ${r.file_name || file.name}.`, "success");
      loadResumes();
    };

    xhr.onerror = () => {
      setUploadStage("error");
      setUploadErrorCode("network_error");
      setUploadError("Network error while uploading your resume. Please check your connection and try again.");
    };

    xhr.send(formData);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) uploadFile(file);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError("");

    const trimmedJob = jobDescription.trim();
    if (!trimmedJob) {
      setSubmitError("Please paste the job description before checking.");
      return;
    }

    let payload;
    if (mode === "upload") {
      const trimmedExtracted = extractedText.trim();
      if (!uploadedResume?.id && !trimmedExtracted) {
        setSubmitError("Please upload a PDF/DOCX resume first, or switch to Paste Resume Text.");
        return;
      }
      if (!trimmedExtracted) {
        setSubmitError("Extracted resume text is empty. Upload another file or switch to Paste Resume Text.");
        return;
      }
      payload =
        uploadedResume?.id && !extractedEdited
          ? {
              resume_id: uploadedResume.id,
              job_title: jobTitle.trim() || "Untitled Job",
              job_description: trimmedJob,
            }
          : {
              file_name: uploadedResume?.file_name || "Uploaded resume (edited)",
              resume_text: trimmedExtracted,
              job_title: jobTitle.trim() || "Untitled Job",
              job_description: trimmedJob,
            };
    } else {
      const trimmedPasted = pastedText.trim();
      if (!trimmedPasted) {
        setSubmitError("Please paste your resume text before checking.");
        return;
      }
      payload = {
        file_name: "Pasted resume",
        resume_text: trimmedPasted,
        job_title: jobTitle.trim() || "Untitled Job",
        job_description: trimmedJob,
      };
    }

    if (runAiAuto && aiStatus.configured && !aiConsent) {
      setSubmitError(
        "Please check the AI disclosure box to send your resume text to the AI model, or uncheck automatic AI review."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest("/api/analyses", {
        method: "POST",
        token,
        body: {
          ...payload,
          job_company: jobCompany.trim(),
          job_location: jobLocation.trim(),
          job_url: jobUrl.trim(),
          run_ai: Boolean(runAiAuto && aiConsent && aiStatus.configured),
          ai_consent: Boolean(aiConsent),
        },
      });

      if (res.status === 401) {
        await signOut();
        navigate("/login", { replace: true });
        return;
      }
      if (!res.ok) {
        setSubmitError(
          friendlyError(res.data?.error, "Could not save your resume check. Please try again.")
        );
        return;
      }

      if (res.data?.ai_auto_status === "completed") {
        showToast(
          `Score saved + ${res.data.ai_auto_count || 0} AI suggestion(s) generated!`,
          "success"
        );
      } else if (res.data?.ai_auto_status === "failed" || res.data?.ai_auto_status === "rate_limited") {
        showToast(
          friendlyError(res.data.ai_auto_error, "Score saved, but AI review could not run."),
          "error"
        );
      } else {
        showToast("Analysis completed and saved!", "success");
      }
      navigate(`/result/${encodeURIComponent(res.data.id)}`);
    } catch (err) {
      setSubmitError(friendlyError(err?.message, "Could not reach the server. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewResume = async (resumeId) => {
    setPreviewLoading(true);
    setPreviewResume({ id: resumeId, file_name: "Loading...", resume_text: "" });
    try {
      const res = await apiRequest(`/api/resumes/${encodeURIComponent(resumeId)}/text`, { token });
      if (res.status === 401) {
        await signOut();
        navigate("/login", { replace: true });
        return;
      }
      if (!res.ok) {
        setPreviewResume(null);
        showToast(friendlyError(res.data?.error, "Could not load resume preview."), "error");
        return;
      }
      setPreviewResume(res.data);
    } catch (err) {
      setPreviewResume(null);
      showToast(friendlyError(err?.message, "Network error loading preview."), "error");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleUseSavedResume = async (item) => {
    setSubmitError("");
    setUploadError("");
    try {
      const res = await apiRequest(`/api/resumes/${encodeURIComponent(item.id)}/text`, { token });
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not load saved resume text."), "error");
        return;
      }
      setMode("upload");
      setUploadedResume({
        id: item.id,
        file_name: item.file_name,
        file_type: (item.file_type || "TEXT").toUpperCase(),
        file_size: item.file_size,
        char_count: item.char_count,
        stored_in_bucket: Boolean(item.stored_in_bucket),
        extraction_status: item.extraction_status,
      });
      setExtractedText(res.data.resume_text || "");
      setExtractedEdited(false);
      setQuality({
        char_count: (res.data.resume_text || "").length,
        word_count: (res.data.resume_text || "").trim().split(/\s+/).filter(Boolean).length,
        line_count: (res.data.resume_text || "").split(/\n/).filter((l) => l.trim()).length,
        page_count: null,
        garbled_char_count: 0,
        warnings: [],
      });
      setUploadStage("success");
      showToast(`Loaded "${item.file_name}" for a new check.`, "success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      showToast(friendlyError(err?.message, "Could not load saved resume."), "error");
    }
  };

  const handleReprocess = async (item) => {
    setReprocessingId(item.id);
    try {
      const res = await apiRequest(`/api/resumes/${encodeURIComponent(item.id)}/reprocess`, {
        method: "POST",
        token,
      });
      if (!res.ok) {
        showToast(
          friendlyError(res.data?.error, "Could not reprocess this resume."),
          "error"
        );
        loadResumes();
        return;
      }
      showToast(`Reprocessed "${item.file_name}" successfully.`, "success");
      loadResumes();
    } catch (err) {
      showToast(friendlyError(err?.message, "Network error while reprocessing."), "error");
    } finally {
      setReprocessingId(null);
    }
  };

  const confirmDeleteResume = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const qs = deleteTarget.linked_analyses_count > 0 ? "?delete_analyses=true" : "";
      const res = await apiRequest(
        `/api/resumes/${encodeURIComponent(deleteTarget.id)}${qs}`,
        { method: "DELETE", token }
      );
      if (res.status === 409) {
        // Refresh modal count in case analyses were created in another tab
        setDeleteTarget({
          ...deleteTarget,
          linked_analyses_count: res.data?.linked_analyses_count ?? 1,
        });
        showToast(
          friendlyError(res.data?.error, "This resume has linked analyses. Confirm again to delete both."),
          "error"
        );
        return;
      }
      if (!res.ok) {
        showToast(friendlyError(res.data?.error, "Could not delete resume."), "error");
        return;
      }

      if (uploadedResume?.id === deleteTarget.id) {
        clearUploaded();
      }
      setDeleteTarget(null);
      showToast("Resume deleted.", "success");
      loadResumes();
    } catch (err) {
      showToast(friendlyError(err?.message, "Network error while deleting."), "error");
    } finally {
      setDeleting(false);
    }
  };

  const busyUploading = uploadStage === "uploading" || uploadStage === "processing";

  return (
    <AppShell>
      <header className="page-head">
        <div>
          <h1>New Resume Check</h1>
          <p className="subtitle">
            Choose one input method: upload a PDF/DOCX resume (max 2 MB) or paste your resume text, then add the job description.
          </p>
        </div>
      </header>

      {/* Mode Switcher */}
      <div className="card" style={{ padding: "0.75rem" }}>
        <div className="mode-tabs" role="tablist" aria-label="Resume input method">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "upload"}
            className={`mode-tab${mode === "upload" ? " active" : ""}`}
            onClick={() => {
              setMode("upload");
              setSubmitError("");
            }}
          >
            1. Upload Resume (PDF / DOCX)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "paste"}
            className={`mode-tab${mode === "paste" ? " active" : ""}`}
            onClick={() => {
              setMode("paste");
              setSubmitError("");
            }}
          >
            2. Paste Resume Text
          </button>
        </div>
      </div>

      {prefillNote && (
        <p className="hint" role="status" style={{ margin: "0.5rem 0 0" }}>
          {prefillNote}
        </p>
      )}

      {/* Main check form */}
      <form onSubmit={handleSubmit}>
        {mode === "upload" ? (
          <section className="card">
            <div className="section-head">
              <h2>Upload Resume (PDF or DOCX, max 2 MB)</h2>
              <span className="status-badge badge-indigo">Private &amp; Validated</span>
            </div>

            <div
              className={`upload-box${dragActive ? " drag-active" : ""}${uploadStage === "error" ? " upload-error" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
            >
              <span className="upload-icon">
                <IconUpload />
              </span>

              {uploadedResume ? (
                <div className="uploaded-info">
                  <div className="uploaded-badges">
                    <span className="status-badge status-ok">
                      <IconCheck size={14} /> Extraction Complete
                    </span>
                    <span className="status-badge badge-indigo">{uploadedResume.file_type}</span>
                    {uploadedResume.file_size != null && (
                      <span className="status-badge badge-amber">
                        {formatBytes(uploadedResume.file_size)}
                      </span>
                    )}
                  </div>
                  <p className="uploaded-filename">{uploadedResume.file_name}</p>
                  <p className="hint" style={{ margin: "0.2rem 0 0" }}>
                    {uploadedResume.stored_in_bucket
                      ? "Original file archived in private Storage bucket (student-resumes)."
                      : "Extracted text saved in database (configure SUPABASE_SERVICE_ROLE_KEY for private raw-file archiving)."}
                  </p>
                  <div className="actions" style={{ justifyContent: "center", marginTop: "0.75rem" }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.docx"
                      className="sr-only"
                      id="replace-resume-input"
                      disabled={busyUploading}
                      onChange={(e) => uploadFile(e.target.files?.[0])}
                    />
                    <label htmlFor="replace-resume-input" className="btn-secondary btn-sm file-btn-label">
                      Replace file
                    </label>
                    <button type="button" className="btn-secondary btn-sm" onClick={clearUploaded}>
                      Remove file
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="subtitle">
                    <strong>Drag &amp; drop</strong> your PDF or DOCX here, or browse from your device.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx"
                    id="resume-file-input"
                    className="sr-only"
                    aria-label="Upload PDF or DOCX resume"
                    disabled={busyUploading}
                    onChange={(e) => uploadFile(e.target.files?.[0])}
                  />
                  <label htmlFor="resume-file-input" className="btn-primary btn-sm file-btn-label">
                    Browse files
                  </label>
                  <span className="hint">
                    Supports text-based PDF and DOCX up to 2 MB. Scanned image-only PDFs are not supported yet (no OCR).
                  </span>
                </>
              )}

              {selectedFileMeta && !uploadedResume && (
                <div className="selected-file-pill">
                  <span>{selectedFileMeta.name}</span>
                  <span>•</span>
                  <span>{selectedFileMeta.type}</span>
                  <span>•</span>
                  <span>{formatBytes(selectedFileMeta.size)}</span>
                </div>
              )}

              {busyUploading && (
                <div className="upload-progress">
                  <div className="bar-track">
                    <div
                      className={`bar-fill ${uploadStage === "processing" ? "fill-teal" : "fill-indigo"}`}
                      style={{ width: `${uploadPct}%` }}
                    />
                  </div>
                  <span className="hint">
                    {uploadStage === "uploading"
                      ? `Uploading resume... ${uploadPct}%`
                      : "Validating file & extracting text..."}
                  </span>
                </div>
              )}
            </div>

            {uploadStage === "error" && uploadError && (
              <div className="alert alert-error" role="alert" style={{ marginTop: "1rem" }}>
                <strong>Upload failed:</strong> {uploadError}
                {(uploadErrorCode === "scanned_pdf" || uploadErrorCode === "encrypted_pdf") && (
                  <div style={{ marginTop: "0.5rem" }}>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => setMode("paste")}
                    >
                      Switch to Paste Resume Text
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Extraction quality summary + review preview */}
            {uploadedResume && (
              <div className="extraction-preview">
                <div className="section-head" style={{ marginTop: "1.25rem", marginBottom: "0.5rem" }}>
                  <h3>Review Extracted Resume Text</h3>
                  <span className="hint">
                    {quality
                      ? `${quality.word_count} words • ${quality.char_count} chars • ${quality.line_count} lines${
                          quality.page_count ? ` • ${quality.page_count} page${quality.page_count === 1 ? "" : "s"}` : ""
                        }`
                      : `${extractedText.length} chars`}
                  </span>
                </div>

                {quality?.warnings?.length > 0 && (
                  <div className="alert alert-warn" role="status" style={{ marginBottom: "0.75rem" }}>
                    {quality.warnings.map((w, idx) => (
                      <div key={idx}>{w}</div>
                    ))}
                  </div>
                )}

                <div className="field">
                  <textarea
                    id="extracted-resume-text"
                    rows={10}
                    aria-label="Extracted resume text preview"
                    value={extractedText}
                    onChange={(e) => {
                      setExtractedText(e.target.value);
                      setExtractedEdited(true);
                    }}
                  />
                  <span className="hint">
                    {extractedEdited
                      ? "You edited the extracted text — your edited version will be analyzed and saved."
                      : "Check that headings, bullet points, and technical skills (C++, C#, .NET, Node.js, CI/CD) look accurate before scoring."}
                  </span>
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className="card">
            <div className="section-head">
              <h2>Paste Resume Text</h2>
              <span className="status-badge badge-teal">Direct Input</span>
            </div>
            <div className="field">
              <label htmlFor="resume-text-paste">Resume Text</label>
              <textarea
                id="resume-text-paste"
                rows={12}
                placeholder="Paste your plain resume text here (max 50,000 characters)..."
                maxLength={50000}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
              />
              <span className="hint">
                {pastedText.length.toLocaleString()} / 50,000 characters • {resumeWordCount} words
                {resumeReady && resumeWordCount < 150
                  ? " • Looks short: include all your sections (education, skills, projects, experience)."
                  : ""}
              </span>
            </div>
          </section>
        )}

        {/* Job description & submit */}
        <section className="card">
          <div className="section-head">
            <h2>Target Job Details</h2>
            <span className="status-badge badge-indigo">
              Source: {mode === "upload" ? "Uploaded Resume" : "Pasted Text"}
            </span>
          </div>

          <div className="field form-spacing">
            <label htmlFor="job-title">Job Title</label>
            <input
              id="job-title"
              type="text"
              maxLength={120}
              placeholder="e.g., Backend Developer Intern"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
            />
          </div>

          <div className="input-grid form-spacing">
            <div className="field">
              <label htmlFor="job-company">Target Company (optional)</label>
              <input
                id="job-company"
                type="text"
                maxLength={120}
                placeholder="e.g., Amazon"
                value={jobCompany}
                onChange={(e) => setJobCompany(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="job-location">Job Location (optional)</label>
              <input
                id="job-location"
                type="text"
                maxLength={120}
                placeholder="e.g., Bengaluru, India (Remote)"
                value={jobLocation}
                onChange={(e) => setJobLocation(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="job-url">Job URL (optional)</label>
              <input
                id="job-url"
                type="url"
                maxLength={2048}
                placeholder="https://..."
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="job-description">Job Description</label>
            <textarea
              id="job-description"
              rows={9}
              placeholder="Paste the full job posting here: role summary, responsibilities, and requirements (max 50,000 characters)..."
              maxLength={50000}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
            />
            <span className="hint">
              {jobDescription.length.toLocaleString()} / 50,000 characters • {jdWordCount} words
              {jdWordCount > 0 && !jdReady
                ? " • Short posting: paste the full description for a more accurate score."
                : ""}
            </span>
          </div>

          {/* Optional AI Model Auto-Check */}
          <div className="field" style={{ marginTop: "0.75rem" }}>
            <div className="section-head" style={{ marginBottom: "0.35rem" }}>
              <label className="consent-row" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={runAiAuto}
                  disabled={!aiStatus.configured || aiStatus.remaining_calls <= 0}
                  onChange={(e) => {
                    setRunAiAuto(e.target.checked);
                    if (!e.target.checked) setAiConsent(false);
                  }}
                />
                <span>
                  <strong>Also run AI Resume Coach automatically</strong> (generates Before/After suggestions right after scoring)
                </span>
              </label>
              <span className={`status-badge ${aiStatus.configured ? "status-ok" : "status-checking"}`}>
                {aiStatus.configured
                  ? `AI ready${aiStatus.model ? ` • ${aiStatus.model}` : ""} (${aiStatus.remaining_calls}/${aiStatus.limit_per_hour} left)`
                  : "AI not configured"}
              </span>
            </div>

            {runAiAuto && aiStatus.configured && (
              <label className="consent-row" style={{ marginTop: "0.35rem" }}>
                <input
                  type="checkbox"
                  checked={aiConsent}
                  onChange={(e) => setAiConsent(e.target.checked)}
                />
                <span className="hint">
                  I agree to send my resume and job description text to the configured external AI service (never logged; never invents skills or guarantees passing an ATS).
                </span>
              </label>
            )}
          </div>

          <div className="hint" aria-live="polite" style={{ marginTop: "0.75rem" }}>
            <strong>Before you check:</strong>
            <ul style={{ margin: "0.3rem 0 0", paddingLeft: "1.2rem" }}>
              <li>
                {resumeReady ? "✓" : "○"} Resume text {resumeReady ? `ready (${resumeWordCount} words)` : "still missing: upload a file or paste your resume"}
              </li>
              <li>
                {jdReady ? "✓" : "○"} Job description {jdReady ? "ready" : "needs the full posting (about 40+ words)"}
              </li>
              <li>○ Job title is optional but helps you find this check later</li>
            </ul>
          </div>

          {submitError && (
            <div className="alert alert-error" role="alert" style={{ marginTop: "0.75rem" }}>
              {submitError}
            </div>
          )}

          <div className="actions">
            <button type="submit" className="btn-primary btn-lg" disabled={submitting || busyUploading}>
              {submitting
                ? runAiAuto && aiConsent && aiStatus.configured
                  ? "Scoring & running AI check..."
                  : "Scoring & saving..."
                : "Check Resume"}
            </button>
            <span className="hint">
              Scores are deterministic estimates only. Both upload and paste use the same ATS engine. Resume contents are never logged.
            </span>
          </div>
        </section>
      </form>

      {/* Saved Resumes Management */}
      <section className="card">
        <div className="section-head">
          <h2>My Uploaded Resumes</h2>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={loadResumes}
            disabled={resumesLoading}
          >
            {resumesLoading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {resumesError && (
          <div className="alert alert-error" role="alert">
            {resumesError}
          </div>
        )}

        {resumesLoading ? (
          <div className="skeleton-list">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        ) : resumes.length === 0 ? (
          <div className="empty-state">
            <p className="subtitle">No saved resumes yet. Upload a PDF/DOCX or run a check above.</p>
          </div>
        ) : (
          <div className="checks-list">
            {resumes.map((item) => (
              <div key={item.id} className="check-row">
                <div className="check-info">
                  <div className="resume-row-title">
                    <span className="check-title">{item.file_name}</span>
                    <span className={statusBadgeClass(item.extraction_status)}>
                      {item.extraction_status}
                    </span>
                    {item.file_type && (
                      <span className="status-badge badge-indigo">
                        {item.file_type.toUpperCase()}
                      </span>
                    )}
                  </div>
                  <span className="check-meta">
                    {formatDate(item.created_at)}
                    {item.file_size != null ? ` • ${formatBytes(item.file_size)}` : ""}
                    {` • ${item.char_count} chars`}
                    {item.stored_in_bucket ? " • Private bucket" : " • DB text"}
                    {item.linked_analyses_count > 0
                      ? ` • ${item.linked_analyses_count} linked check${item.linked_analyses_count === 1 ? "" : "s"}`
                      : ""}
                  </span>
                </div>

                <div className="check-right">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => handlePreviewResume(item.id)}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={item.extraction_status !== "completed" || item.char_count === 0}
                    onClick={() => handleUseSavedResume(item)}
                  >
                    Use for Check
                  </button>
                  {item.stored_in_bucket && (
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={reprocessingId === item.id}
                      onClick={() => handleReprocess(item)}
                    >
                      {reprocessingId === item.id ? "Reprocessing..." : "Reprocess"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-danger-outline btn-sm"
                    onClick={() =>
                      setDeleteTarget({
                        id: item.id,
                        file_name: item.file_name,
                        linked_analyses_count: item.linked_analyses_count || 0,
                      })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Extracted text preview modal */}
      {previewResume && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-modal-title"
          onClick={() => setPreviewResume(null)}
        >
          <div
            className="modal-card card modal-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-head">
              <h2 id="preview-modal-title">{previewResume.file_name}</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close preview"
                onClick={() => setPreviewResume(null)}
              >
                <IconClose size={20} />
              </button>
            </div>
            {previewLoading ? (
              <div className="skeleton skeleton-box" />
            ) : (
              <>
                <p className="hint" style={{ marginBottom: "0.5rem" }}>
                  Status: {previewResume.extraction_status} • {previewResume.char_count} characters
                  {previewResume.stored_in_bucket ? " • Archived in private Storage" : ""}
                </p>
                <pre className="resume-preview-pre">
                  {previewResume.resume_text || "(No extracted text available.)"}
                </pre>
              </>
            )}
          </div>
        </div>
      )}

      {/* Safe delete confirmation modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Resume?"
        message={
          deleteTarget?.linked_analyses_count > 0
            ? `"${deleteTarget.file_name}" is linked to ${deleteTarget.linked_analyses_count} saved ATS check${
                deleteTarget.linked_analyses_count === 1 ? "" : "s"
              }. Deleting it will also permanently delete those saved analyses and any private Storage copy.`
            : `Permanently delete "${deleteTarget?.file_name}" and any private Storage copy? This cannot be undone.`
        }
        confirmLabel={
          deleteTarget?.linked_analyses_count > 0 ? "Delete Resume & Linked Checks" : "Delete Resume"
        }
        busy={deleting}
        onConfirm={confirmDeleteResume}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
