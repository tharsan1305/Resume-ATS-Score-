import { getSafeHref, validateOptionalUrl } from "../profile/profileUtils.js";

export { getSafeHref, validateOptionalUrl };

export const APPLICATION_STATUSES = [
  "Saved",
  "Applied",
  "Assessment Pending",
  "Assessment Completed",
  "Under Review",
  "Interview",
  "Offer",
  "Selected",
  "Rejected",
  "Withdrawn",
];

export const STATUS_META = {
  Saved: { label: "Saved", badgeClass: "jt-badge-saved", color: "#6366f1" },
  Applied: { label: "Applied", badgeClass: "jt-badge-applied", color: "#0284c7" },
  "Assessment Pending": {
    label: "Assessment Pending",
    badgeClass: "jt-badge-assessment",
    color: "#7c3aed",
  },
  "Assessment Completed": {
    label: "Assessment Completed",
    badgeClass: "jt-badge-assessment-done",
    color: "#4f46e5",
  },
  "Under Review": {
    label: "Under Review",
    badgeClass: "jt-badge-review",
    color: "#0ea5e9",
  },
  Interview: { label: "Interview", badgeClass: "jt-badge-interview", color: "#d97706" },
  Offer: { label: "Offer", badgeClass: "jt-badge-offer", color: "#10b981" },
  Selected: { label: "Selected", badgeClass: "jt-badge-selected", color: "#0d9488" },
  Rejected: { label: "Rejected", badgeClass: "jt-badge-rejected", color: "#dc2626" },
  Withdrawn: { label: "Withdrawn", badgeClass: "jt-badge-withdrawn", color: "#64748b" },
};

export const EVENT_TYPES = [
  { value: "interview_round", label: "Interview Round" },
  { value: "assessment", label: "Assessment / OA" },
  { value: "recruiter_call", label: "Recruiter Call" },
  { value: "follow_up", label: "Follow-up" },
  { value: "application_submitted", label: "Application Submitted" },
  { value: "offer", label: "Offer Discussion" },
  { value: "other", label: "Other" },
];

export const SOURCE_PLATFORMS = [
  "Amazon Jobs",
  "LinkedIn Jobs",
  "Indeed",
  "Naukri",
  "Microsoft Careers",
  "Google Careers",
  "Company Portal",
  "Manual",
];

export const EMPLOYMENT_TYPES = [
  "Internship",
  "Full-time",
  "Part-time",
  "Contract",
  "Freelance",
  "Graduate Role",
];

export const WORK_MODES = ["Remote", "Hybrid", "On-site"];

export const NOTE_CATEGORIES = [
  "General",
  "Interview Preparation",
  "Recruiter Communication",
  "Technical Preparation",
  "Follow-up",
  "Other",
];

export const AI_PREP_ACTIONS = [
  { id: "checklist", label: "Prep Checklist", desc: "Actionable checklist tailored to this role" },
  { id: "interview_topics", label: "Interview Topics", desc: "Key technical & behavioral topics to revise" },
  { id: "questions", label: "Practice Questions", desc: "6 realistic interview questions with hints" },
  { id: "follow_up", label: "Follow-up Email", desc: "Honest draft with [placeholders]" },
  { id: "explain_skills", label: "Explain Skills", desc: "Student-friendly breakdown of JD skills" },
  { id: "roadmap", label: "2-Week Roadmap", desc: "Focused day-by-day preparation plan" },
  { id: "summarize", label: "Summarize Job", desc: "Executive summary & questions to ask" },
];

export const EMPTY_APP_FORM = {
  company: "",
  role: "",
  status: "Saved",
  deadline: "",
  applied_date: "",
  company_website: "",
  careers_url: "",
  job_posting_url: "",
  location: "",
  employment_type: "",
  work_mode: "",
  salary_range: "",
  required_skills: "",
  preferred_skills: "",
  contact_person: "",
  contact_email: "",
  job_description: "",
  notes: "",
  source_platform: "Manual",
  external_job_id: "",
  experience_requirements: "",
  confirmation_ref: "",
  application_submitted: false,
};

export function splitSkills(raw) {
  if (!raw || typeof raw !== "string") return [];
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isValidEmail(raw) {
  const s = (raw || "").trim();
  if (!s) return true;
  if (s.length > 254 || /\s/.test(s)) return false;
  const parts = s.split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1].includes(".") || parts[1].startsWith(".") || parts[1].endsWith(".")) {
    return false;
  }
  return true;
}

export function formatShortDate(dateStr) {
  if (!dateStr) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr));
  if (!match) return String(dateStr);
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(dt.getTime())) return String(dateStr);
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function formatDateTime(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function toDatetimeLocalValue(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function getDeadlineState(deadline, status) {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  if (["Offer", "Selected", "Rejected", "Withdrawn"].includes(status)) return null;
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = deadline.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const diffDays = Math.round((target.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0 && status === "Saved") return { kind: "overdue", label: `${Math.abs(diffDays)}d overdue` };
  if (diffDays === 0) return { kind: "soon", label: "Due today" };
  if (diffDays > 0 && diffDays <= 7) return { kind: "soon", label: `Due in ${diffDays}d` };
  return null;
}

export function isValidDateInput(raw) {
  const s = (raw || "").trim();
  if (!s) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function getScoreColorClass(score) {
  if (score == null) return "jt-score-none";
  if (score >= 75) return "jt-score-high";
  if (score >= 50) return "jt-score-mid";
  return "jt-score-low";
}
