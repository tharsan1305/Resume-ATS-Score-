use std::collections::HashSet;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SkillCategory {
    Language,
    Framework,
    Database,
    Cloud,
    DevOps,
    Testing,
    Security,
    SoftSkill,
}

impl SkillCategory {
    pub fn as_str(self) -> &'static str {
        match self {
            SkillCategory::Language => "languages",
            SkillCategory::Framework => "frameworks",
            SkillCategory::Database => "databases",
            SkillCategory::Cloud => "cloud",
            SkillCategory::DevOps => "devops",
            SkillCategory::Testing => "testing",
            SkillCategory::Security => "security",
            SkillCategory::SoftSkill => "soft_skills",
        }
    }
}

pub struct CanonicalSkill {
    pub canonical: &'static str,
    pub display: &'static str,
    pub category: SkillCategory,
    /// Exact/normalized aliases (all lowercase). Never includes unsafe fuzzy substrings.
    pub aliases: &'static [&'static str],
    /// True for ambiguous single/short tokens like "c", "r", "go" that require technical context.
    pub requires_tech_context: bool,
}

/// Curated technical & soft-skill taxonomy with verified synonyms only.
pub const SKILL_TAXONOMY: &[CanonicalSkill] = &[
    // --- Programming Languages ---
    CanonicalSkill { canonical: "javascript", display: "JavaScript", category: SkillCategory::Language, aliases: &["javascript", "js", "ecmascript", "es6"], requires_tech_context: false },
    CanonicalSkill { canonical: "typescript", display: "TypeScript", category: SkillCategory::Language, aliases: &["typescript", "ts"], requires_tech_context: false },
    CanonicalSkill { canonical: "python", display: "Python", category: SkillCategory::Language, aliases: &["python", "python3", "py"], requires_tech_context: false },
    CanonicalSkill { canonical: "java", display: "Java", category: SkillCategory::Language, aliases: &["java"], requires_tech_context: false },
    CanonicalSkill { canonical: "rust", display: "Rust", category: SkillCategory::Language, aliases: &["rust", "rustlang"], requires_tech_context: false },
    CanonicalSkill { canonical: "c++", display: "C++", category: SkillCategory::Language, aliases: &["c++", "cpp"], requires_tech_context: false },
    CanonicalSkill { canonical: "c#", display: "C#", category: SkillCategory::Language, aliases: &["c#", "csharp"], requires_tech_context: false },
    CanonicalSkill { canonical: "c", display: "C", category: SkillCategory::Language, aliases: &["c"], requires_tech_context: true },
    CanonicalSkill { canonical: "go", display: "Go", category: SkillCategory::Language, aliases: &["golang", "go"], requires_tech_context: true },
    CanonicalSkill { canonical: "r", display: "R", category: SkillCategory::Language, aliases: &["r"], requires_tech_context: true },
    CanonicalSkill { canonical: "kotlin", display: "Kotlin", category: SkillCategory::Language, aliases: &["kotlin"], requires_tech_context: false },
    CanonicalSkill { canonical: "swift", display: "Swift", category: SkillCategory::Language, aliases: &["swift"], requires_tech_context: false },
    CanonicalSkill { canonical: "php", display: "PHP", category: SkillCategory::Language, aliases: &["php"], requires_tech_context: false },
    CanonicalSkill { canonical: "ruby", display: "Ruby", category: SkillCategory::Language, aliases: &["ruby"], requires_tech_context: false },
    CanonicalSkill { canonical: "scala", display: "Scala", category: SkillCategory::Language, aliases: &["scala"], requires_tech_context: false },
    CanonicalSkill { canonical: "html", display: "HTML", category: SkillCategory::Language, aliases: &["html", "html5"], requires_tech_context: false },
    CanonicalSkill { canonical: "css", display: "CSS", category: SkillCategory::Language, aliases: &["css", "css3"], requires_tech_context: false },
    CanonicalSkill { canonical: "bash", display: "Bash", category: SkillCategory::Language, aliases: &["bash", "shell scripting", "shell"], requires_tech_context: false },
    CanonicalSkill { canonical: "sql", display: "SQL", category: SkillCategory::Language, aliases: &["sql"], requires_tech_context: false },

    // --- Frameworks & Libraries ---
    CanonicalSkill { canonical: "react", display: "React", category: SkillCategory::Framework, aliases: &["react", "reactjs", "react.js"], requires_tech_context: false },
    CanonicalSkill { canonical: "next.js", display: "Next.js", category: SkillCategory::Framework, aliases: &["next.js", "nextjs"], requires_tech_context: false },
    CanonicalSkill { canonical: "vue.js", display: "Vue.js", category: SkillCategory::Framework, aliases: &["vue.js", "vuejs", "vue"], requires_tech_context: false },
    CanonicalSkill { canonical: "angular", display: "Angular", category: SkillCategory::Framework, aliases: &["angular", "angularjs"], requires_tech_context: false },
    CanonicalSkill { canonical: "node.js", display: "Node.js", category: SkillCategory::Framework, aliases: &["node.js", "nodejs"], requires_tech_context: false },
    CanonicalSkill { canonical: "express.js", display: "Express.js", category: SkillCategory::Framework, aliases: &["express.js", "expressjs"], requires_tech_context: false },
    CanonicalSkill { canonical: "vite", display: "Vite", category: SkillCategory::Framework, aliases: &["vite"], requires_tech_context: false },
    CanonicalSkill { canonical: "tailwind css", display: "Tailwind CSS", category: SkillCategory::Framework, aliases: &["tailwind css", "tailwindcss", "tailwind"], requires_tech_context: false },
    CanonicalSkill { canonical: "axum", display: "Axum", category: SkillCategory::Framework, aliases: &["axum"], requires_tech_context: false },
    CanonicalSkill { canonical: "tokio", display: "Tokio", category: SkillCategory::Framework, aliases: &["tokio"], requires_tech_context: false },
    CanonicalSkill { canonical: "sqlx", display: "SQLx", category: SkillCategory::Framework, aliases: &["sqlx"], requires_tech_context: false },
    CanonicalSkill { canonical: "reqwest", display: "Reqwest", category: SkillCategory::Framework, aliases: &["reqwest"], requires_tech_context: false },
    CanonicalSkill { canonical: "serde", display: "Serde", category: SkillCategory::Framework, aliases: &["serde"], requires_tech_context: false },
    CanonicalSkill { canonical: "django", display: "Django", category: SkillCategory::Framework, aliases: &["django"], requires_tech_context: false },
    CanonicalSkill { canonical: "flask", display: "Flask", category: SkillCategory::Framework, aliases: &["flask"], requires_tech_context: false },
    CanonicalSkill { canonical: "fastapi", display: "FastAPI", category: SkillCategory::Framework, aliases: &["fastapi"], requires_tech_context: false },
    CanonicalSkill { canonical: "spring boot", display: "Spring Boot", category: SkillCategory::Framework, aliases: &["spring boot", "springboot"], requires_tech_context: false },
    CanonicalSkill { canonical: ".net", display: ".NET", category: SkillCategory::Framework, aliases: &[".net", "dotnet", "asp.net", "asp.net core"], requires_tech_context: false },
    CanonicalSkill { canonical: "graphql", display: "GraphQL", category: SkillCategory::Framework, aliases: &["graphql"], requires_tech_context: false },
    CanonicalSkill { canonical: "rest api", display: "REST API", category: SkillCategory::Framework, aliases: &["rest api", "rest apis", "restful api", "restful apis", "restful", "rest"], requires_tech_context: false },
    CanonicalSkill { canonical: "machine learning", display: "Machine Learning", category: SkillCategory::Framework, aliases: &["machine learning", "ml"], requires_tech_context: false },
    CanonicalSkill { canonical: "tensorflow", display: "TensorFlow", category: SkillCategory::Framework, aliases: &["tensorflow"], requires_tech_context: false },
    CanonicalSkill { canonical: "pytorch", display: "PyTorch", category: SkillCategory::Framework, aliases: &["pytorch"], requires_tech_context: false },
    CanonicalSkill { canonical: "scikit-learn", display: "scikit-learn", category: SkillCategory::Framework, aliases: &["scikit-learn", "sklearn"], requires_tech_context: false },
    CanonicalSkill { canonical: "pandas", display: "Pandas", category: SkillCategory::Framework, aliases: &["pandas"], requires_tech_context: false },
    CanonicalSkill { canonical: "numpy", display: "NumPy", category: SkillCategory::Framework, aliases: &["numpy"], requires_tech_context: false },
    CanonicalSkill { canonical: "data structures", display: "Data Structures", category: SkillCategory::Framework, aliases: &["data structures", "dsa"], requires_tech_context: false },
    CanonicalSkill { canonical: "object-oriented programming", display: "OOP", category: SkillCategory::Framework, aliases: &["object-oriented programming", "object oriented programming", "oop"], requires_tech_context: false },
    CanonicalSkill { canonical: "microservices", display: "Microservices", category: SkillCategory::Framework, aliases: &["microservices", "microservice"], requires_tech_context: false },
    CanonicalSkill { canonical: "react native", display: "React Native", category: SkillCategory::Framework, aliases: &["react native"], requires_tech_context: false },
    CanonicalSkill { canonical: "flutter", display: "Flutter", category: SkillCategory::Framework, aliases: &["flutter"], requires_tech_context: false },
    CanonicalSkill { canonical: "nlp", display: "NLP", category: SkillCategory::Framework, aliases: &["natural language processing", "nlp"], requires_tech_context: false },

    // --- Databases ---
    CanonicalSkill { canonical: "postgresql", display: "PostgreSQL", category: SkillCategory::Database, aliases: &["postgresql", "postgres", "psql"], requires_tech_context: false },
    CanonicalSkill { canonical: "mysql", display: "MySQL", category: SkillCategory::Database, aliases: &["mysql"], requires_tech_context: false },
    CanonicalSkill { canonical: "sqlite", display: "SQLite", category: SkillCategory::Database, aliases: &["sqlite"], requires_tech_context: false },
    CanonicalSkill { canonical: "mongodb", display: "MongoDB", category: SkillCategory::Database, aliases: &["mongodb", "mongo"], requires_tech_context: false },
    CanonicalSkill { canonical: "redis", display: "Redis", category: SkillCategory::Database, aliases: &["redis"], requires_tech_context: false },
    CanonicalSkill { canonical: "supabase", display: "Supabase", category: SkillCategory::Database, aliases: &["supabase"], requires_tech_context: false },
    CanonicalSkill { canonical: "firebase", display: "Firebase", category: SkillCategory::Database, aliases: &["firebase"], requires_tech_context: false },
    CanonicalSkill { canonical: "oracle", display: "Oracle", category: SkillCategory::Database, aliases: &["oracle db", "oracle"], requires_tech_context: false },
    CanonicalSkill { canonical: "dynamodb", display: "DynamoDB", category: SkillCategory::Database, aliases: &["dynamodb"], requires_tech_context: false },

    // --- Cloud Platforms ---
    CanonicalSkill { canonical: "aws", display: "AWS", category: SkillCategory::Cloud, aliases: &["aws", "amazon web services"], requires_tech_context: false },
    CanonicalSkill { canonical: "ec2", display: "AWS EC2", category: SkillCategory::Cloud, aliases: &["ec2", "aws ec2"], requires_tech_context: false },
    CanonicalSkill { canonical: "s3", display: "AWS S3", category: SkillCategory::Cloud, aliases: &["s3", "aws s3"], requires_tech_context: false },
    CanonicalSkill { canonical: "azure", display: "Azure", category: SkillCategory::Cloud, aliases: &["microsoft azure", "azure"], requires_tech_context: false },
    CanonicalSkill { canonical: "gcp", display: "Google Cloud", category: SkillCategory::Cloud, aliases: &["google cloud platform", "google cloud", "gcp"], requires_tech_context: false },
    CanonicalSkill { canonical: "vercel", display: "Vercel", category: SkillCategory::Cloud, aliases: &["vercel"], requires_tech_context: false },

    // --- DevOps & Infrastructure ---
    CanonicalSkill { canonical: "docker", display: "Docker", category: SkillCategory::DevOps, aliases: &["docker", "containerization", "containers"], requires_tech_context: false },
    CanonicalSkill { canonical: "kubernetes", display: "Kubernetes", category: SkillCategory::DevOps, aliases: &["kubernetes", "k8s"], requires_tech_context: false },
    CanonicalSkill { canonical: "ci/cd", display: "CI/CD", category: SkillCategory::DevOps, aliases: &["ci/cd", "cicd", "continuous integration", "continuous delivery", "continuous deployment"], requires_tech_context: false },
    CanonicalSkill { canonical: "github actions", display: "GitHub Actions", category: SkillCategory::DevOps, aliases: &["github actions"], requires_tech_context: false },
    CanonicalSkill { canonical: "jenkins", display: "Jenkins", category: SkillCategory::DevOps, aliases: &["jenkins"], requires_tech_context: false },
    CanonicalSkill { canonical: "terraform", display: "Terraform", category: SkillCategory::DevOps, aliases: &["terraform"], requires_tech_context: false },
    CanonicalSkill { canonical: "linux", display: "Linux", category: SkillCategory::DevOps, aliases: &["linux", "ubuntu"], requires_tech_context: false },
    CanonicalSkill { canonical: "git", display: "Git", category: SkillCategory::DevOps, aliases: &["git"], requires_tech_context: false },
    CanonicalSkill { canonical: "github", display: "GitHub", category: SkillCategory::DevOps, aliases: &["github"], requires_tech_context: false },
    CanonicalSkill { canonical: "gitlab", display: "GitLab", category: SkillCategory::DevOps, aliases: &["gitlab"], requires_tech_context: false },
    CanonicalSkill { canonical: "nginx", display: "Nginx", category: SkillCategory::DevOps, aliases: &["nginx"], requires_tech_context: false },
    CanonicalSkill { canonical: "caddy", display: "Caddy", category: SkillCategory::DevOps, aliases: &["caddy"], requires_tech_context: false },

    // --- Testing ---
    CanonicalSkill { canonical: "unit testing", display: "Unit Testing", category: SkillCategory::Testing, aliases: &["unit testing", "unit tests", "unit test"], requires_tech_context: false },
    CanonicalSkill { canonical: "integration testing", display: "Integration Testing", category: SkillCategory::Testing, aliases: &["integration testing", "integration tests"], requires_tech_context: false },
    CanonicalSkill { canonical: "pytest", display: "Pytest", category: SkillCategory::Testing, aliases: &["pytest"], requires_tech_context: false },
    CanonicalSkill { canonical: "jest", display: "Jest", category: SkillCategory::Testing, aliases: &["jest"], requires_tech_context: false },
    CanonicalSkill { canonical: "junit", display: "JUnit", category: SkillCategory::Testing, aliases: &["junit"], requires_tech_context: false },
    CanonicalSkill { canonical: "playwright", display: "Playwright", category: SkillCategory::Testing, aliases: &["playwright"], requires_tech_context: false },
    CanonicalSkill { canonical: "cypress", display: "Cypress", category: SkillCategory::Testing, aliases: &["cypress"], requires_tech_context: false },
    CanonicalSkill { canonical: "selenium", display: "Selenium", category: SkillCategory::Testing, aliases: &["selenium"], requires_tech_context: false },
    CanonicalSkill { canonical: "postman", display: "Postman", category: SkillCategory::Testing, aliases: &["postman"], requires_tech_context: false },
    CanonicalSkill { canonical: "testing", display: "Testing", category: SkillCategory::Testing, aliases: &["testing", "automated testing", "qa"], requires_tech_context: false },

    // --- Security ---
    CanonicalSkill { canonical: "jwt", display: "JWT", category: SkillCategory::Security, aliases: &["jwt", "json web token", "json web tokens"], requires_tech_context: false },
    CanonicalSkill { canonical: "oauth", display: "OAuth", category: SkillCategory::Security, aliases: &["oauth", "oauth2", "oauth 2.0"], requires_tech_context: false },
    CanonicalSkill { canonical: "row level security", display: "Row Level Security", category: SkillCategory::Security, aliases: &["row level security", "row-level security", "rls"], requires_tech_context: false },
    CanonicalSkill { canonical: "rbac", display: "RBAC", category: SkillCategory::Security, aliases: &["rbac", "role-based access control", "role based access control"], requires_tech_context: false },
    CanonicalSkill { canonical: "https", display: "HTTPS / TLS", category: SkillCategory::Security, aliases: &["https", "tls", "ssl", "ssl/tls"], requires_tech_context: false },
    CanonicalSkill { canonical: "owasp", display: "OWASP", category: SkillCategory::Security, aliases: &["owasp"], requires_tech_context: false },
    CanonicalSkill { canonical: "authentication", display: "Authentication", category: SkillCategory::Security, aliases: &["authentication", "authn", "authz", "authorization"], requires_tech_context: false },

    // --- Soft Skills (tracked separately, lower priority than core technical skills) ---
    CanonicalSkill { canonical: "communication", display: "Communication", category: SkillCategory::SoftSkill, aliases: &["communication", "written communication", "verbal communication"], requires_tech_context: false },
    CanonicalSkill { canonical: "problem solving", display: "Problem Solving", category: SkillCategory::SoftSkill, aliases: &["problem solving", "problem-solving"], requires_tech_context: false },
    CanonicalSkill { canonical: "teamwork", display: "Teamwork", category: SkillCategory::SoftSkill, aliases: &["teamwork", "collaboration", "collaborative"], requires_tech_context: false },
    CanonicalSkill { canonical: "leadership", display: "Leadership", category: SkillCategory::SoftSkill, aliases: &["leadership"], requires_tech_context: false },
    CanonicalSkill { canonical: "agile", display: "Agile", category: SkillCategory::SoftSkill, aliases: &["agile", "scrum"], requires_tech_context: false },
];

/// Generic job-posting words that should NEVER be extracted as ATS keywords.
pub fn generic_stopwords() -> HashSet<&'static str> {
    [
        "a", "an", "and", "are", "as", "at", "be", "been", "being", "both", "but", "by", "can",
        "do", "does", "for", "from", "get", "good", "great", "has", "have", "help", "how", "if",
        "in", "into", "is", "it", "its", "may", "must", "new", "not", "of", "on", "or", "other",
        "our", "out", "over", "part", "per", "plus", "should", "so", "such", "than", "that", "the",
        "their", "them", "then", "there", "these", "they", "this", "through", "to", "under", "up",
        "us", "use", "used", "using", "very", "want", "was", "we", "well", "were", "what", "when",
        "where", "which", "who", "will", "with", "within", "without", "would", "you", "your",
        // Generic HR / job-posting filler words
        "able", "ability", "about", "all", "also", "apply", "applying", "available", "background",
        "bachelor", "bachelors", "benefits", "bonus", "build", "building", "candidate", "candidates",
        "career", "check", "college", "comfortable", "company", "competitive", "computer", "culture",
        "day", "days", "degree", "department", "description", "develop", "developer", "developing",
        "dynamic", "education", "engineer", "engineering", "entry", "environment", "equal", "etc",
        "excellent", "exciting", "experience", "experienced", "familiar", "familiarity", "fast",
        "field", "friendly", "full", "fresher", "graduate", "grow", "growth", "hands", "helpful",
        "hire", "hiring", "ideal", "impact", "include", "including", "individual", "industry",
        "intern", "internship", "internships", "job", "join", "junior", "key", "know", "knowledge",
        "learn", "learning", "level", "like", "looking", "love", "make", "master", "masters",
        "member", "minimum", "mission", "modern", "motivated", "must", "nice", "offer", "office",
        "open", "opportunity", "organization", "paced", "passion", "passionate", "people", "person",
        "position", "preferred", "problem", "problems", "proficiency", "proficient", "program",
        "projects", "qualification", "qualifications", "quality", "quick", "real", "related",
        "remote", "require", "required", "requirement", "requirements", "responsibilities",
        "responsibility", "responsible", "resume", "role", "salary", "science", "seeking",
        "self", "senior", "skill", "skills", "software", "solid", "solve", "solving", "startup",
        "strong", "student", "students", "success", "successful", "support", "task", "tasks",
        "team", "teams", "tech", "technical", "technologies", "technology", "time", "tools",
        "understanding", "university", "various", "while", "work", "working", "world", "write",
        "writing", "written", "year", "years",
    ]
    .into_iter()
    .collect()
}

pub const WEAK_PHRASES: &[&str] = &[
    "responsible for",
    "helped with",
    "worked on",
    "assisted with",
    "duties included",
    "tasked with",
    "participated in",
];

pub const ACTION_VERBS: &[&str] = &[
    "architected", "automated", "analyzed", "built", "collaborated", "configured", "created",
    "debugged", "delivered", "deployed", "designed", "developed", "documented", "engineered",
    "evaluated", "improved", "implemented", "integrated", "launched", "led", "maintained",
    "managed", "migrated", "modeled", "monitored", "optimized", "organized", "published",
    "reduced", "refactored", "researched", "resolved", "scaled", "shipped", "simplified",
    "streamlined", "tested", "trained", "validated", "wrote", "increased",
];
