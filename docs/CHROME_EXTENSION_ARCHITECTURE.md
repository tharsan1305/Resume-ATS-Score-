# Chrome Extension Architecture (Future Manifest V3 Companion)

> **Status:** Architecture & Design Specification (not yet packaged).  
> **Backend Integration Target:** `POST /api/applications/import` (`import_method: "extension"`).

## 1. Core Privacy & Security Principles

1. **Least-Privilege Permissions (`activeTab` only):**
   - The extension **must not** request `<all_urls>`, `cookies`, `webRequest`, `history`, or background scraping permissions.
   - It only activates when the student explicitly clicks the extension toolbar icon on a job posting tab.
2. **User-Visible DOM Extraction Only:**
   - The content script only reads publicly rendered, user-visible DOM elements on the active tab (JSON-LD `JobPosting` script blocks, OpenGraph meta tags, `document.title`, and visible job description text).
   - It **never** reads cookies, `localStorage`/`sessionStorage` tokens, hidden credential fields, or authenticated portal APIs on the user's behalf.
   - It **never** bypasses CAPTCHAs, login gates, or anti-bot protections.
3. **Zero Passwords or Stored Session Hijacking:**
   - The extension never asks for or stores job portal passwords or email credentials.
   - Authentication to the ATS Resume Checker backend uses a standard user-initiated Supabase OAuth/session handoff (or short-lived user-approved token), never scraping third-party sessions.
4. **Mandatory Student Review Before Saving:**
   - Extracted fields (`company`, `role`, `external_job_id`, `source_platform`, `location`, `job_description`, `job_posting_url`) are shown in an editable **Review & Confirm** modal/popup.
   - Nothing is saved to `public.job_applications` until the student clicks **Save to Tracker**, which sends `POST /api/applications/import` with `method: "extension"` and `save: true`.
   - External applications are always saved with `application_submitted: false` unless the student explicitly confirms submission via `POST /api/applications/{id}/confirm`.

## 2. Manifest V3 Structure (Planned)

```json
{
  "manifest_version": 3,
  "name": "ATS Resume Checker — Job Saver",
  "version": "1.0.0",
  "permissions": ["activeTab", "scripting"],
  "action": {
    "default_popup": "popup.html"
  }
}
```

## 3. Data Flow

```text
[Student clicks Extension Icon on Job Tab]
   │
   ▼
[Injected Content Script reads visible DOM / JSON-LD]
   │  (no cookies, no passwords, no background polling)
   ▼
[Extension Popup shows Editable Review Form]
   │  (Student verifies Company, Role, Location, JD)
   ▼
[POST /api/applications/import]
   │  { method: "extension", save: true, ...fields }
   ▼
[Backend checks duplicates & saves with status = "Saved"]
```
