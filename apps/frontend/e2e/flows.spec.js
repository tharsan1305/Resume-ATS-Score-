import { expect, test } from "@playwright/test";
import { json, mockDefaults, signIn } from "./helpers.js";

const SAMPLE_RESUME =
  "Jane Student. Skills: Node.js, SQL, Git. Project: built a campus booking API with Express and PostgreSQL, tested with Jest.";

test("signed-out visitors are sent to the login page", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill(json({ error: "unauthorized" }, 401)));
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

test("dashboard shows real counts and next steps from the overview", async ({ page }) => {
  await signIn(page);
  await mockDefaults(page);
  await page.route("**/api/dashboard/overview", (route) =>
    route.fulfill(
      json({
        counts: { total_checks: 3, resumes_created: 1, ai_suggestions_accepted: 0, job_applications_tracked: 2, coach_questions: 4 },
        latest_score: 55,
        recent_activity: [],
        recommendations: [{ kind: "score", text: "Your latest score is 55/100. Open the AI Coach for step-by-step improvements.", href: "/coach" }],
      })
    )
  );
  await page.goto("/dashboard");
  const overview = page.getByLabel("Your progress");
  await expect(overview).toBeVisible();
  await expect(overview.getByText("Resume checks")).toBeVisible();
  await expect(overview.locator(".stat-value").first()).toHaveText("3");
  await expect(page.getByRole("link", { name: /Your latest score is 55\/100/ })).toHaveAttribute("href", "/coach");
});

test("a pasted check is saved with company details and opens its report", async ({ page }) => {
  await signIn(page);
  await mockDefaults(page);

  let submitted = null;
  await page.route("**/api/analyses", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    submitted = route.request().postDataJSON();
    return route.fulfill(json({ id: "a1", score: 72 }, 201));
  });
  await page.route("**/api/analyses/a1", (route) =>
    route.fulfill(
      json({
        id: "a1",
        resume_id: "r1",
        file_name: "pasted-resume.txt",
        job_title: "Backend Intern",
        job_company: "Acme",
        job_location: "Remote",
        job_url: "https://example.com/jobs/1",
        job_description: "Backend internship: Node.js, SQL, REST APIs.",
        resume_text: SAMPLE_RESUME,
        score: 72,
        created_at: "2026-01-01T00:00:00Z",
        missing_keywords: [],
        matched_keywords: ["Node.js", "SQL"],
        missing_sections: [],
        suggestions: [],
        breakdown: null,
      })
    )
  );

  await page.goto("/check");
  await page.getByRole("tab", { name: /paste/i }).click();
  await page.locator("#resume-text-paste").fill(SAMPLE_RESUME);
  await page.locator("#job-title").fill("Backend Intern");
  await page.locator("#job-description").fill("Backend internship: Node.js, SQL, REST APIs.");
  await page.locator("#job-company").fill("Acme");
  await page.locator("#job-location").fill("Remote");
  await page.locator("#job-url").fill("https://example.com/jobs/1");
  await page.getByRole("button", { name: "Check Resume" }).click();

  await expect(page).toHaveURL(/\/result\/a1$/);
  expect(submitted.job_company).toBe("Acme");
  expect(submitted.job_location).toBe("Remote");
  expect(submitted.job_url).toBe("https://example.com/jobs/1");
  await expect(page.getByRole("link", { name: "Improve with AI Coach" })).toHaveAttribute("href", "/coach?analysis=a1");
});

test("a builder draft saves its content and gains a custom section", async ({ page }) => {
  await signIn(page);
  await mockDefaults(page);

  let saved = null;
  await page.route("**/api/builder/drafts", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    saved = route.request().postDataJSON();
    return route.fulfill(json({ id: "d1", title: saved.title, template: saved.template, content: saved.content, updated_at: new Date().toISOString() }, 201));
  });

  await page.goto("/builder");
  await page.locator("#rb-title").fill("E2E Resume");
  await page.locator("#rb-name").fill("Test Student");
  await page.getByRole("button", { name: "Save Draft" }).click();
  await expect.poll(() => saved?.content?.full_name).toBe("Test Student");
  expect(saved.title).toBe("E2E Resume");

  await page.getByLabel("New custom section title").fill("Achievements");
  await page.getByRole("button", { name: "Add custom section" }).click();
  await expect(page.getByText("Achievements", { exact: true }).first()).toBeVisible();
});

test("a coach question is answered with its knowledge sources", async ({ page }) => {
  await signIn(page);
  await mockDefaults(page);
  await page.route("**/api/analyses", (route) =>
    route.fulfill(
      json({
        checks: [{ id: "a1", file_name: "resume.pdf", job_title: "Backend Intern", job_company: "Acme", score: 72, created_at: "2026-01-01T00:00:00Z" }],
        latest_score: 72,
      })
    )
  );
  await page.route("**/api/analyses/a1", (route) =>
    route.fulfill(
      json({
        id: "a1",
        resume_id: "r1",
        file_name: "resume.pdf",
        job_title: "Backend Intern",
        job_description: "Backend internship.",
        resume_text: SAMPLE_RESUME,
        score: 72,
        created_at: "2026-01-01T00:00:00Z",
        missing_keywords: ["Docker"],
        matched_keywords: ["Node.js"],
        missing_sections: [],
        suggestions: [],
        breakdown: null,
      })
    )
  );
  await page.route("**/api/coach/messages**", (route) => route.fulfill(json([])));

  let chatBody = null;
  await page.route("**/api/coach/chat", (route) => {
    chatBody = route.request().postDataJSON();
    return route.fulfill(
      json({
        answer: "Add measurable project outcomes that you already have.",
        resume_id: "r1",
        analysis_id: "a1",
        sources: [{ id: "S1", title: "ATS basics", category: "ats_guidelines", similarity: 0.81 }],
      })
    );
  });

  await page.goto("/coach?analysis=a1");
  await expect(page.locator("#coach-analysis-select")).toHaveValue("a1");
  await page.getByLabel(/I agree to send my resume text/).check();
  await page.locator("#coach-question").fill("How can I make my project stronger?");
  await page.getByRole("button", { name: "Send question" }).click();

  await expect(page.getByText("Add measurable project outcomes that you already have.")).toBeVisible();
  await expect(page.getByText("Sources: [S1] ATS basics")).toBeVisible();
  expect(chatBody).toMatchObject({ resume_id: "r1", analysis_id: "a1", consent: true });
});
