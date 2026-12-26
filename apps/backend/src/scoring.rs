use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

use crate::scoring_taxonomy::{
    generic_stopwords, SkillCategory, ACTION_VERBS, SKILL_TAXONOMY, WEAK_PHRASES,
};

pub const MAX_INPUT_CHARS: usize = 50_000;
const MAX_FALLBACK_KEYWORDS: usize = 12;

#[derive(Debug, Deserialize)]
pub struct ScoreRequest {
    pub resume_text: String,
    pub job_description: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ScoreBreakdown {
    pub keywords: u32,
    pub experience_and_projects: u32,
    pub sections: u32,
    pub wording_and_formatting: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct CategoryExplanation {
    pub name: &'static str,
    pub earned: u32,
    pub max: u32,
    pub criteria: &'static str,
    pub lost_reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MatchedSkillEvidence {
    pub skill: String,
    pub importance: &'static str, // "required" | "preferred"
    pub category: String,
    pub method: &'static str, // "exact" | "normalized" | "synonym" | "contextual"
    pub section: String,
    pub evidence: String,
    pub partial: bool,
    pub note: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct MissingSkillInfo {
    pub skill: String,
    pub importance: &'static str, // "required" | "preferred"
    pub category: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct JobAnalysisSummary {
    pub required_technical: Vec<String>,
    pub preferred_technical: Vec<String>,
    pub languages: Vec<String>,
    pub frameworks: Vec<String>,
    pub databases: Vec<String>,
    pub cloud: Vec<String>,
    pub devops: Vec<String>,
    pub testing: Vec<String>,
    pub security: Vec<String>,
    pub soft_skills: Vec<String>,
    pub responsibilities: Vec<String>,
    pub experience_requirements: Vec<String>,
    pub education_certifications: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct KeywordAnalysis {
    pub matched_required: Vec<MatchedSkillEvidence>,
    pub matched_preferred: Vec<MatchedSkillEvidence>,
    pub partially_matched: Vec<MatchedSkillEvidence>,
    pub missing_required: Vec<MissingSkillInfo>,
    pub missing_preferred: Vec<MissingSkillInfo>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SectionInfo {
    pub name: &'static str,
    pub found: bool,
    pub heading_found: Option<String>,
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SectionAnalysis {
    pub detected: Vec<SectionInfo>,
    pub missing: Vec<SectionInfo>,
    pub optional_detected: Vec<SectionInfo>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScoringDetails {
    pub categories: Vec<CategoryExplanation>,
    pub job_analysis: JobAnalysisSummary,
    pub keyword_analysis: KeywordAnalysis,
    pub section_analysis: SectionAnalysis,
    pub formatting_issues: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScoreResponse {
    pub total: u32,
    pub breakdown: ScoreBreakdown,
    pub matched_keywords: Vec<String>,
    pub missing_keywords: Vec<String>,
    pub missing_sections: Vec<String>,
    pub suggestions: Vec<String>,
    pub details: ScoringDetails,
}

#[derive(Debug, Clone)]
struct ParsedResumeLine {
    section: &'static str,
    raw: String,
    lower: String,
    is_heading: bool,
}

#[derive(Debug, Clone)]
struct JobSkill {
    canonical: String,
    display: String,
    category: String,
    required: bool,
    is_technical: bool,
    aliases: Vec<String>,
    requires_tech_context: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum JdMode {
    Required,
    Preferred,
    Responsibilities,
}

/// Validates resume and job description inputs without logging their contents.
pub fn validate_input(resume_text: &str, job_description: &str) -> Result<(), &'static str> {
    let resume = resume_text.trim();
    let job = job_description.trim();

    if resume.is_empty() {
        return Err("Please provide resume text before scoring.");
    }
    if job.is_empty() {
        return Err("Please provide a job description before scoring.");
    }
    if resume.chars().count() > MAX_INPUT_CHARS {
        return Err("Resume text is too long. Maximum allowed length is 50,000 characters.");
    }
    if job.chars().count() > MAX_INPUT_CHARS {
        return Err("Job description is too long. Maximum allowed length is 50,000 characters.");
    }

    Ok(())
}

/// Deterministic, explainable ATS scoring engine (total strictly equals sum of 4 categories).
pub fn score_resume(resume_text: &str, job_description: &str) -> Result<ScoreResponse, &'static str> {
    validate_input(resume_text, job_description)?;

    let resume_lines = parse_resume_sections(resume_text);
    let section_analysis = build_section_analysis(resume_text, &resume_lines);
    let (job_skills, job_analysis) = parse_job_description(job_description);

    // ------------------------------------------------------------------
    // 1. Keywords & Skills (0..=50) — weighted, context-aware, zero inflation from repeats
    // ------------------------------------------------------------------
    let mut matched_required = Vec::new();
    let mut matched_preferred = Vec::new();
    let mut partially_matched = Vec::new();
    let mut missing_required = Vec::new();
    let mut missing_preferred = Vec::new();

    let mut matched_keywords_flat = Vec::new();
    let mut missing_keywords_flat = Vec::new();

    let mut total_weight = 0.0f64;
    let mut earned_weight = 0.0f64;

    for skill in &job_skills {
        let weight = if skill.required { 1.0 } else { 0.45 };
        total_weight += weight;

        let importance = if skill.required { "required" } else { "preferred" };

        if let Some(evidence) = find_skill_evidence(skill, &resume_lines) {
            let quality = if evidence.partial {
                if evidence.method == "contextual" {
                    0.75
                } else {
                    0.5
                }
            } else {
                1.0
            };
            earned_weight += weight * quality;
            matched_keywords_flat.push(skill.canonical.clone());

            if evidence.partial {
                partially_matched.push(evidence);
            } else if skill.required {
                matched_required.push(evidence);
            } else {
                matched_preferred.push(evidence);
            }
        } else {
            missing_keywords_flat.push(skill.canonical.clone());
            let reason = if skill.required {
                "Listed as a required/core skill in the job description, but not found (exact, normalized, or verified synonym) in your resume."
            } else {
                "Listed as preferred/optional in the job description; adding it helps only if you actually have this skill."
            };
            let info = MissingSkillInfo {
                skill: skill.display.clone(),
                importance,
                category: skill.category.clone(),
                reason: reason.to_string(),
            };
            if skill.required {
                missing_required.push(info);
            } else {
                missing_preferred.push(info);
            }
        }
    }

    let keywords_score = if total_weight > 0.0 {
        ((earned_weight / total_weight) * 50.0).round().clamp(0.0, 50.0) as u32
    } else {
        0
    };

    let mut kw_lost = Vec::new();
    if !missing_required.is_empty() {
        let preview: Vec<&str> = missing_required
            .iter()
            .take(5)
            .map(|m| m.skill.as_str())
            .collect();
        kw_lost.push(format!("Missing required skill(s): {}.", preview.join(", ")));
    }
    if !missing_preferred.is_empty() {
        let preview: Vec<&str> = missing_preferred
            .iter()
            .take(4)
            .map(|m| m.skill.as_str())
            .collect();
        kw_lost.push(format!("Missing preferred skill(s): {}.", preview.join(", ")));
    }
    if !partially_matched.is_empty() {
        let preview: Vec<&str> = partially_matched
            .iter()
            .take(4)
            .map(|m| m.skill.as_str())
            .collect();
        kw_lost.push(format!(
            "Partial credit only (list lacks project/experience evidence or full phrase): {}.",
            preview.join(", ")
        ));
    }

    // ------------------------------------------------------------------
    // 2. Required Sections (0..=15) — 5 core sections x 3 points each
    // ------------------------------------------------------------------
    let found_core = section_analysis.detected.len() as u32;
    let sections_score = (found_core * 3).min(15);
    let missing_sections: Vec<String> = section_analysis
        .missing
        .iter()
        .map(|s| s.name.to_string())
        .collect();
    let mut sec_lost = Vec::new();
    for m in &section_analysis.missing {
        sec_lost.push(format!("Missing {}: {}", m.name, m.explanation));
    }

    // ------------------------------------------------------------------
    // 3. Experience & Project Relevance (0..=25) — student-fair!
    //    Academic/personal projects earn strong credit even without paid jobs.
    // ------------------------------------------------------------------
    let has_exp = section_analysis.detected.iter().any(|s| s.name == "Experience");
    let has_proj = section_analysis.detected.iter().any(|s| s.name == "Projects");

    let exp_proj_lines: Vec<&ParsedResumeLine> = resume_lines
        .iter()
        .filter(|l| !l.is_heading && (l.section == "Experience" || l.section == "Projects"))
        .collect();
    let exp_proj_text = exp_proj_lines
        .iter()
        .map(|l| l.raw.as_str())
        .collect::<Vec<_>>()
        .join("\n");
    let exp_proj_bullets = exp_proj_lines
        .iter()
        .filter(|l| is_bullet_line(&l.raw))
        .count();

    let presence_pts = match (has_exp, has_proj) {
        (true, true) => 12,
        (true, false) => 10,
        (false, true) => {
            if exp_proj_bullets >= 2 {
                10
            } else {
                8
            }
        }
        (false, false) => 0,
    };

    // Tech skills demonstrated inside Experience / Projects
    let demo_tech_skills = job_skills
        .iter()
        .filter(|s| s.is_technical)
        .collect::<Vec<_>>();
    let demonstrated_count = demo_tech_skills
        .iter()
        .filter(|skill| {
            exp_proj_lines
                .iter()
                .any(|line| match_skill_in_line(skill, line).is_some())
        })
        .count();
    let relevance_pts = if demo_tech_skills.is_empty() {
        if has_exp || has_proj {
            4
        } else {
            0
        }
    } else {
        ((demonstrated_count as f64 / demo_tech_skills.len() as f64) * 6.0)
            .round()
            .clamp(0.0, 6.0) as u32
    };

    let metric_count = count_metric_numbers(if exp_proj_text.is_empty() {
        resume_text
    } else {
        &exp_proj_text
    });
    let metrics_pts = if metric_count >= 3 {
        4
    } else if metric_count >= 1 {
        2
    } else {
        0
    };

    let action_verb_count = count_action_verbs(if exp_proj_text.is_empty() {
        resume_text
    } else {
        &exp_proj_text
    });
    let impact_pts = if action_verb_count >= 3 {
        3
    } else if action_verb_count >= 1 {
        2
    } else {
        0
    };

    let exp_proj_score = (presence_pts + relevance_pts + metrics_pts + impact_pts).min(25);
    let mut exp_lost = Vec::new();
    if !has_exp && !has_proj {
        exp_lost.push(
            "No Experience or Projects heading detected. Students can add academic or personal projects."
                .to_string(),
        );
    } else if !has_exp && has_proj {
        exp_lost.push(
            "No formal work/internship Experience section yet (strong academic/personal projects still earned credit)."
                .to_string(),
        );
    }
    if relevance_pts < 6 && !demo_tech_skills.is_empty() {
        exp_lost.push(
            "Mention relevant tools and technologies directly inside your project or experience bullets."
                .to_string(),
        );
    }
    if metrics_pts < 4 {
        exp_lost.push(
            "Add real measurable details where true (e.g., users, latency, test count, or dataset size)."
                .to_string(),
        );
    }
    if impact_pts < 3 {
        exp_lost.push(
            "Start project/experience bullets with stronger action verbs (Built, Implemented, Tested, Optimized)."
                .to_string(),
        );
    }

    // ------------------------------------------------------------------
    // 4. Wording & Formatting (0..=10)
    // ------------------------------------------------------------------
    let word_count = resume_text.split_whitespace().count();
    let length_pts = if (100..=1200).contains(&word_count) {
        3
    } else if (50..100).contains(&word_count) || (1201..=1500).contains(&word_count) {
        1
    } else {
        0
    };

    let (bullet_count, bullet_styles) = analyze_bullets(resume_text);
    let bullet_pts = if bullet_count >= 3 && bullet_styles <= 1 {
        3
    } else if bullet_count >= 1 {
        2
    } else {
        0
    };

    let weak_hits = find_weak_phrases(resume_text);
    let long_sentences = count_long_sentences(resume_text, 35);
    let repeated_sentences = count_repeated_sentences(resume_text);
    let bad_chars = count_problematic_chars(resume_text);

    let mut clarity_pts = 4u32;
    if long_sentences > 0 {
        clarity_pts = clarity_pts.saturating_sub(1);
    }
    if !weak_hits.is_empty() {
        clarity_pts = clarity_pts.saturating_sub(1);
    }
    if repeated_sentences > 0 {
        clarity_pts = clarity_pts.saturating_sub(1);
    }
    if bad_chars > 0 {
        clarity_pts = clarity_pts.saturating_sub(1);
    }

    let wording_score = (length_pts + bullet_pts + clarity_pts).min(10);

    let mut formatting_issues = Vec::new();
    let mut fmt_lost = Vec::new();
    if word_count < 100 {
        let msg = format!("Resume is very short ({word_count} words). Aim for clear project/skill details.");
        formatting_issues.push(msg.clone());
        fmt_lost.push(msg);
    } else if word_count > 1200 {
        let msg = format!("Resume is long ({word_count} words). Students usually do best with 1 concise page.");
        formatting_issues.push(msg.clone());
        fmt_lost.push(msg);
    }
    if bullet_count < 3 {
        let msg = "Add short bullet points ('- ') under Experience and Projects for quick scanning.".to_string();
        formatting_issues.push(msg.clone());
        fmt_lost.push(msg);
    }
    if bullet_styles > 1 {
        let msg = "Use one consistent bullet symbol throughout your resume.".to_string();
        formatting_issues.push(msg.clone());
        fmt_lost.push(msg);
    }
    if !weak_hits.is_empty() {
        let msg = format!(
            "Replace weak filler phrase(s) ({}) with direct action verbs.",
            weak_hits.join(", ")
        );
        formatting_issues.push(msg.clone());
        fmt_lost.push(msg);
    }
    if long_sentences > 0 {
        let msg = format!("Split {long_sentences} long sentence(s) (over 35 words) into concise bullets.");
        formatting_issues.push(msg.clone());
        fmt_lost.push(msg);
    }
    if repeated_sentences > 0 {
        let msg = format!("Found {repeated_sentences} repeated line(s)/sentence(s). Remove duplicates.");
        formatting_issues.push(msg.clone());
        fmt_lost.push(msg);
    }
    if bad_chars > 0 {
        let msg = "Found unusual/garbled characters (for example ''). Check PDF copy-paste formatting.".to_string();
        formatting_issues.push(msg.clone());
        fmt_lost.push(msg);
    }

    // Strict invariant: total ALWAYS equals sum of the 4 categories (<= 100).
    let total = keywords_score + exp_proj_score + sections_score + wording_score;

    let categories = vec![
        CategoryExplanation {
            name: "Keywords & Skills",
            earned: keywords_score,
            max: 50,
            criteria: "Weighted match prioritizing required skills (1.0) over preferred skills (0.45), with verified synonyms and project-context checks. Repeats do not inflate score.",
            lost_reasons: kw_lost,
        },
        CategoryExplanation {
            name: "Experience & Projects",
            earned: exp_proj_score,
            max: 25,
            criteria: "Evaluates internships/jobs and academic/personal projects fairly, plus demonstrated tech skills, measurable metrics, and action verbs.",
            lost_reasons: exp_lost,
        },
        CategoryExplanation {
            name: "Required Sections",
            earned: sections_score,
            max: 15,
            criteria: "Checks heading lines (not random words in sentences) for Contact Info, Education, Skills, Experience, and Projects (3 pts each).",
            lost_reasons: sec_lost,
        },
        CategoryExplanation {
            name: "Wording & Formatting",
            earned: wording_score,
            max: 10,
            criteria: "Checks concise length, consistent bullet points, action verbs, sentence length, duplicate lines, and unreadable characters.",
            lost_reasons: fmt_lost,
        },
    ];

    // Consolidated actionable recommendations
    let mut suggestions = Vec::new();
    if !missing_sections.is_empty() {
        suggestions.push(format!(
            "Add missing section heading(s): {}.",
            missing_sections.join(", ")
        ));
    }
    if !missing_required.is_empty() {
        let preview: Vec<&str> = missing_required
            .iter()
            .take(6)
            .map(|m| m.skill.as_str())
            .collect();
        suggestions.push(format!(
            "Address required job skills ONLY where true in your experience: {}.",
            preview.join(", ")
        ));
    }
    for pm in partially_matched.iter().take(3) {
        suggestions.push(format!("{}: {}", pm.skill, pm.note));
    }
    for issue in formatting_issues.iter().take(3) {
        suggestions.push(issue.clone());
    }
    if metric_count == 0 {
        suggestions.push(
            "Where accurate, include real numbers (users, speed improvement, test count, or team size)."
                .to_string(),
        );
    }

    Ok(ScoreResponse {
        total,
        breakdown: ScoreBreakdown {
            keywords: keywords_score,
            experience_and_projects: exp_proj_score,
            sections: sections_score,
            wording_and_formatting: wording_score,
        },
        matched_keywords: matched_keywords_flat,
        missing_keywords: missing_keywords_flat,
        missing_sections,
        suggestions,
        details: ScoringDetails {
            categories,
            job_analysis,
            keyword_analysis: KeywordAnalysis {
                matched_required,
                matched_preferred,
                partially_matched,
                missing_required,
                missing_preferred,
            },
            section_analysis,
            formatting_issues,
        },
    })
}

/* ======================================================================
   Job Description Parser (Required vs Preferred + 13 Categories)
   ====================================================================== */

fn parse_job_description(jd: &str) -> (Vec<JobSkill>, JobAnalysisSummary) {
    let mut summary = JobAnalysisSummary::default();
    let mut skill_map: HashMap<String, JobSkill> = HashMap::new();
    let mut mode = JdMode::Required;

    for raw_line in jd.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_lowercase();

        // Detect section/mode shifts in the job description
        if is_preferred_heading(&lower) {
            mode = JdMode::Preferred;
        } else if is_required_heading(&lower) {
            mode = JdMode::Required;
        } else if is_responsibilities_heading(&lower) {
            mode = JdMode::Responsibilities;
            continue;
        }

        // Capture responsibilities, experience requirements, and education/certifications
        if mode == JdMode::Responsibilities && (is_bullet_line(trimmed) || trimmed.len() > 25) {
            if summary.responsibilities.len() < 8 {
                summary.responsibilities.push(trimmed.trim_start_matches(['-', '*', '•', ' ']).to_string());
            }
        }
        if contains_experience_req(&lower) && summary.experience_requirements.len() < 5 {
            summary.experience_requirements.push(trimmed.to_string());
        }
        if contains_edu_cert_req(&lower) && summary.education_certifications.len() < 5 {
            summary.education_certifications.push(trimmed.to_string());
        }

        let line_is_preferred = mode == JdMode::Preferred
            || lower.contains("nice to have")
            || lower.contains("preferred")
            || lower.contains("bonus")
            || lower.contains("optional")
            || lower.contains("good to have")
            || lower.contains("is a plus");

        for entry in SKILL_TAXONOMY {
            if line_matches_taxonomy_entry(entry, &lower, true) {
                let is_required = !line_is_preferred;
                let entry_ref = skill_map.entry(entry.canonical.to_string()).or_insert_with(|| {
                    JobSkill {
                        canonical: entry.canonical.to_string(),
                        display: entry.display.to_string(),
                        category: entry.category.as_str().to_string(),
                        required: is_required,
                        is_technical: entry.category != SkillCategory::SoftSkill,
                        aliases: entry.aliases.iter().map(|a| a.to_string()).collect(),
                        requires_tech_context: entry.requires_tech_context,
                    }
                });
                // If a skill appears as BOTH preferred and required, promote it to required.
                if is_required {
                    entry_ref.required = true;
                }
            }
        }
    }

    // Fallback: if the JD uses domain terms not yet in our curated taxonomy,
    // extract a small set of clean non-stopword tokens so scoring still works honestly.
    if skill_map.is_empty() {
        let stops = generic_stopwords();
        let mut counts: HashMap<String, usize> = HashMap::new();
        for tok in tokenize_simple(&jd.to_lowercase()) {
            if tok.len() >= 3 && !stops.contains(tok.as_str()) {
                *counts.entry(tok).or_insert(0) += 1;
            }
        }
        let mut ranked: Vec<(String, usize)> = counts.into_iter().collect();
        ranked.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        for (word, _) in ranked.into_iter().take(MAX_FALLBACK_KEYWORDS) {
            skill_map.insert(
                word.clone(),
                JobSkill {
                    canonical: word.clone(),
                    display: word.clone(),
                    category: "domain".to_string(),
                    required: true,
                    is_technical: true,
                    aliases: vec![word],
                    requires_tech_context: false,
                },
            );
        }
    }

    let mut skills: Vec<JobSkill> = skill_map.into_values().collect();
    skills.sort_by(|a, b| {
        b.required
            .cmp(&a.required)
            .then_with(|| b.is_technical.cmp(&a.is_technical))
            .then_with(|| a.canonical.cmp(&b.canonical))
    });

    // Populate categorized JobAnalysisSummary
    for s in &skills {
        if s.is_technical {
            if s.required {
                summary.required_technical.push(s.display.clone());
            } else {
                summary.preferred_technical.push(s.display.clone());
            }
        }
        match s.category.as_str() {
            "languages" => summary.languages.push(s.display.clone()),
            "frameworks" => summary.frameworks.push(s.display.clone()),
            "databases" => summary.databases.push(s.display.clone()),
            "cloud" => summary.cloud.push(s.display.clone()),
            "devops" => summary.devops.push(s.display.clone()),
            "testing" => summary.testing.push(s.display.clone()),
            "security" => summary.security.push(s.display.clone()),
            "soft_skills" => summary.soft_skills.push(s.display.clone()),
            _ => {}
        }
    }

    (skills, summary)
}

fn is_preferred_heading(lower: &str) -> bool {
    let clean = lower.trim_start_matches(['#', '*', '-', ' ']);
    (clean.len() < 48 || clean.ends_with(':'))
        && (clean.contains("preferred")
            || clean.contains("nice to have")
            || clean.contains("nice-to-have")
            || clean.contains("bonus")
            || clean.contains("optional")
            || clean.contains("good to have")
            || clean.contains("plus:"))
}

fn is_required_heading(lower: &str) -> bool {
    let clean = lower.trim_start_matches(['#', '*', '-', ' ']);
    (clean.len() < 48 || clean.ends_with(':'))
        && (clean.contains("required")
            || clean.contains("must have")
            || clean.contains("must-have")
            || clean.contains("requirements")
            || clean.contains("qualifications")
            || clean.contains("what we're looking for"))
}

fn is_responsibilities_heading(lower: &str) -> bool {
    let clean = lower.trim_start_matches(['#', '*', '-', ' ']);
    clean.len() < 40
        && (clean.starts_with("responsibilities")
            || clean.starts_with("what you will do")
            || clean.starts_with("what you'll do")
            || clean.starts_with("role overview"))
}

fn contains_experience_req(lower: &str) -> bool {
    (lower.contains("year") || lower.contains("internship") || lower.contains("entry-level") || lower.contains("fresher"))
        && (lower.contains("experience") || lower.contains("role") || lower.contains("level"))
}

fn contains_edu_cert_req(lower: &str) -> bool {
    lower.contains("b.tech")
        || lower.contains("bachelor")
        || lower.contains("degree")
        || lower.contains("certification")
        || lower.contains("certified")
}

/* ======================================================================
   Resume Section Parser (Heading-line detection, zero prose false positives)
   ====================================================================== */

fn parse_resume_sections(resume_text: &str) -> Vec<ParsedResumeLine> {
    let mut current_section: &'static str = "Header";
    let mut out = Vec::new();

    for raw_line in resume_text.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_lowercase();

        if let Some(section_name) = classify_section_heading(trimmed) {
            current_section = section_name;
            out.push(ParsedResumeLine {
                section: section_name,
                raw: trimmed.to_string(),
                lower,
                is_heading: true,
            });
        } else {
            out.push(ParsedResumeLine {
                section: current_section,
                raw: trimmed.to_string(),
                lower,
                is_heading: false,
            });
        }
    }

    out
}

fn classify_section_heading(trimmed: &str) -> Option<&'static str> {
    // Strip markdown hashes, numbering, and trailing colon/punctuation.
    let stripped = trimmed
        .trim_start_matches(['#', '*', ' ', '\t'])
        .trim_end_matches([':', '-', '=', '*', ' ', '\t']);

    // Headings are short (max 5 words and max 42 chars). Avoid prose sentences!
    if stripped.is_empty() || stripped.len() > 42 || stripped.split_whitespace().count() > 5 {
        return None;
    }
    if stripped.contains('.') && !stripped.eq_ignore_ascii_case("b.tech") {
        return None;
    }

    let key = stripped.to_lowercase();

    let experience = [
        "experience",
        "work experience",
        "professional experience",
        "internship",
        "internships",
        "internship experience",
        "employment",
        "employment history",
        "work history",
        "career history",
    ];
    let projects = [
        "projects",
        "academic projects",
        "personal projects",
        "technical projects",
        "selected projects",
        "key projects",
        "project work",
        "project experience",
        "course projects",
    ];
    let education = [
        "education",
        "academic background",
        "academics",
        "educational background",
        "educational qualifications",
        "qualifications",
    ];
    let skills = [
        "skills",
        "technical skills",
        "core competencies",
        "technologies",
        "tech stack",
        "skills and tools",
        "skills & tools",
        "technical expertise",
        "programming skills",
        "tools and technologies",
    ];
    let certifications = [
        "certifications",
        "certificates",
        "licenses",
        "licenses & certifications",
        "licenses and certifications",
    ];
    let summary = [
        "summary",
        "professional summary",
        "objective",
        "career objective",
        "about me",
        "profile",
    ];
    let contact = ["contact", "contact info", "contact information"];

    if experience.contains(&key.as_str()) {
        return Some("Experience");
    }
    if projects.contains(&key.as_str()) {
        return Some("Projects");
    }
    if education.contains(&key.as_str()) {
        return Some("Education");
    }
    if skills.contains(&key.as_str()) {
        return Some("Skills");
    }
    if certifications.contains(&key.as_str()) {
        return Some("Certifications");
    }
    if summary.contains(&key.as_str()) {
        return Some("Summary");
    }
    if contact.contains(&key.as_str()) {
        return Some("Contact Info");
    }

    None
}

fn build_section_analysis(resume_text: &str, lines: &[ParsedResumeLine]) -> SectionAnalysis {
    let find_heading = |name: &'static str| -> Option<String> {
        lines
            .iter()
            .find(|l| l.is_heading && l.section == name)
            .map(|l| l.raw.clone())
    };

    let has_contact = has_contact_info(&resume_text.to_lowercase());
    let contact_heading = find_heading("Contact Info").or_else(|| {
        if has_contact {
            Some("Email / Phone / Link detected".to_string())
        } else {
            None
        }
    });

    let core_specs = [
        (
            "Contact Info",
            has_contact || find_heading("Contact Info").is_some(),
            contact_heading,
            "Include an email address, phone number, LinkedIn, or GitHub link.",
        ),
        (
            "Education",
            find_heading("Education").is_some(),
            find_heading("Education"),
            "Add an Education heading with your degree, college, and graduation year.",
        ),
        (
            "Skills",
            find_heading("Skills").is_some(),
            find_heading("Skills"),
            "Add a Technical Skills heading grouping your real languages, frameworks, and tools.",
        ),
        (
            "Experience",
            find_heading("Experience").is_some(),
            find_heading("Experience"),
            "Add an Experience / Internship heading if you have one (academic projects still count under Experience & Projects).",
        ),
        (
            "Projects",
            find_heading("Projects").is_some(),
            find_heading("Projects"),
            "Add a Projects or Academic Projects heading describing what you built.",
        ),
    ];

    let mut detected = Vec::new();
    let mut missing = Vec::new();
    for (name, found, heading_found, missing_hint) in core_specs {
        let info = SectionInfo {
            name,
            found,
            heading_found,
            explanation: if found {
                format!("Detected {name} section.")
            } else {
                missing_hint.to_string()
            },
        };
        if found {
            detected.push(info);
        } else {
            missing.push(info);
        }
    }

    let mut optional_detected = Vec::new();
    for opt in ["Certifications", "Summary"] {
        if let Some(h) = find_heading(opt) {
            optional_detected.push(SectionInfo {
                name: opt,
                found: true,
                heading_found: Some(h),
                explanation: format!("Detected optional {opt} section."),
            });
        }
    }

    SectionAnalysis {
        detected,
        missing,
        optional_detected,
    }
}

/* ======================================================================
   Boundary-safe Matching & Evidence Engine
   ====================================================================== */

fn find_skill_evidence(
    skill: &JobSkill,
    lines: &[ParsedResumeLine],
) -> Option<MatchedSkillEvidence> {
    let mut best: Option<MatchedSkillEvidence> = None;

    for line in lines {
        if line.is_heading {
            continue;
        }
        if let Some((method, partial, note)) = match_skill_in_line(skill, line) {
            let in_demonstration = line.section == "Experience" || line.section == "Projects";
            let is_context_only = skill.required
                && skill.is_technical
                && !in_demonstration
                && line.section == "Skills";

            let (final_method, final_partial, final_note) = if is_context_only && !partial {
                (
                    "contextual",
                    true,
                    "Listed in Skills section only; consider adding a project or experience bullet showing how you used it."
                        .to_string(),
                )
            } else {
                (method, partial, note)
            };

            let candidate = MatchedSkillEvidence {
                skill: skill.display.clone(),
                importance: if skill.required { "required" } else { "preferred" },
                category: skill.category.clone(),
                method: final_method,
                section: line.section.to_string(),
                evidence: truncate_evidence(&line.raw, 140),
                partial: final_partial,
                note: final_note,
            };

            // Prefer full demonstrated matches over partial/Skills-only matches.
            let better = match &best {
                None => true,
                Some(prev) => prev.partial && !candidate.partial,
            };
            if better {
                best = Some(candidate);
                if !best.as_ref().unwrap().partial {
                    break;
                }
            }
        }
    }

    best
}

fn match_skill_in_line(
    skill: &JobSkill,
    line: &ParsedResumeLine,
) -> Option<(&'static str, bool, String)> {
    // Check canonical term and verified aliases with strict token/phrase boundaries.
    for (idx, alias) in skill.aliases.iter().enumerate() {
        if contains_bounded_phrase(&line.lower, alias) {
            // Prevent ambiguous single/short words ("c", "r", "go") from matching ordinary prose.
            if skill.requires_tech_context
                && alias.len() <= 2
                && !is_technical_context_for_short_token(alias, line)
            {
                continue;
            }

            if idx == 0 {
                // Distinguish exact canonical vs case/whitespace normalized
                let exact = line.raw.contains(skill.display.as_str())
                    || line.raw.contains(alias.as_str());
                return Some((
                    if exact { "exact" } else { "normalized" },
                    false,
                    "Matched directly in your resume.".to_string(),
                ));
            }

            // Special partial-phrase case: "rest" alone vs full "rest api"
            if skill.canonical == "rest api" && alias == "rest" {
                return Some((
                    "synonym",
                    true,
                    "Matched 'REST' (mention 'REST API' or 'RESTful API' for a stronger match)."
                        .to_string(),
                ));
            }

            return Some((
                "synonym",
                false,
                format!("Matched via verified synonym '{alias}'."),
            ));
        }
    }

    None
}

fn line_matches_taxonomy_entry(
    entry: &crate::scoring_taxonomy::CanonicalSkill,
    lower_line: &str,
    jd_mode: bool,
) -> bool {
    for alias in entry.aliases {
        if contains_bounded_phrase(lower_line, alias) {
            if entry.requires_tech_context && alias.len() <= 2 {
                // In JD or resume, require technical indicators like commas, "programming", "language", or slash.
                let tech_hint = lower_line.contains(&format!("{alias},"))
                    || lower_line.contains(&format!(", {alias}"))
                    || lower_line.contains(&format!("{alias}/"))
                    || lower_line.contains(&format!("/{alias}"))
                    || lower_line.contains(&format!("{alias} programming"))
                    || lower_line.contains(&format!("{alias} language"))
                    || lower_line.contains("languages")
                    || lower_line.contains("skills")
                    || (jd_mode && lower_line.contains("proficient in"))
                    || (jd_mode && lower_line.contains("experience with"))
                    || (jd_mode && lower_line.contains("required:"))
                    || (jd_mode && lower_line.contains("preferred:"))
                    || (jd_mode && lower_line.contains("must know"))
                    || (jd_mode && lower_line.contains("must have"));
                if !tech_hint {
                    continue;
                }
            }
            return true;
        }
    }
    false
}

fn is_technical_context_for_short_token(alias: &str, line: &ParsedResumeLine) -> bool {
    if line.section == "Skills" {
        return true;
    }
    let l = &line.lower;
    l.contains(&format!("{alias},"))
        || l.contains(&format!(", {alias}"))
        || l.contains(&format!("{alias}/"))
        || l.contains(&format!("/{alias}"))
        || l.contains(&format!("{alias} programming"))
        || l.contains(&format!("{alias} language"))
        || l.contains(&format!("in {alias} "))
        || l.contains(&format!("using {alias} "))
        || l.contains(&format!("using {alias},"))
        || l.contains(&format!("with {alias},"))
        || l.contains(&format!("with {alias} and"))
}

/// Checks whether `phrase` occurs on strict non-alphanumeric token boundaries.
/// Guarantees:
/// - "java" does NOT match "javascript"
/// - "c" does NOT match "c++" or "c#" or "code"
/// - "react" does NOT match "reactive"
/// - "c++" and "c#" match cleanly
/// - "node.js" and ".net" match cleanly
fn contains_bounded_phrase(haystack_lower: &str, phrase_lower: &str) -> bool {
    let h_bytes = haystack_lower.as_bytes();
    let p_bytes = phrase_lower.as_bytes();
    if p_bytes.is_empty() || p_bytes.len() > h_bytes.len() {
        return false;
    }

    let is_word_char = |b: u8| -> bool {
        b.is_ascii_alphanumeric() || b == b'+' || b == b'#' || b == b'_'
    };

    let mut start = 0usize;
    while let Some(rel) = haystack_lower[start..].find(phrase_lower) {
        let pos = start + rel;
        let end = pos + phrase_lower.len();

        let left_ok = if pos == 0 {
            true
        } else {
            let prev = h_bytes[pos - 1];
            // Also ensure ".net" doesn't collide with letters right before '.'
            if p_bytes[0] == b'.' {
                !prev.is_ascii_alphanumeric()
            } else {
                !is_word_char(prev)
            }
        };

        let right_ok = if end == h_bytes.len() {
            true
        } else {
            let next = h_bytes[end];
            // If next char is '.' followed by alphanumeric (e.g., "node.js"), only block if phrase doesn't contain '.'
            let dot_extension = next == b'.'
                && end + 1 < h_bytes.len()
                && h_bytes[end + 1].is_ascii_alphanumeric();
            !is_word_char(next) && !dot_extension
        };

        if left_ok && right_ok {
            return true;
        }
        start = pos + 1;
        while start < haystack_lower.len() && !haystack_lower.is_char_boundary(start) {
            start += 1;
        }
    }

    false
}

/* ======================================================================
   Formatting & Helper Functions
   ====================================================================== */

fn tokenize_simple(text_lower: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    for ch in text_lower.chars() {
        if ch.is_alphanumeric() || ch == '+' || ch == '#' || ch == '.' {
            current.push(ch);
        } else if !current.is_empty() {
            let cleaned = current.trim_matches('.');
            if !cleaned.is_empty() && !cleaned.chars().all(|c| c.is_ascii_digit()) {
                tokens.push(cleaned.to_string());
            }
            current.clear();
        }
    }
    if !current.is_empty() {
        let cleaned = current.trim_matches('.');
        if !cleaned.is_empty() && !cleaned.chars().all(|c| c.is_ascii_digit()) {
            tokens.push(cleaned.to_string());
        }
    }
    tokens
}

fn has_contact_info(resume_lower: &str) -> bool {
    if resume_lower.contains('@')
        || resume_lower.contains("linkedin")
        || resume_lower.contains("github")
    {
        return true;
    }
    let mut digit_run = 0usize;
    for ch in resume_lower.chars() {
        if ch.is_ascii_digit() {
            digit_run += 1;
            if digit_run >= 7 {
                return true;
            }
        } else if ch != ' ' && ch != '-' && ch != '(' && ch != ')' {
            digit_run = 0;
        }
    }
    false
}

fn is_bullet_line(line: &str) -> bool {
    let t = line.trim_start();
    t.starts_with("- ") || t.starts_with("* ") || t.starts_with("• ") || t.starts_with("▪ ")
}

fn analyze_bullets(text: &str) -> (usize, usize) {
    let mut count = 0usize;
    let mut styles: HashSet<char> = HashSet::new();
    for line in text.lines() {
        let t = line.trim_start();
        if let Some(first) = t.chars().next() {
            if matches!(first, '-' | '*' | '•' | '▪') && t.chars().nth(1) == Some(' ') {
                count += 1;
                styles.insert(first);
            }
        }
    }
    (count, styles.len())
}

fn count_metric_numbers(text: &str) -> usize {
    text.split_whitespace()
        .filter(|word| {
            let trimmed = word.trim_matches(|c: char| !c.is_alphanumeric() && c != '%');
            let is_year = trimmed.len() == 4
                && trimmed.chars().all(|c| c.is_ascii_digit())
                && (trimmed.starts_with("19") || trimmed.starts_with("20"));
            !is_year && trimmed.chars().any(|c| c.is_ascii_digit())
        })
        .count()
}

fn count_action_verbs(text: &str) -> usize {
    let tokens: HashSet<String> = tokenize_simple(&text.to_lowercase()).into_iter().collect();
    ACTION_VERBS
        .iter()
        .filter(|v| tokens.contains(**v))
        .count()
}

fn find_weak_phrases(text: &str) -> Vec<&'static str> {
    let lower = text.to_lowercase();
    WEAK_PHRASES
        .iter()
        .copied()
        .filter(|p| lower.contains(p))
        .collect()
}

fn count_long_sentences(text: &str, max_words: usize) -> usize {
    text.split(['.', '!', '?', '\n'])
        .filter(|seg| seg.split_whitespace().count() > max_words)
        .count()
}

fn count_repeated_sentences(text: &str) -> usize {
    let mut seen: HashSet<String> = HashSet::new();
    let mut dupes = 0usize;
    for line in text.lines() {
        let norm = line
            .trim()
            .trim_start_matches(['-', '*', '•', ' '])
            .to_lowercase();
        if norm.split_whitespace().count() >= 5 {
            if !seen.insert(norm) {
                dupes += 1;
            }
        }
    }
    dupes
}

fn count_problematic_chars(text: &str) -> usize {
    text.chars()
        .filter(|c| *c == '\u{FFFD}' || (*c as u32) < 0x20 && !matches!(*c, '\n' | '\r' | '\t'))
        .count()
}

fn truncate_evidence(raw: &str, max_chars: usize) -> String {
    let chars: Vec<char> = raw.trim().chars().collect();
    if chars.len() <= max_chars {
        raw.trim().to_string()
    } else {
        let mut s: String = chars[..max_chars].iter().collect();
        s.push('…');
        s
    }
}

/* ======================================================================
   Comprehensive 18-Case Accuracy Suite + Before/After Benchmark Metrics
   ====================================================================== */

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_and_oversized_inputs() {
        assert!(score_resume("   ", "Rust backend developer").is_err());
        assert!(score_resume("My resume", "\n\t").is_err());
        let huge = "a".repeat(MAX_INPUT_CHARS + 1);
        assert!(score_resume(&huge, "Rust developer").is_err());
    }

    // 1. Exact match
    #[test]
    fn case_01_exact_keyword_match() {
        let r = score_resume("Projects\n- Built API in Rust.", "Required: Rust").unwrap();
        assert!(r.matched_keywords.contains(&"rust".to_string()));
        assert_eq!(r.details.keyword_analysis.matched_required[0].method, "exact");
    }

    // 2. Case normalization
    #[test]
    fn case_02_case_insensitive_match() {
        let r = score_resume("Projects\n- Built UI with rEaCt and sql.", "Required: REACT, SQL").unwrap();
        assert!(r.matched_keywords.contains(&"react".to_string()));
        assert!(r.matched_keywords.contains(&"sql".to_string()));
    }

    // 3. Verified synonym match
    #[test]
    fn case_03_verified_synonyms() {
        let r = score_resume(
            "Projects\n- Deployed JS app on Amazon Web Services with continuous integration and Postgres.",
            "Required: JavaScript, AWS, CI/CD, PostgreSQL",
        )
        .unwrap();
        for skill in ["javascript", "aws", "ci/cd", "postgresql"] {
            assert!(r.matched_keywords.contains(&skill.to_string()), "missing synonym {skill}");
        }
        assert!(r.details.keyword_analysis.matched_required.iter().all(|m| m.method == "synonym"));
    }

    // 4. Java vs JavaScript separation
    #[test]
    fn case_04_java_does_not_match_javascript() {
        let r = score_resume("Projects\n- Built frontend using JavaScript.", "Required: Java").unwrap();
        assert!(r.missing_keywords.contains(&"java".to_string()));
        assert!(!r.matched_keywords.contains(&"java".to_string()));
    }

    // 5. C vs C++ separation
    #[test]
    fn case_05_c_does_not_match_cpp_or_ordinary_prose() {
        let r = score_resume(
            "Projects\n- Built systems in C++ and wrote clear clean code.",
            "Required: C",
        )
        .unwrap();
        assert!(r.missing_keywords.contains(&"c".to_string()));
        let r2 = score_resume("Skills\nC, C++, SQL", "Required: C, C++").unwrap();
        assert!(r2.matched_keywords.contains(&"c".to_string()));
        assert!(r2.matched_keywords.contains(&"c++".to_string()));
    }

    // 6. REST vs REST API
    #[test]
    fn case_06_rest_vs_rest_api_partial_match() {
        let r = score_resume("Projects\n- Used REST endpoints.", "Required: REST API").unwrap();
        assert!(r.matched_keywords.contains(&"rest api".to_string()));
        assert!(r
            .details
            .keyword_analysis
            .partially_matched
            .iter()
            .any(|p| p.skill == "REST API"));
    }

    // 7. PostgreSQL vs Postgres
    #[test]
    fn case_07_postgresql_matches_postgres() {
        let r = score_resume("Projects\n- Stored data in Postgres.", "Required: PostgreSQL").unwrap();
        assert!(r.matched_keywords.contains(&"postgresql".to_string()));
    }

    // 8. Keywords/sections in unrelated prose do NOT falsely trigger sections
    #[test]
    fn case_08_avoids_section_false_positives_in_sentences() {
        let r = score_resume(
            "I have good experience working on fun projects during my college education and learning skills.",
            "Required: Python",
        )
        .unwrap();
        assert!(r.missing_sections.contains(&"Experience".to_string()));
        assert!(r.missing_sections.contains(&"Projects".to_string()));
        assert!(r.missing_sections.contains(&"Education".to_string()));
        assert!(r.missing_sections.contains(&"Skills".to_string()));
    }

    // 9. Keywords in project descriptions earn full credit
    #[test]
    fn case_09_project_evidence_gets_full_match() {
        let r = score_resume("Projects\n- Built REST API with Rust and Docker.", "Required: Rust, Docker").unwrap();
        assert!(r.details.keyword_analysis.matched_required.len() == 2);
        assert!(r.details.keyword_analysis.partially_matched.is_empty());
    }

    // 10. Skills-only required keyword gets contextual partial match
    #[test]
    fn case_10_skills_only_keyword_marked_contextual_partial() {
        let r = score_resume("Skills\nRust, SQL\nProjects\n- Built a calculator.", "Required: Rust").unwrap();
        let partial = &r.details.keyword_analysis.partially_matched;
        assert_eq!(partial.len(), 1);
        assert_eq!(partial[0].method, "contextual");
        assert_eq!(partial[0].section, "Skills");
    }

    // 11 & 12. Required vs Preferred weighting
    #[test]
    fn case_11_12_required_weighted_higher_than_preferred() {
        let jd = "Required:\nRust\nPreferred:\nKubernetes";
        let has_req = score_resume("Projects\n- Built server in Rust.", jd).unwrap();
        let has_pref = score_resume("Projects\n- Deployed app on Kubernetes.", jd).unwrap();
        assert!(
            has_req.breakdown.keywords > has_pref.breakdown.keywords,
            "required ({}) should outweigh preferred ({})",
            has_req.breakdown.keywords,
            has_pref.breakdown.keywords
        );
    }

    // 13 & 14. Student with academic projects and no job experience still scores fairly
    #[test]
    fn case_13_14_student_projects_without_experience_score_fairly() {
        let resume = "\
alex@example.com
Education
B.Tech Computer Science, 2026
Skills
Rust, SQL, React
Academic Projects
- Built a web tracker with Rust, SQL, and React supporting 200 users.
- Designed automated unit tests achieving 90% coverage across 12 routes.
- Optimized SQL queries reducing response time by 40%.
";
        let r = score_resume(resume, "Required: Rust, SQL, React").unwrap();
        assert!(
            r.breakdown.experience_and_projects >= 20,
            "student with strong projects should score well, got {}",
            r.breakdown.experience_and_projects
        );
        assert!(r.missing_sections.contains(&"Experience".to_string()));
    }

    // 15. All required sections detected
    #[test]
    fn case_15_all_required_sections_detected() {
        let resume = "\
a@b.com
Education
B.Tech
Skills
Rust
Experience
Intern
Projects
- Built app
Certifications
AWS Cloud Practitioner
";
        let r = score_resume(resume, "Required: Rust").unwrap();
        assert_eq!(r.breakdown.sections, 15);
        assert!(r.missing_sections.is_empty());
        assert_eq!(r.details.section_analysis.optional_detected.len(), 1);
    }

    // 16. Repeated keywords do NOT inflate score
    #[test]
    fn case_16_repeated_keywords_do_not_inflate_score() {
        let jd = "Required: Rust, PostgreSQL, Docker";
        let normal = score_resume("Projects\n- Built app in Rust.", jd).unwrap();
        let stuffed = score_resume("Projects\n- Built Rust Rust Rust Rust Rust Rust app.", jd).unwrap();
        assert_eq!(normal.breakdown.keywords, stuffed.breakdown.keywords);
    }

    // 17. Very short resume flagged
    #[test]
    fn case_17_very_short_resume_flagged() {
        let r = score_resume("Hi I know Python.", "Required: Python").unwrap();
        assert!(r
            .details
            .formatting_issues
            .iter()
            .any(|i| i.to_lowercase().contains("short")));
    }

    // 18. Unusual section headings recognized
    #[test]
    fn case_18_unusual_section_headings_recognized() {
        let resume = "\
name@college.edu
Academic Background
B.Sc CS
Core Competencies
Python, SQL
Internship Experience
- Built Python scripts.
Technical Projects
- Developed SQL dashboards.
";
        let r = score_resume(resume, "Required: Python, SQL").unwrap();
        assert_eq!(r.breakdown.sections, 15);
        assert!(r.missing_sections.is_empty());
    }

    // Invariant check: sum of 4 categories always equals total
    #[test]
    fn category_sum_matches_total() {
        let r = score_resume(
            "a@b.com\nEducation\nSkills\nPython\nProjects\n- Built 1 app.",
            "Required: Python, Docker\nPreferred: AWS",
        )
        .unwrap();
        let cat_sum: u32 = r.details.categories.iter().map(|c| c.earned).sum();
        assert_eq!(cat_sum, r.total);
        assert_eq!(
            r.breakdown.keywords
                + r.breakdown.experience_and_projects
                + r.breakdown.sections
                + r.breakdown.wording_and_formatting,
            r.total
        );
    }

    // ------------------------------------------------------------------
    // REAL BEFORE-vs-AFTER PRECISION / RECALL / F1 / FPR / FNR BENCHMARK
    // ------------------------------------------------------------------
    fn legacy_match_baseline(resume: &str, expected_skills: &[&str]) -> HashSet<String> {
        let lower = resume.to_lowercase();
        let tokens: HashSet<String> = tokenize_simple(&lower).into_iter().collect();
        expected_skills
            .iter()
            .filter(|s| tokens.contains(**s))
            .map(|s| s.to_string())
            .collect()
    }

    #[test]
    fn benchmark_precision_recall_f1_before_and_after() {
        // Each tuple: (resume_text, job_description, true_positives_in_resume, true_negatives_absent)
        let fixtures: &[(&str, &str, &[&str], &[&str])] = &[
            ("Projects\n- Built JS app with Postgres on AWS.", "Required: JavaScript, PostgreSQL, AWS, Docker", &["javascript", "postgresql", "aws"], &["docker"]),
            ("Projects\n- Built frontend using JavaScript.", "Required: Java, JavaScript", &["javascript"], &["java"]),
            ("Projects\n- Wrote C++ and deployed via continuous integration.", "Required: C, C++, CI/CD", &["c++", "ci/cd"], &["c"]),
            ("Skills\nReact, Node.js, MongoDB\nProjects\n- Built RESTful API with k8s.", "Required: React, Node.js, MongoDB, REST API, Kubernetes, Redis", &["react", "node.js", "mongodb", "rest api", "kubernetes"], &["redis"]),
            ("Projects\n- Reactive design for a reaction game.", "Required: React", &[], &["react"]),
            ("Projects\n- Trained ML model using sklearn on Linux.", "Required: Machine Learning, scikit-learn, Linux, PyTorch", &["machine learning", "scikit-learn", "linux"], &["pytorch"]),
            ("Projects\n- Secured API with JSON Web Tokens and RLS.", "Required: JWT, Row Level Security, OAuth", &["jwt", "row level security"], &["oauth"]),
            ("Projects\n- Automated unit tests using Pytest and GitHub Actions.", "Required: Unit Testing, Pytest, GitHub Actions, Selenium", &["unit testing", "pytest", "github actions"], &["selenium"]),
            ("Projects\n- Going to school every day.", "Required: Go", &[], &["go"]),
            ("Skills\nTS, PostgreSQL, Docker\nProjects\n- Built microservice in TypeScript and Docker.", "Required: TypeScript, PostgreSQL, Docker, Azure", &["typescript", "postgresql", "docker"], &["azure"]),
        ];

        let mut old_tp = 0usize;
        let mut old_fp = 0usize;
        let mut old_fn = 0usize;
        let mut old_tn = 0usize;

        let mut new_tp = 0usize;
        let mut new_fp = 0usize;
        let mut new_fn = 0usize;
        let mut new_tn = 0usize;

        for (resume, jd, positives, negatives) in fixtures {
            let all: Vec<&str> = positives.iter().chain(negatives.iter()).copied().collect();
            let old_matched = legacy_match_baseline(resume, &all);
            let new_res = score_resume(resume, jd).unwrap();
            let new_matched: HashSet<String> = new_res.matched_keywords.into_iter().collect();

            for p in *positives {
                if old_matched.contains(*p) { old_tp += 1; } else { old_fn += 1; }
                if new_matched.contains(*p) { new_tp += 1; } else { new_fn += 1; }
            }
            for n in *negatives {
                if old_matched.contains(*n) { old_fp += 1; } else { old_tn += 1; }
                if new_matched.contains(*n) { new_fp += 1; } else { new_tn += 1; }
            }
        }

        let metrics = |tp: usize, fp: usize, fn_: usize, tn: usize| -> (f64, f64, f64, f64, f64) {
            let prec = tp as f64 / (tp + fp).max(1) as f64;
            let rec = tp as f64 / (tp + fn_).max(1) as f64;
            let f1 = if prec + rec > 0.0 { 2.0 * prec * rec / (prec + rec) } else { 0.0 };
            let fpr = fp as f64 / (fp + tn).max(1) as f64;
            let fnr = fn_ as f64 / (fn_ + tp).max(1) as f64;
            (prec, rec, f1, fpr, fnr)
        };

        let (op, or_, of1, ofpr, ofnr) = metrics(old_tp, old_fp, old_fn, old_tn);
        let (np, nr, nf1, nfpr, nfnr) = metrics(new_tp, new_fp, new_fn, new_tn);

        println!("BASELINE -> TP={old_tp} FP={old_fp} FN={old_fn} TN={old_tn} | P={op:.3} R={or_:.3} F1={of1:.3} FPR={ofpr:.3} FNR={ofnr:.3}");
        println!("UPGRADED -> TP={new_tp} FP={new_fp} FN={new_fn} TN={new_tn} | P={np:.3} R={nr:.3} F1={nf1:.3} FPR={nfpr:.3} FNR={nfnr:.3}");

        assert!(nf1 > of1, "upgraded F1 ({nf1:.3}) must exceed baseline ({of1:.3})");
        assert_eq!(new_fp, 0, "expected zero false positives");
    }
}
