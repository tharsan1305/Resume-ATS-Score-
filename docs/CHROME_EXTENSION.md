# Chrome Extension Architecture — ATS Resume Checker

This document outlines the design and architecture for the future-ready Chrome Extension for the ATS Resume Checker platform.

## 1. Objectives & Principles

- **User-Centric & Transparent:** The extension only extracts job posting data when the student explicitly clicks "Import to My ATS".
- **Privacy First:** Never captures passwords, session cookies, private API tokens, or hidden personal metadata.
- **Explicit Approval:** Displays a preview popup where the user reviews and approves extracted fields (Company, Role, Location, Description, URL) before sending them to the backend API (`POST /api/jobs/import`).

---

## 2. Extension Structure (`extension/`)

```text
extension/
  manifest.json         # Manifest V3 configuration
  popup.html            # Extension popup UI (Login status & Import button)
  popup.js              # Popup logic & API communication
  content.js            # Page parser for LinkedIn, Indeed, Greenhouse, Lever, etc.
  background.js         # Background service worker (token storage & API sync)
  icons/
    icon16.png
    icon48.png
    icon128.png
```

---

## 3. Manifest V3 Configuration (`manifest.json`)

```json
{
  "manifest_version": 3,
  "name": "ATS Resume Checker - Job Importer",
  "version": "1.0.0",
  "description": "Instantly import job postings from LinkedIn, Indeed, Greenhouse, and Lever into your ATS Resume Checker.",
  "permissions": [
    "activeTab",
    "storage",
    "scripting"
  ],
  "host_permissions": [
    "https://*.linkedin.com/*",
    "https://*.indeed.com/*",
    "https://boards.greenhouse.io/*",
    "https://jobs.lever.co/*",
    "http://127.0.0.1:3000/*"
  ],
  "action": {
    "default_popup": "popup.html",
    "default_icon": "icons/icon48.png"
  },
  "background": {
    "service_worker": "background.js"
  }
}
```

---

## 4. Content Script Parser (`content.js`)

Scrapes public DOM elements safely without accessing private user session data:
- **Company Name:** Extracted from meta tags (`og:site_name`) or application header selectors.
- **Job Title:** Extracted from `<h1>` or title tags.
- **Job Description:** Extracted from container divs (e.g., `#job-details`, `.job-description`).
- **Location & Employment Type:** Parsed from metadata sections.

---

## 5. Security & Safety Rules

1. **No Password / Cookie Harvesting:** Content scripts only read public job posting DOM nodes.
2. **Explicit Consent:** Requires student authentication via Supabase JWT token stored securely in `chrome.storage.local`.
3. **API Integrity:** Sends validated payloads to `POST /api/jobs/import` with Bearer authentication.
