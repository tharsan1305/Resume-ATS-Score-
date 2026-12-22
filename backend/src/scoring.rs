use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

pub const MAX_INPUT_CHARS: usize = 50_000;
const MAX_JOB_KEYWORDS: usize = 40;

#[derive(Debug, Deserialize)]
pub struct ScoreRequest {
    pub resume_text: String,
    pub job_description: String,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct ScoreBreakdown {
    pub keywords: u32,
    pub experience_and_projects: u32,
    pub sections: u32,
    pub wording_and_formatting: u32,
}

#[derive(Debug, Serialize)]
pub struct ScoreResponse {
    pub total: u32,
    pub breakdown: ScoreBreakdown,
    pub matched_keywords: Vec<String>,
    pub missing_keywords: Vec<String>,
    pub missing_sections: Vec<String>,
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

/// Computes an estimated ATS score out of 100:
/// - keywords: 50
/// - experience_and_projects: 25
/// - sections: 15
/// - wording_and_formatting: 10
pub fn score_resume(resume_text: &str, job_description: &str) -> Result<ScoreResponse, &'static str> {
    validate_input(resume_text, job_description)?;

    let resume_lower = resume_text.to_lowercase();
    let resume_tokens: HashSet<String> = tokenize(&resume_lower).into_iter().collect();
    let job_keywords = extract_top_keywords(job_description, MAX_JOB_KEYWORDS);

    // 1. Keywords and skills (0..=50)
    let mut matched_keywords = Vec::new();
    let mut missing_keywords = Vec::new();
    for kw in &job_keywords {
        if resume_tokens.contains(kw) {
            matched_keywords.push(kw.clone());
        } else {
            missing_keywords.push(kw.clone());
        }
    }

    let keyword_ratio = if job_keywords.is_empty() {
        0.0
    } else {
        matched_keywords.len() as f64 / job_keywords.len() as f64
    };
    let keywords_score = (keyword_ratio * 50.0).round().clamp(0.0, 50.0) as u32;

    // 2. Required sections (0..=15) — 5 sections x 3 points each
    let has_contact = has_contact_info(&resume_lower);
    let has_education = contains_any_phrase(
        &resume_lower,
        &[
            "education",
            "academic background",
            "university",
            "college",
            "bachelor",
            "b.tech",
            "b.sc",
            "master",
            "degree",
        ],
    );
    let has_skills = contains_any_phrase(
        &resume_lower,
        &["skills", "technical skills", "technologies", "tech stack"],
    );
    let has_experience = contains_any_phrase(
        &resume_lower,
        &[
            "experience",
            "work experience",
            "internship",
            "internships",
            "employment",
        ],
    );
    let has_projects = contains_any_phrase(
        &resume_lower,
        &["projects", "academic projects", "personal projects", "project work"],
    );

    let section_checks = [
        ("Contact Info", has_contact),
        ("Education", has_education),
        ("Skills", has_skills),
        ("Experience", has_experience),
        ("Projects", has_projects),
    ];

    let mut found_sections = 0u32;
    let mut missing_sections = Vec::new();
    for (name, present) in section_checks {
        if present {
            found_sections += 1;
        } else {
            missing_sections.push(name.to_string());
        }
    }
    let sections_score = (found_sections * 3).min(15);

    // 3. Experience and project relevance (0..=25)
    let mut exp_proj_score = 0u32;
    if has_experience {
        exp_proj_score += 8;
    }
    if has_projects {
        exp_proj_score += 7;
    }
    let number_tokens = count_metric_numbers(resume_text);
    if number_tokens >= 3 {
        exp_proj_score += 5;
    } else if number_tokens >= 1 {
        exp_proj_score += 3;
    }
    exp_proj_score += (keyword_ratio * 5.0).round().clamp(0.0, 5.0) as u32;
    let experience_and_projects_score = exp_proj_score.min(25);

    // 4. Wording and formatting (0..=10)
    let word_count = resume_text.split_whitespace().count();
    let length_pts = if (100..=1200).contains(&word_count) {
        3
    } else if (50..100).contains(&word_count) || (1201..=1500).contains(&word_count) {
        1
    } else {
        0
    };

    let bullet_lines = resume_text
        .lines()
        .map(str::trim_start)
        .filter(|line| {
            line.starts_with("- ") || line.starts_with("* ") || line.starts_with("• ")
        })
        .count();
    let bullet_pts = if bullet_lines >= 3 {
        3
    } else if bullet_lines >= 1 {
        1
    } else {
        0
    };

    let action_verbs = [
        "built",
        "developed",
        "created",
        "designed",
        "implemented",
        "tested",
        "deployed",
        "managed",
        "led",
        "improved",
        "analyzed",
        "automated",
        "wrote",
        "optimized",
        "collaborated",
        "maintained",
        "delivered",
        "launched",
        "reduced",
        "increased",
    ];
    let matched_verbs = action_verbs
        .iter()
        .filter(|verb| resume_tokens.contains(**verb))
        .count();
    let verb_pts = if matched_verbs >= 4 {
        4
    } else if matched_verbs >= 2 {
        2
    } else if matched_verbs >= 1 {
        1
    } else {
        0
    };

    let wording_and_formatting_score = (length_pts + bullet_pts + verb_pts).min(10);

    let total = (keywords_score
        + experience_and_projects_score
        + sections_score
        + wording_and_formatting_score)
        .min(100);

    Ok(ScoreResponse {
        total,
        breakdown: ScoreBreakdown {
            keywords: keywords_score,
            experience_and_projects: experience_and_projects_score,
            sections: sections_score,
            wording_and_formatting: wording_and_formatting_score,
        },
        matched_keywords,
        missing_keywords,
        missing_sections,
    })
}

fn tokenize(text_lower: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();

    for ch in text_lower.chars() {
        // Keep characters commonly part of tech names like c++, c#, node.js, ci/cd (split on '/')
        if ch.is_alphanumeric() || ch == '+' || ch == '#' || ch == '.' {
            current.push(ch);
        } else if !current.is_empty() {
            push_clean_token(&mut tokens, &current);
            current.clear();
        }
    }
    if !current.is_empty() {
        push_clean_token(&mut tokens, &current);
    }

    tokens
}

fn push_clean_token(tokens: &mut Vec<String>, raw: &str) {
    let cleaned = raw.trim_matches('.');
    if cleaned.is_empty() {
        return;
    }
    // Skip pure numbers (e.g., years like 2026)
    if cleaned.chars().all(|c| c.is_ascii_digit()) {
        return;
    }
    if cleaned.len() >= 2 || cleaned == "c" || cleaned == "r" {
        tokens.push(cleaned.to_string());
    }
}

fn extract_top_keywords(job_description: &str, limit: usize) -> Vec<String> {
    let stopwords = stopword_set();
    let mut counts: HashMap<String, usize> = HashMap::new();

    for token in tokenize(&job_description.to_lowercase()) {
        if !stopwords.contains(token.as_str()) {
            *counts.entry(token).or_insert(0) += 1;
        }
    }

    let mut ranked: Vec<(String, usize)> = counts.into_iter().collect();
    ranked.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));

    ranked.into_iter().take(limit).map(|(word, _)| word).collect()
}

fn has_contact_info(resume_lower: &str) -> bool {
    if resume_lower.contains('@') || resume_lower.contains("linkedin") || resume_lower.contains("github") {
        return true;
    }
    // Simple check for a phone-like sequence (at least 7 digits in a row ignoring spaces/dashes)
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

fn contains_any_phrase(text_lower: &str, phrases: &[&str]) -> bool {
    phrases.iter().any(|phrase| text_lower.contains(phrase))
}

fn count_metric_numbers(text: &str) -> usize {
    text.split_whitespace()
        .filter(|word| {
            let trimmed = word.trim_matches(|c: char| !c.is_alphanumeric() && c != '%');
            // Skip plain 4-digit years like 2024 or 2025
            let is_year = trimmed.len() == 4
                && trimmed.chars().all(|c| c.is_ascii_digit())
                && (trimmed.starts_with("19") || trimmed.starts_with("20"));
            !is_year && trimmed.chars().any(|c| c.is_ascii_digit())
        })
        .count()
}

fn stopword_set() -> HashSet<&'static str> {
    [
        "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "do", "for", "from",
        "good", "great", "has", "have", "help", "if", "in", "into", "is", "it", "its", "job",
        "join", "knowledge", "like", "looking", "may", "must", "new", "not", "of", "on", "or",
        "our", "part", "plus", "preferred", "qualifications", "required", "requirements",
        "responsibilities", "role", "seeking", "skills", "strong", "team", "that", "the",
        "their", "this", "to", "understanding", "up", "using", "we", "well", "who", "will",
        "with", "work", "working", "would", "year", "years", "you", "your", "able", "ability",
        "about", "all", "also", "been", "being", "both", "degree", "description", "etc",
        "experience", "experienced", "familiar", "familiarity", "include", "including",
        "other", "position", "related", "should", "such", "tasks", "through", "write",
        "written", "excellent", "hands", "bachelor", "bachelors", "computer", "science",
        "student", "intern", "internship", "build", "building", "develop", "developing",
    ]
    .into_iter()
    .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_empty_inputs() {
        assert!(score_resume("   ", "Rust backend developer").is_err());
        assert!(score_resume("My resume", "\n\t").is_err());
    }

    #[test]
    fn rejects_oversized_inputs() {
        let huge = "a".repeat(MAX_INPUT_CHARS + 1);
        assert!(score_resume(&huge, "Rust developer").is_err());
        assert!(score_resume("My resume", &huge).is_err());
    }

    #[test]
    fn strong_resume_scores_high_with_no_missing_sections() {
        let resume = "\
Jane Student
jane@example.com | github.com/janestudent
Education
B.Tech in Computer Science, Example University, 2026
Skills
Rust, Axum, Tokio, PostgreSQL, SQL, REST, Docker, Linux, Git, HTML, CSS, JavaScript
Experience
Backend Intern at Acme Labs
- Built REST APIs in Rust using Axum and Tokio serving 1200 requests per minute.
- Improved PostgreSQL query latency by 35% using SQL indexes.
- Deployed services on Linux with Docker and automated tests with Git workflows.
Projects
ATS Resume Checker
- Developed a web app with Rust, Axum, PostgreSQL, HTML, CSS, and JavaScript.
- Designed automated unit tests achieving 90% coverage across 15 endpoints.
- Collaborated with 3 students to maintain documentation and code quality.
";
        let job = "\
We are looking for a backend developer skilled in Rust, Axum, Tokio, PostgreSQL, SQL,
REST APIs, Docker, Linux, Git, HTML, CSS, and JavaScript.
";

        let result = score_resume(resume, job).expect("valid input should score");
        assert!(result.total >= 80, "expected high score, got {}", result.total);
        assert!(result.missing_sections.is_empty());
        assert!(result.matched_keywords.contains(&"rust".to_string()));
        assert!(result.matched_keywords.contains(&"postgresql".to_string()));
    }

    #[test]
    fn weak_resume_reports_missing_keywords_and_sections() {
        let resume = "I like coding and learning new things.";
        let job = "Required: Rust, PostgreSQL, Docker, Kubernetes, Linux.";

        let result = score_resume(resume, job).expect("valid input should score");
        assert!(result.total < 30, "expected low score, got {}", result.total);
        assert!(result.missing_keywords.contains(&"rust".to_string()));
        assert!(result.missing_keywords.contains(&"docker".to_string()));
        assert!(result.missing_sections.contains(&"Contact Info".to_string()));
        assert!(result.missing_sections.contains(&"Education".to_string()));
        assert!(result.missing_sections.contains(&"Experience".to_string()));
        assert!(result.missing_sections.contains(&"Projects".to_string()));
    }

    #[test]
    fn handles_tech_keywords_like_cpp_and_nodejs() {
        let resume = "Skills: C++, C#, Node.js, C, SQL.";
        let job = "Must know C++, C#, Node.js, C, and Python.";

        let result = score_resume(resume, job).expect("valid input should score");
        assert!(result.matched_keywords.contains(&"c++".to_string()));
        assert!(result.matched_keywords.contains(&"c#".to_string()));
        assert!(result.matched_keywords.contains(&"node.js".to_string()));
        assert!(result.matched_keywords.contains(&"c".to_string()));
        assert!(result.missing_keywords.contains(&"python".to_string()));
    }

    #[test]
    fn total_equals_sum_of_parts_and_stays_within_bounds() {
        let resume = "alice@example.com\nEducation\nSkills: Python\nProjects\n- Built 2 apps.";
        let job = "Python Flask SQL";

        let result = score_resume(resume, job).expect("valid input should score");
        let sum = result.breakdown.keywords
            + result.breakdown.experience_and_projects
            + result.breakdown.sections
            + result.breakdown.wording_and_formatting;
        assert_eq!(result.total, sum);
        assert!(result.total <= 100);
        assert!(result.breakdown.keywords <= 50);
        assert!(result.breakdown.experience_and_projects <= 25);
        assert!(result.breakdown.sections <= 15);
        assert!(result.breakdown.wording_and_formatting <= 10);
    }
}
