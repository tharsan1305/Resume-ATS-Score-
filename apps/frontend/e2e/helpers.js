// Test fixtures: a signed-in session in local storage and an API mock that the tests can extend.
export const TEST_USER = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
const SUPABASE_HOST = "e2e-test.supabase.co";

/** Seeds a valid-looking Supabase session before the app loads. supabase-js reads it from local storage. */
export async function signIn(page) {
  await page.addInitScript(
    ({ user, key }) => {
      const session = {
        access_token: "e2e-access-token",
        refresh_token: "e2e-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: 4102444800,
        user: { id: user.id, email: user.email, aud: "authenticated", role: "authenticated" },
      };
      window.localStorage.setItem(key, JSON.stringify(session));
    },
    { user: TEST_USER, key: `sb-e2e-test-auth-token` }
  );
  await page.route(`https://${SUPABASE_HOST}/**`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  await page.route("**/api/me", (route) => route.fulfill(json(TEST_USER)));
}

export function json(body, status = 200) {
  return { status, contentType: "application/json", body: JSON.stringify(body) };
}

/** Default answers for endpoints a page calls on load. Tests override specific paths with page.route. */
export async function mockDefaults(page) {
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === "/api/me") return route.fulfill(json(TEST_USER));
    if (p === "/api/analyses") return route.fulfill(json({ checks: [], latest_score: null }));
    if (p === "/api/ai/config-status") return route.fulfill(json({ configured: false }));
    if (p === "/api/ai/history") return route.fulfill(json([]));
    if (p === "/api/builder/drafts") return route.fulfill(json([]));
    if (p === "/api/dashboard/overview") {
      return route.fulfill(
        json({
          counts: { total_checks: 0, resumes_created: 0, ai_suggestions_accepted: 0, job_applications_tracked: 0, coach_questions: 0 },
          latest_score: null,
          recent_activity: [],
          recommendations: [],
        })
      );
    }
    return route.fulfill(json([]));
  });
}
