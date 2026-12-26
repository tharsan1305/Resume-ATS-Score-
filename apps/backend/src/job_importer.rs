use reqwest::header::USER_AGENT;
use serde::Serialize;
use serde_json::Value;
use std::net::IpAddr;
use std::time::Duration;

use crate::profile::validate_optional_url;

const MAX_HTML_BYTES: usize = 1_048_576; // 1 MB body cap

#[derive(Debug, Clone, Serialize)]
pub struct ExtractedJobData {
    pub company: String,
    pub role: String,
    pub external_job_id: String,
    pub location: String,
    pub employment_type: String,
    pub job_description: String,
    pub experience_requirements: String,
    pub required_skills: String,
    pub source_platform: String,
    pub job_posting_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportExtractionOutcome {
    pub ok: bool,
    pub fallback_reason: Option<String>,
    pub platform: String,
    pub job_posting_url: String,
    pub extracted: Option<ExtractedJobData>,
}

/// Detects the job board or portal from a public URL.
pub fn detect_platform(url: &str) -> &'static str {
    let lower = url.to_ascii_lowercase();
    if lower.contains("amazon.jobs") || lower.contains("jobs.amazon") {
        "Amazon Jobs"
    } else if lower.contains("linkedin.com") {
        "LinkedIn Jobs"
    } else if lower.contains("indeed.com") || lower.contains("indeed.co.") {
        "Indeed"
    } else if lower.contains("naukri.com") {
        "Naukri"
    } else if lower.contains("careers.microsoft.com") || lower.contains("jobs.careers.microsoft.com") {
        "Microsoft Careers"
    } else if lower.contains("careers.google.com") || lower.contains("google.com/about/careers") {
        "Google Careers"
    } else {
        "Company Portal"
    }
}

fn split_scheme_and_authority(url: &str) -> Option<(&str, &str, &str)> {
    let lower = url.to_ascii_lowercase();
    let (scheme, after_scheme) = if lower.starts_with("https://") {
        ("https", &url[8..])
    } else if lower.starts_with("http://") {
        ("http", &url[7..])
    } else {
        return None;
    };

    let path_start = after_scheme
        .find(['/', '?', '#'])
        .unwrap_or(after_scheme.len());
    let authority = &after_scheme[..path_start];
    let rest = &after_scheme[path_start..];
    Some((scheme, authority, rest))
}

fn is_blocked_ipv4(ip: std::net::Ipv4Addr) -> bool {
    let o = ip.octets();
    ip.is_loopback() // 127.0.0.0/8
        || ip.is_private() // 10/8, 172.16-31/12, 192.168/16
        || ip.is_link_local() // 169.254/16
        || ip.is_unspecified() // 0.0.0.0
        || (o[0] == 100 && (o[1] & 0b1100_0000) == 64) // 100.64.0.0/10 CGNAT
        || ip.is_multicast()
}

/// Returns true for any IP address that must never be fetched (private, loopback, link-local, etc.).
fn is_blocked_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_blocked_ipv4(v4),
        IpAddr::V6(v6) => {
            if v6.is_loopback() || v6.is_unspecified() || v6.is_multicast() {
                return true;
            }
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_blocked_ipv4(v4);
            }
            let seg0 = v6.segments()[0];
            // fc00::/7 unique local, fe80::/10 link-local
            (seg0 & 0xfe00) == 0xfc00 || (seg0 & 0xffc0) == 0xfe80
        }
    }
}

fn is_blocked_host(host: &str) -> bool {
    let h = host.trim().trim_matches(|c| c == '[' || c == ']').to_ascii_lowercase();
    if h.is_empty()
        || h == "localhost"
        || h.ends_with(".localhost")
        || h.ends_with(".local")
        || h.ends_with(".internal")
        || h == "::1"
    {
        return true;
    }

    if let Ok(ip) = h.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => is_blocked_ipv4(v4),
            IpAddr::V6(v6) => {
                if v6.is_loopback() || v6.is_unspecified() || v6.is_multicast() {
                    return true;
                }
                if let Some(v4) = v6.to_ipv4_mapped() {
                    return is_blocked_ipv4(v4);
                }
                let seg0 = v6.segments()[0];
                // fc00::/7 unique local, fe80::/10 link-local
                (seg0 & 0xfe00) == 0xfc00 || (seg0 & 0xffc0) == 0xfe80
            }
        };
    }

    false
}

/// Validates a public HTTP/HTTPS job posting URL and blocks SSRF targets.
pub fn validate_public_import_url(raw: &str) -> Result<String, &'static str> {
    let cleaned = validate_optional_url(raw)?;
    if cleaned.is_empty() {
        return Err("Job posting URL is required.");
    }

    let (_, authority, _) =
        split_scheme_and_authority(&cleaned).ok_or("Job posting URL must start with http:// or https://.")?;

    if authority.is_empty() || authority.contains('@') {
        return Err("Invalid job posting URL authority.");
    }

    // Parse host and optional port, supporting bracketed IPv6 literals.
    let (host, port_opt) = if authority.starts_with('[') {
        let end_bracket = authority.find(']').ok_or("Invalid IPv6 host in URL.")?;
        let host_part = &authority[..=end_bracket];
        let remainder = &authority[end_bracket + 1..];
        if remainder.is_empty() {
            (host_part, None)
        } else if let Some(port_str) = remainder.strip_prefix(':') {
            (host_part, Some(port_str))
        } else {
            return Err("Invalid host/port in URL.");
        }
    } else if let Some((host_part, port_str)) = authority.rsplit_once(':') {
        (host_part, Some(port_str))
    } else {
        (authority, None)
    };

    if let Some(port_str) = port_opt {
        let port: u16 = port_str.parse().map_err(|_| "Invalid port in job posting URL.")?;
        if port != 80 && port != 443 {
            return Err("Only standard HTTP (80) and HTTPS (443) ports are allowed.");
        }
    }

    if is_blocked_host(host) {
        return Err("Private, local, or internal network URLs are not allowed.");
    }

    Ok(cleaned)
}

/// Evaluates `robots.txt` content for `User-agent: *` rules against `path`.
pub fn parse_robots_allows(robots_txt: &str, path: &str) -> bool {
    let target_path = if path.is_empty() { "/" } else { path };
    let mut in_wildcard_group = false;
    let mut saw_rule_in_group = false;
    let mut longest_disallow: Option<usize> = None;
    let mut longest_allow: Option<usize> = None;

    for raw_line in robots_txt.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            in_wildcard_group = false;
            saw_rule_in_group = false;
            continue;
        }

        let Some((key_raw, val_raw)) = line.split_once(':') else {
            continue;
        };
        let key = key_raw.trim().to_ascii_lowercase();
        let val = val_raw.trim();

        match key.as_str() {
            "user-agent" => {
                if saw_rule_in_group {
                    in_wildcard_group = false;
                    saw_rule_in_group = false;
                }
                if val == "*" {
                    in_wildcard_group = true;
                }
            }
            "disallow" if in_wildcard_group => {
                saw_rule_in_group = true;
                if !val.is_empty() && target_path.starts_with(val) {
                    let len = val.len();
                    if longest_disallow.is_none_or(|prev| len > prev) {
                        longest_disallow = Some(len);
                    }
                }
            }
            "allow" if in_wildcard_group => {
                saw_rule_in_group = true;
                if !val.is_empty() && target_path.starts_with(val) {
                    let len = val.len();
                    if longest_allow.is_none_or(|prev| len > prev) {
                        longest_allow = Some(len);
                    }
                }
            }
            _ => {
                if in_wildcard_group {
                    saw_rule_in_group = true;
                }
            }
        }
    }

    match (longest_disallow, longest_allow) {
        (None, _) => true,
        (Some(d), Some(a)) => a >= d,
        (Some(_), None) => false,
    }
}

/// Resolves the host via DNS and rejects any private, loopback, link-local, or reserved IP
/// (prevents DNS rebinding / `localtest.me` SSRF).
async fn resolve_public_socket_addr(
    url: &str,
) -> Result<(String, std::net::SocketAddr), &'static str> {
    let Some((scheme, authority, _)) = split_scheme_and_authority(url) else {
        return Err("Invalid URL.");
    };
    let default_port: u16 = if scheme.eq_ignore_ascii_case("https") {
        443
    } else {
        80
    };
    let (host, port) = if authority.starts_with('[') {
        if let Some((h, p)) = authority.rsplit_once("]:") {
            let port_num = p.parse::<u16>().unwrap_or(default_port);
            (h.trim_start_matches('[').to_string(), port_num)
        } else {
            (authority.trim_matches(['[', ']']).to_string(), default_port)
        }
    } else if let Some((h, p)) = authority.split_once(':') {
        (h.to_string(), p.parse::<u16>().unwrap_or(default_port))
    } else {
        (authority.to_string(), default_port)
    };

    let addrs = tokio::net::lookup_host((host.as_str(), port))
        .await
        .map_err(|_| "Could not resolve host for this job URL.")?;

    let mut chosen: Option<std::net::SocketAddr> = None;
    for addr in addrs {
        if is_blocked_ip(addr.ip()) {
            return Err("Resolved IP address is private or reserved and cannot be imported.");
        }
        if chosen.is_none() {
            chosen = Some(addr);
        }
    }

    let addr = chosen.ok_or("No public IP address found for this host.")?;
    Ok((host, addr))
}

/// Performs an SSRF-safe HTTP GET with `Policy::none()` and pinned DNS resolution on every hop
/// (up to 3 redirects, re-validating URL + resolved IP on each hop).
async fn safe_public_get(
    raw_url: &str,
    timeout: Duration,
) -> Result<reqwest::Response, &'static str> {
    let mut current = validate_public_import_url(raw_url)?;

    for _hop in 0..=3 {
        let (host, addr) = resolve_public_socket_addr(&current).await?;
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(timeout)
            .resolve(&host, addr)
            .build()
            .map_err(|_| "Could not initialize HTTP client.")?;

        let resp = client
            .get(&current)
            .header(USER_AGENT, "ATSResumeCheckerJobImporter/1.0")
            .send()
            .await
            .map_err(|_| "Could not reach the job posting URL.")?;

        if resp.status().is_redirection() {
            let loc = resp
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .ok_or("Redirect missing Location header.")?;

            let base = reqwest::Url::parse(&current).map_err(|_| "Invalid base URL.")?;
            let next_url = base
                .join(loc)
                .map_err(|_| "Invalid redirect URL.")?
                .to_string();
            current = validate_public_import_url(&next_url)?;
            continue;
        }

        return Ok(resp);
    }

    Err("Too many redirects while fetching job URL.")
}

/// Checks `{scheme}://{authority}/robots.txt` with a 4-second timeout.
/// Returns `true` if allowed or if `robots.txt` is 404/unavailable; `false` if explicitly disallowed.
pub async fn is_robots_allowed(_http: &reqwest::Client, url: &str) -> bool {
    let Some((scheme, authority, rest)) = split_scheme_and_authority(url) else {
        return false;
    };
    let path = if rest.is_empty() { "/" } else { rest };
    let robots_url = format!("{scheme}://{authority}/robots.txt");

    let Ok(resp) = safe_public_get(&robots_url, Duration::from_secs(4)).await else {
        return true;
    };

    if !resp.status().is_success() {
        return true;
    }

    let Ok(body) = resp.text().await else {
        return true;
    };

    parse_robots_allows(&body, path)
}

fn contains_antibot_or_captcha(html: &str) -> bool {
    let lower = html.to_ascii_lowercase();
    let markers = [
        "captcha",
        "verify you are human",
        "cloudflare",
        "access denied",
        "cf-chl-bypass",
        "g-recaptcha",
        "hcaptcha",
        "turnstile",
        "bot detection",
        "please enable javascript and cookies",
    ];
    markers.iter().any(|m| lower.contains(m))
}

fn decode_basic_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
}

/// Strips HTML tags safely into normalized plain text.
pub fn strip_html_tags(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut in_tag = false;
    let mut last_was_space = false;

    for ch in raw.chars() {
        match ch {
            '<' => {
                in_tag = true;
                if !last_was_space && !out.is_empty() {
                    out.push(' ');
                    last_was_space = true;
                }
            }
            '>' => {
                in_tag = false;
            }
            _ if !in_tag => {
                if ch.is_whitespace() {
                    if !last_was_space && !out.is_empty() {
                        out.push(' ');
                        last_was_space = true;
                    }
                } else {
                    out.push(ch);
                    last_was_space = false;
                }
            }
            _ => {}
        }
    }

    decode_basic_entities(out.trim())
}

fn extract_tag_inner(html: &str, open_prefix: &str, close_tag: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    let start_idx = lower.find(&open_prefix.to_ascii_lowercase())?;
    let after_open = html[start_idx..].find('>')? + start_idx + 1;
    let end_rel = lower[after_open..].find(&close_tag.to_ascii_lowercase())?;
    Some(html[after_open..after_open + end_rel].trim().to_string())
}

fn extract_attr(tag: &str, attr_name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let patterns = [format!("{attr_name}=\""), format!("{attr_name}='")];
    for pat in patterns {
        if let Some(pos) = lower.find(&pat) {
            let quote = pat.chars().last().unwrap();
            let val_start = pos + pat.len();
            if let Some(val_end_rel) = tag[val_start..].find(quote) {
                return Some(decode_basic_entities(tag[val_start..val_start + val_end_rel].trim()));
            }
        }
    }
    None
}

fn extract_meta_content(html: &str, target_key: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    let target_lower = target_key.to_ascii_lowercase();
    let mut idx = 0;
    while let Some(pos) = lower[idx..].find("<meta") {
        let abs_start = idx + pos;
        let Some(end_rel) = html[abs_start..].find('>') else {
            break;
        };
        let tag = &html[abs_start..=abs_start + end_rel];
        let prop = extract_attr(tag, "property").unwrap_or_default().to_ascii_lowercase();
        let name = extract_attr(tag, "name").unwrap_or_default().to_ascii_lowercase();
        if prop == target_lower || name == target_lower {
            if let Some(content) = extract_attr(tag, "content") {
                let cleaned = strip_html_tags(&content);
                if !cleaned.is_empty() {
                    return Some(cleaned);
                }
            }
        }
        idx = abs_start + end_rel + 1;
    }
    None
}

fn find_job_posting_json_ld(value: &Value) -> Option<&Value> {
    match value {
        Value::Object(map) => {
            if let Some(ty) = map.get("@type") {
                let is_job_posting = match ty {
                    Value::String(s) => s.eq_ignore_ascii_case("JobPosting"),
                    Value::Array(arr) => arr
                        .iter()
                        .any(|v| v.as_str().is_some_and(|s| s.eq_ignore_ascii_case("JobPosting"))),
                    _ => false,
                };
                if is_job_posting {
                    return Some(value);
                }
            }
            if let Some(graph) = map.get("@graph") {
                if let Some(found) = find_job_posting_json_ld(graph) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(arr) => arr.iter().find_map(find_job_posting_json_ld),
        _ => None,
    }
}

fn extract_json_ld_blocks(html: &str) -> Vec<Value> {
    let lower = html.to_ascii_lowercase();
    let mut results = Vec::new();
    let mut idx = 0;

    while let Some(pos) = lower[idx..].find("<script") {
        let abs_start = idx + pos;
        let Some(tag_end_rel) = html[abs_start..].find('>') else {
            break;
        };
        let open_tag = &lower[abs_start..=abs_start + tag_end_rel];
        let body_start = abs_start + tag_end_rel + 1;
        let Some(close_rel) = lower[body_start..].find("</script>") else {
            break;
        };
        if open_tag.contains("application/ld+json") {
            let raw_json = html[body_start..body_start + close_rel].trim();
            if let Ok(parsed) = serde_json::from_str::<Value>(raw_json) {
                results.push(parsed);
            }
        }
        idx = body_start + close_rel + 9;
    }

    results
}

fn value_as_clean_string(val: &Value) -> String {
    match val {
        Value::String(s) => strip_html_tags(s),
        Value::Number(n) => n.to_string(),
        Value::Array(arr) => arr
            .iter()
            .map(value_as_clean_string)
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(", "),
        Value::Object(map) => {
            if let Some(name) = map.get("name").or_else(|| map.get("value")) {
                return value_as_clean_string(name);
            }
            String::new()
        }
        _ => String::new(),
    }
}

fn extract_location_from_json_ld(jp: &Value) -> String {
    let Some(loc) = jp.get("jobLocation") else {
        return String::new();
    };
    let first = match loc {
        Value::Array(arr) => arr.first().unwrap_or(loc),
        _ => loc,
    };
    if let Some(addr) = first.get("address") {
        if let Some(s) = addr.as_str() {
            return strip_html_tags(s);
        }
        let parts = ["addressLocality", "addressRegion", "addressCountry"]
            .iter()
            .filter_map(|k| addr.get(*k).map(value_as_clean_string))
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>();
        if !parts.is_empty() {
            return parts.join(", ");
        }
    }
    value_as_clean_string(first)
}

fn extract_external_job_id_from_url(url: &str) -> String {
    // Common numeric or alphanumeric IDs in job URLs (e.g., /jobs/123456 or ?gh_jid=12345)
    for segment in url.split(['/', '?', '&', '=']).rev() {
        let trimmed = segment.trim();
        if trimmed.len() >= 5
            && trimmed.len() <= 32
            && trimmed.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
            && trimmed.chars().any(|c| c.is_ascii_digit())
        {
            return trimmed.to_string();
        }
    }
    String::new()
}

/// Pure HTML parser for JobPosting JSON-LD, OpenGraph tags, and `<title>`.
pub fn extract_job_from_html(html: &str, url: &str) -> ImportExtractionOutcome {
    let platform = detect_platform(url).to_string();

    if contains_antibot_or_captcha(html) {
        return ImportExtractionOutcome {
            ok: false,
            fallback_reason: Some(
                "This job portal presented an anti-bot or CAPTCHA challenge. Please use Manual Entry."
                    .to_string(),
            ),
            platform,
            job_posting_url: url.to_string(),
            extracted: None,
        };
    }

    let mut company = String::new();
    let mut role = String::new();
    let mut external_job_id = String::new();
    let mut location = String::new();
    let mut employment_type = String::new();
    let mut job_description = String::new();
    let mut experience_requirements = String::new();
    let mut required_skills = String::new();

    for block in extract_json_ld_blocks(html) {
        if let Some(jp) = find_job_posting_json_ld(&block) {
            if let Some(title) = jp.get("title") {
                role = value_as_clean_string(title);
            }
            if let Some(org) = jp.get("hiringOrganization") {
                company = value_as_clean_string(org);
            }
            if let Some(id_val) = jp.get("identifier") {
                external_job_id = value_as_clean_string(id_val);
            }
            let loc = extract_location_from_json_ld(jp);
            if !loc.is_empty() {
                location = loc;
            }
            if let Some(emp) = jp.get("employmentType") {
                employment_type = value_as_clean_string(emp);
            }
            if let Some(desc) = jp.get("description") {
                job_description = value_as_clean_string(desc);
            }
            if let Some(exp) = jp.get("experienceRequirements") {
                experience_requirements = value_as_clean_string(exp);
            }
            if let Some(skills) = jp.get("skills") {
                required_skills = value_as_clean_string(skills);
            }
            break;
        }
    }

    if role.is_empty() {
        role = extract_meta_content(html, "og:title")
            .or_else(|| extract_tag_inner(html, "<title", "</title>").map(|t| strip_html_tags(&t)))
            .unwrap_or_default();
    }
    if company.is_empty() {
        company = extract_meta_content(html, "og:site_name").unwrap_or_default();
    }
    if job_description.is_empty() {
        job_description = extract_meta_content(html, "og:description")
            .or_else(|| extract_meta_content(html, "description"))
            .unwrap_or_default();
    }
    if external_job_id.is_empty() {
        external_job_id = extract_external_job_id_from_url(url);
    }

    let extracted = ExtractedJobData {
        company: company.chars().take(150).collect(),
        role: role.chars().take(150).collect(),
        external_job_id: external_job_id.chars().take(120).collect(),
        location: location.chars().take(150).collect(),
        employment_type: employment_type.chars().take(80).collect(),
        job_description: job_description.chars().take(12000).collect(),
        experience_requirements: experience_requirements.chars().take(1000).collect(),
        required_skills: required_skills.chars().take(2000).collect(),
        source_platform: platform.clone(),
        job_posting_url: url.to_string(),
    };

    ImportExtractionOutcome {
        ok: true,
        fallback_reason: None,
        platform,
        job_posting_url: url.to_string(),
        extracted: Some(extracted),
    }
}

/// Validates a public URL, checks `robots.txt`, fetches up to 1 MB of HTML,
/// and returns an honest extraction or `fallback_to_manual` outcome.
pub async fn fetch_and_extract_job(
    http: &reqwest::Client,
    raw_url: &str,
) -> ImportExtractionOutcome {
    let url = match validate_public_import_url(raw_url) {
        Ok(u) => u,
        Err(reason) => {
            return ImportExtractionOutcome {
                ok: false,
                fallback_reason: Some(reason.to_string()),
                platform: detect_platform(raw_url).to_string(),
                job_posting_url: raw_url.trim().to_string(),
                extracted: None,
            };
        }
    };

    let platform = detect_platform(&url).to_string();

    if !is_robots_allowed(http, &url).await {
        return ImportExtractionOutcome {
            ok: false,
            fallback_reason: Some(
                "This site's robots.txt disallows automated fetching. Please use Manual Entry."
                    .to_string(),
            ),
            platform,
            job_posting_url: url,
            extracted: None,
        };
    }

    let resp = match safe_public_get(&url, Duration::from_secs(10)).await {
        Ok(r) => r,
        Err(reason) => {
            return ImportExtractionOutcome {
                ok: false,
                fallback_reason: Some(format!("{reason} Please use Manual Entry.")),
                platform,
                job_posting_url: url,
                extracted: None,
            };
        }
    };

    let status = resp.status();
    if matches!(status.as_u16(), 401 | 403 | 429) {
        return ImportExtractionOutcome {
            ok: false,
            fallback_reason: Some(format!(
                "The job portal returned HTTP {} (login or anti-bot protection). Please use Manual Entry.",
                status.as_u16()
            )),
            platform,
            job_posting_url: url,
            extracted: None,
        };
    }

    if !status.is_success() {
        return ImportExtractionOutcome {
            ok: false,
            fallback_reason: Some(format!(
                "The job portal returned HTTP {}. Please use Manual Entry.",
                status.as_u16()
            )),
            platform,
            job_posting_url: url,
            extracted: None,
        };
    }

    let bytes = match resp.bytes().await {
        Ok(b) => b,
        Err(_) => {
            return ImportExtractionOutcome {
                ok: false,
                fallback_reason: Some(
                    "Failed to read the job posting page. Please use Manual Entry.".to_string(),
                ),
                platform,
                job_posting_url: url,
                extracted: None,
            };
        }
    };

    let capped = if bytes.len() > MAX_HTML_BYTES {
        &bytes[..MAX_HTML_BYTES]
    } else {
        &bytes[..]
    };
    let html = String::from_utf8_lossy(capped);
    extract_job_from_html(&html, &url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_known_job_platforms() {
        assert_eq!(detect_platform("https://www.amazon.jobs/en/jobs/2849101"), "Amazon Jobs");
        assert_eq!(detect_platform("https://www.linkedin.com/jobs/view/12345"), "LinkedIn Jobs");
        assert_eq!(detect_platform("https://www.indeed.com/viewjob?jk=abc123"), "Indeed");
        assert_eq!(detect_platform("https://www.naukri.com/job-listings-123"), "Naukri");
        assert_eq!(
            detect_platform("https://jobs.careers.microsoft.com/global/en/job/1792000"),
            "Microsoft Careers"
        );
        assert_eq!(
            detect_platform("https://www.google.com/about/careers/applications/jobs/results/123"),
            "Google Careers"
        );
        assert_eq!(detect_platform("https://careers.acme.io/roles/backend"), "Company Portal");
    }

    #[test]
    fn blocks_ssrf_and_invalid_ports() {
        assert!(validate_public_import_url("").is_err());
        assert!(validate_public_import_url("http://localhost:3000/job").is_err());
        assert!(validate_public_import_url("http://127.0.0.1/job").is_err());
        assert!(validate_public_import_url("http://10.0.0.5/job").is_err());
        assert!(validate_public_import_url("http://172.16.1.1/job").is_err());
        assert!(validate_public_import_url("http://192.168.1.10/job").is_err());
        assert!(validate_public_import_url("http://169.254.169.254/latest/meta-data").is_err());
        assert!(validate_public_import_url("http://0.0.0.0/job").is_err());
        assert!(validate_public_import_url("http://[::1]/job").is_err());
        assert!(validate_public_import_url("https://service.internal/job").is_err());
        assert!(validate_public_import_url("https://printer.local/job").is_err());
        assert!(validate_public_import_url("https://example.com:8443/job").is_err());
        assert!(validate_public_import_url("https://careers.example.com/jobs/123").is_ok());
    }

    #[test]
    fn parses_robots_txt_disallow_rules() {
        let robots = "\
User-agent: *
Disallow: /jobs/private/
Allow: /jobs/private/public-role
Disallow: /admin

User-agent: Googlebot
Disallow: /
";
        assert!(!parse_robots_allows(robots, "/jobs/private/123"));
        assert!(parse_robots_allows(robots, "/jobs/private/public-role"));
        assert!(!parse_robots_allows(robots, "/admin/panel"));
        assert!(parse_robots_allows(robots, "/jobs/engineering/42"));
    }

    #[test]
    fn extracts_json_ld_job_posting_and_strips_html() {
        let html = r#"
        <!doctype html>
        <html>
          <head>
            <script type="application/ld+json">
            {
              "@context": "https://schema.org/",
              "@type": "JobPosting",
              "title": "Software Development Engineer",
              "hiringOrganization": { "@type": "Organization", "name": "Acme Cloud" },
              "identifier": { "@type": "PropertyValue", "value": "JOB-98765" },
              "employmentType": "FULL_TIME",
              "experienceRequirements": "2+ years of backend engineering",
              "skills": ["Rust", "PostgreSQL", "AWS"],
              "jobLocation": {
                "@type": "Place",
                "address": {
                  "@type": "PostalAddress",
                  "addressLocality": "Bengaluru",
                  "addressRegion": "KA",
                  "addressCountry": "IN"
                }
              },
              "description": "<p>Build <strong>scalable</strong> APIs &amp; services.</p>"
            }
            </script>
          </head>
          <body></body>
        </html>
        "#;

        let outcome = extract_job_from_html(html, "https://careers.acme.io/jobs/98765");
        assert!(outcome.ok);
        let data = outcome.extracted.expect("expected extracted job data");
        assert_eq!(data.company, "Acme Cloud");
        assert_eq!(data.role, "Software Development Engineer");
        assert_eq!(data.external_job_id, "JOB-98765");
        assert_eq!(data.location, "Bengaluru, KA, IN");
        assert_eq!(data.employment_type, "FULL_TIME");
        assert_eq!(data.experience_requirements, "2+ years of backend engineering");
        assert_eq!(data.required_skills, "Rust, PostgreSQL, AWS");
        assert_eq!(data.job_description, "Build scalable APIs & services.");
    }

    #[test]
    fn returns_honest_fallback_on_captcha_or_block_markers() {
        let html = r#"<html><title>Attention Required! | Cloudflare</title><body>Please verify you are human via CAPTCHA.</body></html>"#;
        let outcome = extract_job_from_html(html, "https://www.indeed.com/viewjob?jk=abc123");
        assert!(!outcome.ok);
        assert!(outcome.extracted.is_none());
        assert!(outcome
            .fallback_reason
            .unwrap_or_default()
            .contains("Manual Entry"));
    }
}
