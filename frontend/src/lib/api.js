/**
 * Calls our Rust Axum backend under /api/*, attaching the Supabase access token when provided.
 * Never logs tokens, passwords, or resume text.
 */
export async function apiRequest(path, { method = "GET", token = "", body = undefined } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json().catch(() => ({}))
    : await response.text().catch(() => "");

  return { ok: response.ok, status: response.status, data };
}

export function formatDate(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString();
}

/** Converts common technical error strings into friendly student-readable messages. */
export function friendlyError(rawMessage, fallback = "Something went wrong. Please try again.") {
  const msg = String(rawMessage || "").trim();
  if (!msg) return fallback;
  const lower = msg.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password. Please check both and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Your email is not confirmed yet. Confirm it in Supabase Auth or turn off 'Confirm email' for local testing.";
  }
  if (lower.includes("email rate limit exceeded")) {
    return "Too many confirmation emails sent right now. Turn off 'Confirm email' in Supabase Auth -> Email settings for local testing, or wait a while.";
  }
  if (lower.includes("already registered") || lower.includes("user already exists")) {
    return "An account with this email already exists. Try logging in instead.";
  }
  if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
    return "Could not reach the server. Make sure the backend is running and try again.";
  }
  if (lower.includes("database is not connected")) {
    return "The database isn't connected yet. Check your Session pooler DATABASE_URL in backend/.env and restart the server.";
  }
  return msg;
}
