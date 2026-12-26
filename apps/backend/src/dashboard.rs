//! Student dashboard overview: real counts, recent activity and next-step recommendations.
//! Every query is filtered by the verified user_id. Nothing here is simulated.

use axum::{extract::State, http::StatusCode, routing::get, Json, Router};
use serde::Serialize;
use serde_json::Value;
use sqlx::{types::Json as SqlxJson, FromRow, PgPool};
use uuid::Uuid;

use crate::{auth::AuthUser, AppState};

const ACTIVITY_LIMIT: usize = 12;
const PER_SOURCE_LIMIT: i64 = 5;
const MAX_RECOMMENDATIONS: usize = 6;

#[derive(Serialize)]
struct ApiError {
    error: &'static str,
}

fn err(status: StatusCode, msg: &'static str) -> (StatusCode, Json<ApiError>) {
    (status, Json(ApiError { error: msg }))
}

fn require_pool(state: &AppState) -> Result<&PgPool, (StatusCode, Json<ApiError>)> {
    state
        .db_pool
        .as_ref()
        .ok_or_else(|| err(StatusCode::SERVICE_UNAVAILABLE, "Database is not connected."))
}

fn parse_uid(user: &AuthUser) -> Result<Uuid, (StatusCode, Json<ApiError>)> {
    Uuid::parse_str(&user.id).map_err(|_| err(StatusCode::UNAUTHORIZED, "Invalid session user ID."))
}

pub fn dashboard_routes() -> Router<AppState> {
    Router::new().route("/api/dashboard/overview", get(dashboard_overview))
}

#[derive(Debug, Serialize, FromRow)]
pub struct Counts {
    pub total_checks: i64,
    pub resumes_created: i64,
    pub ai_suggestions_accepted: i64,
    pub job_applications_tracked: i64,
    pub coach_questions: i64,
}

#[derive(Debug, Serialize, Clone)]
pub struct ActivityItem {
    pub kind: &'static str,
    pub title: String,
    pub detail: String,
    pub at: String,
    pub href: String,
}

#[derive(Debug, Serialize)]
pub struct Recommendation {
    pub kind: &'static str,
    pub text: String,
    pub href: String,
}

#[derive(Debug, Serialize)]
pub struct Overview {
    pub counts: Counts,
    pub latest_score: Option<i32>,
    pub recent_activity: Vec<ActivityItem>,
    pub recommendations: Vec<Recommendation>,
}

#[derive(FromRow)]
struct LatestAnalysisRow {
    id: Uuid,
    score: Option<i32>,
    missing_sections: SqlxJson<Value>,
    missing_keywords: SqlxJson<Value>,
}

fn json_strings(value: &Value) -> Vec<String> {
    value
        .as_array()
        .map(|items| {
            items
                .iter()
                .filter_map(|item| match item {
                    Value::String(s) => Some(s.clone()),
                    Value::Object(map) => map
                        .get("keyword")
                        .or_else(|| map.get("name"))
                        .or_else(|| map.get("section"))
                        .and_then(|v| v.as_str())
                        .map(str::to_string),
                    _ => None,
                })
                .filter(|s| !s.trim().is_empty())
                .collect()
        })
        .unwrap_or_default()
}

async fn load_counts(pool: &PgPool, uid: Uuid) -> Result<Counts, sqlx::Error> {
    sqlx::query_as::<_, Counts>(
        "SELECT
            (SELECT COUNT(*) FROM public.analyses WHERE user_id = $1) AS total_checks,
            (SELECT COUNT(*) FROM public.resume_drafts WHERE user_id = $1) AS resumes_created,
            (SELECT COUNT(*) FROM public.ai_improvement_history WHERE user_id = $1 AND status = 'accepted')
                AS ai_suggestions_accepted,
            (SELECT COUNT(*) FROM public.job_applications WHERE user_id = $1) AS job_applications_tracked,
            (SELECT COUNT(*) FROM public.ai_coach_messages WHERE user_id = $1 AND role = 'user') AS coach_questions",
    )
    .bind(uid)
    .fetch_one(pool)
    .await
}

async fn recent_checks(pool: &PgPool, uid: Uuid) -> Result<Vec<ActivityItem>, sqlx::Error> {
    #[derive(FromRow)]
    struct Row {
        id: Uuid,
        job_title: String,
        score: Option<i32>,
        at: String,
    }
    let rows = sqlx::query_as::<_, Row>(
        "SELECT a.id, j.title AS job_title, a.score,
                to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS at
         FROM public.analyses a
         INNER JOIN public.job_descriptions j ON j.id = a.job_id AND j.user_id = $1
         WHERE a.user_id = $1
         ORDER BY a.created_at DESC
         LIMIT $2",
    )
    .bind(uid)
    .bind(PER_SOURCE_LIMIT)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| ActivityItem {
            kind: "check",
            title: "Resume check".to_string(),
            detail: match r.score {
                Some(s) => format!("{} • {s}/100", r.job_title),
                None => r.job_title,
            },
            at: r.at,
            href: format!("/result/{}", r.id),
        })
        .collect())
}

async fn recent_builder_edits(pool: &PgPool, uid: Uuid) -> Result<Vec<ActivityItem>, sqlx::Error> {
    #[derive(FromRow)]
    struct Row {
        title: String,
        at: String,
    }
    let rows = sqlx::query_as::<_, Row>(
        "SELECT title,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS at
         FROM public.resume_drafts
         WHERE user_id = $1
         ORDER BY updated_at DESC
         LIMIT $2",
    )
    .bind(uid)
    .bind(PER_SOURCE_LIMIT)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| ActivityItem {
            kind: "builder",
            title: "Resume edited".to_string(),
            detail: r.title,
            at: r.at,
            href: "/builder".to_string(),
        })
        .collect())
}

async fn recent_applications(pool: &PgPool, uid: Uuid) -> Result<Vec<ActivityItem>, sqlx::Error> {
    #[derive(FromRow)]
    struct Row {
        company: String,
        role: String,
        status: String,
        at: String,
    }
    let rows = sqlx::query_as::<_, Row>(
        "SELECT company, role, status,
                to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS at
         FROM public.job_applications
         WHERE user_id = $1
         ORDER BY updated_at DESC
         LIMIT $2",
    )
    .bind(uid)
    .bind(PER_SOURCE_LIMIT)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| ActivityItem {
            kind: "job",
            title: "Application updated".to_string(),
            detail: format!("{} — {} • {}", r.company, r.role, r.status),
            at: r.at,
            href: "/jobs".to_string(),
        })
        .collect())
}

async fn recent_coach_activity(pool: &PgPool, uid: Uuid) -> Result<Vec<ActivityItem>, sqlx::Error> {
    #[derive(FromRow)]
    struct Question {
        content: String,
        at: String,
    }
    let questions = sqlx::query_as::<_, Question>(
        "SELECT left(content, 120) AS content,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS at
         FROM public.ai_coach_messages
         WHERE user_id = $1 AND role = 'user'
         ORDER BY created_at DESC
         LIMIT $2",
    )
    .bind(uid)
    .bind(PER_SOURCE_LIMIT)
    .fetch_all(pool)
    .await?;

    #[derive(FromRow)]
    struct Accepted {
        improvement_type: String,
        at: String,
    }
    let accepted = sqlx::query_as::<_, Accepted>(
        "SELECT improvement_type,
                to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS at
         FROM public.ai_improvement_history
         WHERE user_id = $1 AND status = 'accepted'
         ORDER BY created_at DESC
         LIMIT $2",
    )
    .bind(uid)
    .bind(PER_SOURCE_LIMIT)
    .fetch_all(pool)
    .await?;

    let mut items: Vec<ActivityItem> = questions
        .into_iter()
        .map(|q| ActivityItem {
            kind: "coach",
            title: "Coach question".to_string(),
            detail: q.content,
            at: q.at,
            href: "/coach".to_string(),
        })
        .collect();
    items.extend(accepted.into_iter().map(|a| ActivityItem {
        kind: "coach",
        title: "Suggestion accepted".to_string(),
        detail: a.improvement_type.replace('_', " "),
        at: a.at,
        href: "/coach".to_string(),
    }));
    Ok(items)
}

fn build_recommendations(
    latest: Option<&LatestAnalysisRow>,
    counts: &Counts,
) -> Vec<Recommendation> {
    let mut out = Vec::new();
    let Some(a) = latest else {
        out.push(Recommendation {
            kind: "start",
            text: "Run your first resume check to get an ATS score and a list of gaps.".to_string(),
            href: "/check".to_string(),
        });
        return out;
    };

    if let Some(score) = a.score.filter(|s| *s < 70) {
        out.push(Recommendation {
            kind: "score",
            text: format!("Your latest score is {score}/100. Open the AI Coach for step-by-step improvements."),
            href: "/coach".to_string(),
        });
    }

    for section in json_strings(&a.missing_sections.0).into_iter().take(3) {
        out.push(Recommendation {
            kind: "section",
            text: format!("Add a \u{201c}{section}\u{201d} section if it truthfully describes you."),
            href: "/builder".to_string(),
        });
    }

    let keywords = json_strings(&a.missing_keywords.0);
    if !keywords.is_empty() {
        let shown: Vec<String> = keywords.into_iter().take(5).collect();
        out.push(Recommendation {
            kind: "keywords",
            text: format!(
                "Missing keywords: {}. Add a skill only if you have actually used it.",
                shown.join(", ")
            ),
            href: "/coach".to_string(),
        });
    }

    if counts.coach_questions == 0 {
        out.push(Recommendation {
            kind: "coach",
            text: "Ask the AI Coach to explain your score in plain words.".to_string(),
            href: "/coach".to_string(),
        });
    }

    if counts.job_applications_tracked == 0 {
        out.push(Recommendation {
            kind: "jobs",
            text: "Track a job application to follow your status and reminders.".to_string(),
            href: "/jobs".to_string(),
        });
    }

    out.truncate(MAX_RECOMMENDATIONS);
    out
}

async fn dashboard_overview(
    State(state): State<AppState>,
    user: AuthUser,
) -> Result<Json<Overview>, (StatusCode, Json<ApiError>)> {
    let pool = require_pool(&state)?;
    let uid = parse_uid(&user)?;
    let db_err = || err(StatusCode::INTERNAL_SERVER_ERROR, "Could not load the dashboard overview.");

    let counts = load_counts(pool, uid).await.map_err(|_| db_err())?;

    let latest: Option<LatestAnalysisRow> = sqlx::query_as::<_, LatestAnalysisRow>(
        "SELECT id, score, missing_sections, missing_keywords
         FROM public.analyses
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 1",
    )
    .bind(uid)
    .fetch_optional(pool)
    .await
    .map_err(|_| db_err())?;

    let mut activity: Vec<ActivityItem> = Vec::new();
    activity.extend(recent_checks(pool, uid).await.map_err(|_| db_err())?);
    activity.extend(recent_builder_edits(pool, uid).await.map_err(|_| db_err())?);
    activity.extend(recent_applications(pool, uid).await.map_err(|_| db_err())?);
    activity.extend(recent_coach_activity(pool, uid).await.map_err(|_| db_err())?);
    // ISO-8601 UTC timestamps sort correctly as text.
    activity.sort_by(|a, b| b.at.cmp(&a.at));
    activity.truncate(ACTIVITY_LIMIT);

    let recommendations = build_recommendations(latest.as_ref(), &counts);
    let latest_score = latest.as_ref().and_then(|a| a.score);

    Ok(Json(Overview {
        counts,
        latest_score,
        recent_activity: activity,
        recommendations,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_strings_reads_plain_strings_and_named_objects() {
        let v = serde_json::json!(["Docker", {"keyword": "Kubernetes"}, {"name": "CI/CD"}, 5, ""]);
        assert_eq!(json_strings(&v), vec!["Docker", "Kubernetes", "CI/CD"]);
    }

    #[test]
    fn recommendations_prompt_a_check_when_none_exists() {
        let counts = Counts {
            total_checks: 0,
            resumes_created: 0,
            ai_suggestions_accepted: 0,
            job_applications_tracked: 0,
            coach_questions: 0,
        };
        let recs = build_recommendations(None, &counts);
        assert_eq!(recs.len(), 1);
        assert_eq!(recs[0].href, "/check");
    }

    #[test]
    fn low_score_recommends_coach_and_never_invents_skills() {
        let latest = LatestAnalysisRow {
            id: Uuid::nil(),
            score: Some(55),
            missing_sections: SqlxJson(serde_json::json!(["Projects"])),
            missing_keywords: SqlxJson(serde_json::json!(["Docker"])),
        };
        let counts = Counts {
            total_checks: 1,
            resumes_created: 0,
            ai_suggestions_accepted: 0,
            job_applications_tracked: 0,
            coach_questions: 0,
        };
        let recs = build_recommendations(Some(&latest), &counts);
        assert!(recs.iter().any(|r| r.kind == "score"));
        let keyword_rec = recs.iter().find(|r| r.kind == "keywords").expect("keyword recommendation");
        assert!(keyword_rec.text.contains("only if you have actually used it"));
    }
}
