/** Section titles used on the resume preview. Keys are stored in the draft's content. */
export const SECTION_TITLES = {
  summary: "Professional Summary",
  skills: "Technical Skills",
  education: "Education",
  projects: "Projects",
  experience: "Experience",
  certifications: "Certifications",
};

export const DEFAULT_ORDER = ["summary", "skills", "education", "projects", "experience", "certifications"];

/** Section order on the printed page. Freshers lead with education and projects; experienced lead with experience. */
export const TEMPLATE_SECTION_ORDER = {
  classic: DEFAULT_ORDER,
  modern: DEFAULT_ORDER,
  compact: ["summary", "skills", "projects", "experience", "education", "certifications"],
  fresher: ["summary", "education", "projects", "skills", "experience", "certifications"],
  experienced: ["summary", "experience", "skills", "projects", "education", "certifications"],
};

export const isBuiltIn = (key) => Object.prototype.hasOwnProperty.call(SECTION_TITLES, key);

/**
 * Every section in display order, hidden ones included, so restoring a hidden section keeps its place.
 * Uses the student's saved order first, then the template's default order, then custom sections.
 */
export function fullSectionOrder(content, template) {
  const customIds = content.custom_sections.map((c) => c.id);
  const known = new Set([...Object.keys(SECTION_TITLES), ...customIds]);
  const seen = new Set();
  const out = [];
  for (const k of content.section_order) {
    if (known.has(k) && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  for (const k of [...(TEMPLATE_SECTION_ORDER[template] || DEFAULT_ORDER), ...customIds]) {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

/** Sections that appear on the page: the full order minus hidden built-in sections. */
export function visibleSectionOrder(content, template) {
  return fullSectionOrder(content, template).filter(
    (k) => !isBuiltIn(k) || !content.hidden_sections.includes(k)
  );
}
