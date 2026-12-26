use axum::http::StatusCode;
use quick_xml::{events::Event, Reader};
use serde::{Deserialize, Serialize};
use std::io::{Cursor, Read};
use uuid::Uuid;
use zip::ZipArchive;

use crate::scoring::MAX_INPUT_CHARS;

pub const MAX_UPLOAD_BYTES: usize = 2 * 1024 * 1024; // 2 MB
const MAX_XML_PART_BYTES: u64 = 5 * 1024 * 1024; // 5 MB zip-bomb guard per XML part
const SHORT_RESUME_WORD_THRESHOLD: usize = 40;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ResumeFileType {
    Pdf,
    Docx,
}

impl ResumeFileType {
    pub fn extension(self) -> &'static str {
        match self {
            ResumeFileType::Pdf => "pdf",
            ResumeFileType::Docx => "docx",
        }
    }

    pub fn mime_type(self) -> &'static str {
        match self {
            ResumeFileType::Pdf => "application/pdf",
            ResumeFileType::Docx => {
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExtractionQuality {
    pub char_count: usize,
    pub word_count: usize,
    pub line_count: usize,
    pub page_count: Option<usize>,
    pub garbled_char_count: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtractionResult {
    pub text: String,
    pub quality: ExtractionQuality,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParseError {
    pub code: &'static str,
    pub message: &'static str,
    pub status: StatusCode,
}

impl ParseError {
    fn new(code: &'static str, status: StatusCode, message: &'static str) -> Self {
        Self {
            code,
            message,
            status,
        }
    }
}

/// Removes folder paths and unsafe characters from uploaded filenames to prevent path traversal.
pub fn sanitize_file_name(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("resume");
    let cleaned: String = base
        .replace("..", "")
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, '.' | '-' | '_' | ' '))
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "resume".to_string()
    } else {
        trimmed.chars().take(120).collect()
    }
}

/// Produces a URL-safe filename segment for Supabase Storage keys.
pub fn sanitize_storage_segment(file_name: &str, fallback_ext: &str) -> String {
    let safe = sanitize_file_name(file_name);
    let url_safe: String = safe
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let collapsed = url_safe
        .trim_matches(|c| c == '.' || c == '_')
        .to_string();
    if collapsed.is_empty() {
        format!("resume.{fallback_ext}")
    } else {
        collapsed.chars().take(100).collect()
    }
}

/// Private Storage path format: {user_id}/{resume_id}/{safe_filename}
pub fn build_storage_path(
    user_id: Uuid,
    resume_id: Uuid,
    file_name: &str,
    file_type: ResumeFileType,
) -> String {
    let seg = sanitize_storage_segment(file_name, file_type.extension());
    format!("{user_id}/{resume_id}/{seg}")
}

/// Validates file size, extension, optional MIME type, magic bytes, and DOCX container structure.
pub fn validate_file(
    file_name: &str,
    content_type: Option<&str>,
    bytes: &[u8],
) -> Result<ResumeFileType, ParseError> {
    if bytes.is_empty() {
        return Err(ParseError::new(
            "empty_file",
            StatusCode::BAD_REQUEST,
            "The uploaded file is empty. Please choose a valid PDF or DOCX resume.",
        ));
    }
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(ParseError::new(
            "file_too_large",
            StatusCode::PAYLOAD_TOO_LARGE,
            "File is too large. Maximum allowed size is 2 MB.",
        ));
    }

    let lower_name = file_name.to_lowercase();
    let is_pdf_ext = lower_name.ends_with(".pdf");
    let is_docx_ext = lower_name.ends_with(".docx");

    if lower_name.ends_with(".doc") {
        return Err(ParseError::new(
            "unsupported_format",
            StatusCode::BAD_REQUEST,
            "Legacy .doc files are not supported. Please save your resume as .docx or .pdf and upload again.",
        ));
    }
    if !is_pdf_ext && !is_docx_ext {
        return Err(ParseError::new(
            "unsupported_format",
            StatusCode::BAD_REQUEST,
            "Only PDF (.pdf) and DOCX (.docx) files are allowed.",
        ));
    }

    // Explicitly block PE/EXE executables renamed to .pdf or .docx.
    if bytes.starts_with(b"MZ") {
        return Err(ParseError::new(
            "invalid_signature",
            StatusCode::BAD_REQUEST,
            "This file is an executable, not a valid resume document.",
        ));
    }

    if is_pdf_ext {
        if !bytes.starts_with(b"%PDF-") {
            return Err(ParseError::new(
                "invalid_signature",
                StatusCode::BAD_REQUEST,
                "Invalid PDF file signature. Please upload a real PDF document.",
            ));
        }
        if let Some(ct) = content_type {
            let ct_low = ct.to_lowercase();
            if !ct_low.is_empty()
                && !ct_low.contains("pdf")
                && !ct_low.contains("octet-stream")
            {
                return Err(ParseError::new(
                    "invalid_mime",
                    StatusCode::BAD_REQUEST,
                    "Invalid MIME type for a PDF file.",
                ));
            }
        }
        return Ok(ResumeFileType::Pdf);
    }

    // Check DOCX magic bytes: ZIP local file header PK\x03\x04
    if !bytes.starts_with(&[0x50, 0x4B, 0x03, 0x04]) {
        return Err(ParseError::new(
            "invalid_signature",
            StatusCode::BAD_REQUEST,
            "Invalid DOCX file signature. Please upload a real Word (.docx) document.",
        ));
    }
    if let Some(ct) = content_type {
        let ct_low = ct.to_lowercase();
        if !ct_low.is_empty()
            && !ct_low.contains("wordprocessingml")
            && !ct_low.contains("officedocument")
            && !ct_low.contains("zip")
            && !ct_low.contains("octet-stream")
        {
            return Err(ParseError::new(
                "invalid_mime",
                StatusCode::BAD_REQUEST,
                "Invalid MIME type for a DOCX file.",
            ));
        }
    }

    // Verify DOCX actually contains word/document.xml (rejects plain ZIPs renamed to .docx).
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(|_| {
        ParseError::new(
            "corrupted_file",
            StatusCode::UNPROCESSABLE_ENTITY,
            "Could not open DOCX archive. The file may be corrupted.",
        )
    })?;
    if archive.by_name("word/document.xml").is_err() {
        return Err(ParseError::new(
            "invalid_signature",
            StatusCode::BAD_REQUEST,
            "This ZIP file is not a valid DOCX resume (missing word/document.xml).",
        ));
    }

    Ok(ResumeFileType::Docx)
}

/// Extracts plain text and quality metadata from validated PDF or DOCX bytes.
/// Never logs resume contents.
pub fn extract_resume(bytes: &[u8], file_type: ResumeFileType) -> Result<ExtractionResult, ParseError> {
    let (raw_text, page_count) = match file_type {
        ResumeFileType::Pdf => extract_pdf_text(bytes)?,
        ResumeFileType::Docx => (extract_docx_text(bytes)?, None),
    };

    let normalized = normalize_text(&raw_text);
    if normalized.is_empty() {
        return Err(match file_type {
            ResumeFileType::Pdf => ParseError::new(
                "scanned_pdf",
                StatusCode::UNPROCESSABLE_ENTITY,
                "No readable text was found in this PDF. It appears to be a scanned image or image-only PDF. OCR is not enabled yet — please upload a text-based PDF or use Paste Resume Text.",
            ),
            ResumeFileType::Docx => ParseError::new(
                "empty_text",
                StatusCode::UNPROCESSABLE_ENTITY,
                "No readable text was found in this DOCX document. Please check the file or paste your resume text instead.",
            ),
        });
    }

    if normalized.chars().count() > MAX_INPUT_CHARS {
        return Err(ParseError::new(
            "text_too_large",
            StatusCode::PAYLOAD_TOO_LARGE,
            "Extracted resume text exceeds 50,000 characters. Please upload a shorter resume.",
        ));
    }

    let quality = assess_extraction_quality(&normalized, page_count);
    Ok(ExtractionResult {
        text: normalized,
        quality,
    })
}

/// Backwards-compatible wrapper returning only the extracted text.
#[allow(dead_code)]
pub fn extract_resume_text(bytes: &[u8], file_type: ResumeFileType) -> Result<String, &'static str> {
    extract_resume(bytes, file_type)
        .map(|r| r.text)
        .map_err(|e| e.message)
}

fn contains_bytes(haystack: &[u8], needle: &[u8]) -> bool {
    if needle.is_empty() || haystack.len() < needle.len() {
        return false;
    }
    haystack.windows(needle.len()).any(|w| w == needle)
}

fn is_pdf_encrypted(bytes: &[u8]) -> bool {
    // Standard PDF encryption dictionaries reference /Encrypt.
    contains_bytes(bytes, b"/Encrypt")
}

fn estimate_pdf_page_count(bytes: &[u8]) -> Option<usize> {
    let text = String::from_utf8_lossy(bytes);
    let mut count = 0usize;
    let mut rest: &str = &text;
    while let Some(pos) = rest.find("/Type") {
        let after = rest[pos + 5..].trim_start();
        if let Some(after_page) = after.strip_prefix("/Page") {
            let next_ch = after_page.chars().next();
            // Exclude "/Pages" parent tree nodes.
            if next_ch != Some('s') {
                count += 1;
            }
        }
        rest = &rest[pos + 5..];
    }
    if count > 0 {
        Some(count)
    } else {
        None
    }
}

fn extract_pdf_text(bytes: &[u8]) -> Result<(String, Option<usize>), ParseError> {
    if is_pdf_encrypted(bytes) {
        return Err(ParseError::new(
            "encrypted_pdf",
            StatusCode::UNPROCESSABLE_ENTITY,
            "This PDF is password-protected or encrypted. Please export an unlocked text-based PDF or paste your resume text instead.",
        ));
    }

    let page_count = estimate_pdf_page_count(bytes);
    let owned = bytes.to_vec();
    let result = std::panic::catch_unwind(move || pdf_extract::extract_text_from_mem(&owned));

    match result {
        Ok(Ok(text)) => Ok((text, page_count)),
        Ok(Err(err)) => {
            let err_low = err.to_string().to_lowercase();
            if err_low.contains("encrypt") || err_low.contains("password") {
                return Err(ParseError::new(
                    "encrypted_pdf",
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "This PDF is password-protected or encrypted. Please export an unlocked text-based PDF or paste your resume text instead.",
                ));
            }
            Err(ParseError::new(
                "corrupted_file",
                StatusCode::UNPROCESSABLE_ENTITY,
                "Could not read text from this PDF file. It may be corrupted or use an unsupported encoding. Try re-exporting it or paste your resume text.",
            ))
        }
        Err(_) => Err(ParseError::new(
            "corrupted_file",
            StatusCode::UNPROCESSABLE_ENTITY,
            "Could not parse this PDF file safely. Please try re-exporting a standard PDF or paste your resume text.",
        )),
    }
}

fn read_zip_xml_string(archive: &mut ZipArchive<Cursor<&[u8]>>, name: &str) -> Result<String, ParseError> {
    let mut part = archive.by_name(name).map_err(|_| {
        ParseError::new(
            "corrupted_file",
            StatusCode::UNPROCESSABLE_ENTITY,
            "Could not read XML part inside DOCX resume.",
        )
    })?;

    let mut xml_bytes = Vec::new();
    part.by_ref()
        .take(MAX_XML_PART_BYTES)
        .read_to_end(&mut xml_bytes)
        .map_err(|_| {
            ParseError::new(
                "corrupted_file",
                StatusCode::UNPROCESSABLE_ENTITY,
                "Could not read content from DOCX document.",
            )
        })?;

    String::from_utf8(xml_bytes).map_err(|_| {
        ParseError::new(
            "corrupted_file",
            StatusCode::UNPROCESSABLE_ENTITY,
            "DOCX document text is not valid UTF-8.",
        )
    })
}

fn extract_docx_text(bytes: &[u8]) -> Result<String, ParseError> {
    let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(|_| {
        ParseError::new(
            "corrupted_file",
            StatusCode::UNPROCESSABLE_ENTITY,
            "Could not open DOCX archive. The file may be corrupted.",
        )
    })?;

    // Collect optional header/footer XML names so contact info placed in headers is preserved.
    let mut headers = Vec::new();
    let mut footers = Vec::new();
    for i in 0..archive.len() {
        if let Ok(file) = archive.by_index(i) {
            let name = file.name().to_string();
            if name.starts_with("word/header") && name.ends_with(".xml") {
                headers.push(name);
            } else if name.starts_with("word/footer") && name.ends_with(".xml") {
                footers.push(name);
            }
        }
    }
    headers.sort();
    footers.sort();

    let mut sections = Vec::new();

    for h in headers {
        if let Ok(xml) = read_zip_xml_string(&mut archive, &h) {
            if let Ok(text) = parse_wordprocessing_xml(&xml) {
                if !text.trim().is_empty() {
                    sections.push(text);
                }
            }
        }
    }

    let doc_xml = read_zip_xml_string(&mut archive, "word/document.xml").map_err(|_| {
        ParseError::new(
            "invalid_signature",
            StatusCode::BAD_REQUEST,
            "This ZIP file is not a valid DOCX resume (missing word/document.xml).",
        )
    })?;
    let body_text = parse_wordprocessing_xml(&doc_xml)?;
    sections.push(body_text);

    for f in footers {
        if let Ok(xml) = read_zip_xml_string(&mut archive, &f) {
            if let Ok(text) = parse_wordprocessing_xml(&xml) {
                if !text.trim().is_empty() {
                    sections.push(text);
                }
            }
        }
    }

    Ok(sections.join("\n\n"))
}

/// Parses WordprocessingML XML preserving paragraphs, headings, bullets/lists, and tables.
fn parse_wordprocessing_xml(xml: &str) -> Result<String, ParseError> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);

    let mut out = String::new();
    let mut current_para = String::new();
    let mut in_text_node = false;
    let mut in_para = false;
    let mut is_list_item = false;
    let mut is_heading = false;
    let mut in_table_cell = false;
    let mut cell_has_text = false;
    let mut row_cells: Vec<String> = Vec::new();
    let mut cell_buffer = String::new();
    let mut buf = Vec::new();

    let flush_paragraph = |out: &mut String,
                           current_para: &mut String,
                           is_list_item: bool,
                           is_heading: bool,
                           in_table_cell: bool,
                           cell_buffer: &mut String,
                           cell_has_text: &mut bool| {
        let trimmed = current_para.trim().to_string();
        current_para.clear();
        if trimmed.is_empty() {
            return;
        }
        let formatted = if is_list_item
            && !trimmed.starts_with('-')
            && !trimmed.starts_with('•')
            && !trimmed.starts_with('*')
        {
            format!("- {trimmed}")
        } else {
            trimmed
        };

        if in_table_cell {
            if *cell_has_text {
                cell_buffer.push_str(" / ");
            }
            cell_buffer.push_str(&formatted);
            *cell_has_text = true;
        } else {
            if is_heading && !out.is_empty() && !out.ends_with("\n\n") {
                if !out.ends_with('\n') {
                    out.push('\n');
                }
                out.push('\n');
            }
            out.push_str(&formatted);
            out.push('\n');
        }
    };

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) => match e.name().as_ref() {
                b"w:p" => {
                    in_para = true;
                    is_list_item = false;
                    is_heading = false;
                    current_para.clear();
                }
                b"w:t" => {
                    in_text_node = true;
                }
                b"w:numPr" if in_para => {
                    is_list_item = true;
                }
                b"w:tr" => {
                    row_cells.clear();
                }
                b"w:tc" => {
                    in_table_cell = true;
                    cell_has_text = false;
                    cell_buffer.clear();
                }
                b"w:pStyle" if in_para => {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"w:val" {
                            let val = String::from_utf8_lossy(&attr.value).to_lowercase();
                            if val.contains("heading") || val.contains("title") {
                                is_heading = true;
                            }
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Empty(ref e)) => match e.name().as_ref() {
                b"w:br" | b"w:cr" => {
                    if in_para {
                        current_para.push('\n');
                    } else if !in_table_cell {
                        out.push('\n');
                    }
                }
                b"w:tab" => {
                    if in_para {
                        current_para.push(' ');
                    }
                }
                b"w:numPr" if in_para => {
                    is_list_item = true;
                }
                b"w:pStyle" if in_para => {
                    for attr in e.attributes().flatten() {
                        if attr.key.as_ref() == b"w:val" {
                            let val = String::from_utf8_lossy(&attr.value).to_lowercase();
                            if val.contains("heading") || val.contains("title") {
                                is_heading = true;
                            }
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Text(e)) if in_text_node => {
                if let Ok(text) = e.unescape() {
                    if in_para {
                        current_para.push_str(&text);
                    } else {
                        out.push_str(&text);
                    }
                }
            }
            Ok(Event::End(ref e)) => match e.name().as_ref() {
                b"w:t" => {
                    in_text_node = false;
                }
                b"w:p" => {
                    flush_paragraph(
                        &mut out,
                        &mut current_para,
                        is_list_item,
                        is_heading,
                        in_table_cell,
                        &mut cell_buffer,
                        &mut cell_has_text,
                    );
                    in_para = false;
                    is_list_item = false;
                    is_heading = false;
                }
                b"w:tc" => {
                    if !current_para.trim().is_empty() {
                        flush_paragraph(
                            &mut out,
                            &mut current_para,
                            is_list_item,
                            is_heading,
                            true,
                            &mut cell_buffer,
                            &mut cell_has_text,
                        );
                    }
                    let cell_text = cell_buffer.trim().to_string();
                    if !cell_text.is_empty() {
                        row_cells.push(cell_text);
                    }
                    cell_buffer.clear();
                    in_table_cell = false;
                    cell_has_text = false;
                }
                b"w:tr" => {
                    if !row_cells.is_empty() {
                        out.push_str(&row_cells.join(" | "));
                        out.push('\n');
                    }
                    row_cells.clear();
                }
                _ => {}
            },
            Ok(Event::Eof) => break,
            Err(_) => {
                return Err(ParseError::new(
                    "corrupted_file",
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "Could not parse XML inside DOCX resume.",
                ))
            }
            _ => {}
        }
        buf.clear();
    }

    Ok(out)
}

/// Normalizes line endings and repeated whitespace while preserving technical punctuation
/// such as `+`, `#`, `.`, `/`, and `-` (e.g. `C++`, `C#`, `.NET`, `Node.js`, `CI/CD`).
pub fn normalize_text(raw: &str) -> String {
    let mut lines = Vec::new();
    let mut empty_streak = 0usize;

    for line in raw.replace("\r\n", "\n").replace('\r', "\n").lines() {
        // Collapse repeated horizontal whitespace without stripping symbols or Unicode letters.
        let mut collapsed = String::with_capacity(line.len());
        let mut last_was_space = false;
        for ch in line.trim().chars() {
            if ch == '\t' || ch == ' ' || ch == '\u{00A0}' {
                if !last_was_space {
                    collapsed.push(' ');
                    last_was_space = true;
                }
            } else {
                collapsed.push(ch);
                last_was_space = false;
            }
        }

        if collapsed.is_empty() {
            empty_streak += 1;
            if empty_streak <= 1 && !lines.is_empty() {
                lines.push(String::new());
            }
        } else {
            empty_streak = 0;
            lines.push(collapsed);
        }
    }

    lines.join("\n").trim().to_string()
}

pub fn assess_extraction_quality(text: &str, page_count: Option<usize>) -> ExtractionQuality {
    let char_count = text.chars().count();
    let word_count = text.split_whitespace().count();
    let line_count = text.lines().filter(|l| !l.trim().is_empty()).count();
    let garbled_char_count = text
        .chars()
        .filter(|c| *c == '\u{FFFD}' || (c.is_control() && *c != '\n' && *c != '\t'))
        .count();

    let mut warnings = Vec::new();
    if word_count < SHORT_RESUME_WORD_THRESHOLD {
        warnings.push(format!(
            "Extracted text looks very short ({word_count} words). Review it below before analyzing, or paste any missing sections."
        ));
    }
    if garbled_char_count > 3 || (char_count > 0 && garbled_char_count * 50 > char_count) {
        warnings.push(
            "Some characters could not be decoded cleanly. Check the preview below and fix any garbled words before scoring."
                .to_string(),
        );
    }

    ExtractionQuality {
        char_count,
        word_count,
        line_count,
        page_count,
        garbled_char_count,
        warnings,
    }
}

/// Uploads bytes to a PRIVATE Supabase Storage bucket (server-only service role key).
/// Returns Ok(Some(storage_path)) when configured and uploaded, Ok(None) when not configured.
pub async fn upload_to_private_storage(
    http: &reqwest::Client,
    supabase_url: &str,
    service_role_key: &str,
    bucket: &str,
    storage_path: &str,
    mime_type: &str,
    bytes: Vec<u8>,
) -> Result<Option<String>, ParseError> {
    if supabase_url.is_empty() || service_role_key.is_empty() || bucket.is_empty() {
        return Ok(None);
    }

    let url = format!("{supabase_url}/storage/v1/object/{bucket}/{storage_path}");
    let res = http
        .post(&url)
        .header("apikey", service_role_key)
        .bearer_auth(service_role_key)
        .header("Content-Type", mime_type)
        .header("x-upsert", "true")
        .body(bytes)
        .send()
        .await
        .map_err(|_| {
            ParseError::new(
                "storage_error",
                StatusCode::BAD_GATEWAY,
                "Could not reach Supabase Storage to upload your resume file.",
            )
        })?;

    if !res.status().is_success() {
        return Err(ParseError::new(
            "storage_error",
            StatusCode::BAD_GATEWAY,
            "Supabase Storage rejected the upload. Make sure the private bucket 'student-resumes' exists.",
        ));
    }

    Ok(Some(storage_path.to_string()))
}

/// Downloads raw resume bytes from the private Supabase Storage bucket (for reprocessing).
pub async fn download_from_private_storage(
    http: &reqwest::Client,
    supabase_url: &str,
    service_role_key: &str,
    bucket: &str,
    storage_path: &str,
) -> Result<Vec<u8>, ParseError> {
    if supabase_url.is_empty() || service_role_key.is_empty() || bucket.is_empty() {
        return Err(ParseError::new(
            "storage_not_configured",
            StatusCode::SERVICE_UNAVAILABLE,
            "Private Storage is not configured on this server (missing SUPABASE_SERVICE_ROLE_KEY).",
        ));
    }

    let url = format!("{supabase_url}/storage/v1/object/{bucket}/{storage_path}");
    let res = http
        .get(&url)
        .header("apikey", service_role_key)
        .bearer_auth(service_role_key)
        .send()
        .await
        .map_err(|_| {
            ParseError::new(
                "storage_error",
                StatusCode::BAD_GATEWAY,
                "Could not download your stored resume file from private Storage.",
            )
        })?;

    if !res.status().is_success() {
        return Err(ParseError::new(
            "storage_not_found",
            StatusCode::NOT_FOUND,
            "Stored resume file could not be found in private Storage.",
        ));
    }

    res.bytes().await.map(|b| b.to_vec()).map_err(|_| {
        ParseError::new(
            "storage_error",
            StatusCode::BAD_GATEWAY,
            "Could not read downloaded resume bytes from private Storage.",
        )
    })
}

/// Best-effort cleanup of a private Storage object when a student deletes their resume/analysis.
pub async fn delete_from_private_storage(
    http: &reqwest::Client,
    supabase_url: &str,
    service_role_key: &str,
    bucket: &str,
    storage_path: &str,
) {
    if supabase_url.is_empty() || service_role_key.is_empty() || bucket.is_empty() {
        return;
    }

    let url = format!("{supabase_url}/storage/v1/object/{bucket}/{storage_path}");
    let _ = http
        .delete(&url)
        .header("apikey", service_role_key)
        .bearer_auth(service_role_key)
        .send()
        .await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    fn build_docx_with_xml(document_xml: &str, extra_parts: &[(&str, &str)]) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = zip::ZipWriter::new(&mut cursor);
            zip.start_file("word/document.xml", SimpleFileOptions::default())
                .unwrap();
            zip.write_all(document_xml.as_bytes()).unwrap();
            for (name, content) in extra_parts {
                zip.start_file(*name, SimpleFileOptions::default()).unwrap();
                zip.write_all(content.as_bytes()).unwrap();
            }
            zip.finish().unwrap();
        }
        cursor.into_inner()
    }

    fn build_sample_docx(paragraphs: &[&str]) -> Vec<u8> {
        let mut xml = String::from(
            r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document><w:body>"#,
        );
        for p in paragraphs {
            xml.push_str("<w:p><w:r><w:t>");
            xml.push_str(p);
            xml.push_str("</w:t></w:r></w:p>");
        }
        xml.push_str("</w:body></w:document>");
        build_docx_with_xml(&xml, &[])
    }

    /// Builds a minimal real PDF 1.4 with proper xref offsets and selectable text across pages.
    fn build_minimal_pdf(pages: &[&str]) -> Vec<u8> {
        let mut pdf = Vec::new();
        pdf.extend_from_slice(b"%PDF-1.4\n");
        let mut offsets = vec![0usize]; // object 0 is free

        let write_obj = |pdf: &mut Vec<u8>, offsets: &mut Vec<usize>, id: usize, body: &str| {
            offsets.push(pdf.len());
            pdf.extend_from_slice(format!("{id} 0 obj\n{body}\nendobj\n").as_bytes());
        };

        let page_count = pages.len();
        let font_id = 3 + page_count * 2;
        let kids: String = (0..page_count)
            .map(|i| format!("{} 0 R", 3 + i * 2))
            .collect::<Vec<_>>()
            .join(" ");

        write_obj(&mut pdf, &mut offsets, 1, "<< /Type /Catalog /Pages 2 0 R >>");
        write_obj(
            &mut pdf,
            &mut offsets,
            2,
            &format!("<< /Type /Pages /Kids [{kids}] /Count {page_count} >>"),
        );

        for (i, text) in pages.iter().enumerate() {
            let page_id = 3 + i * 2;
            let content_id = page_id + 1;
            write_obj(
                &mut pdf,
                &mut offsets,
                page_id,
                &format!(
                    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 {font_id} 0 R >> >> /MediaBox [0 0 612 792] /Contents {content_id} 0 R >>"
                ),
            );
            let escaped = text
                .replace('\\', "\\\\")
                .replace('(', "\\(")
                .replace(')', "\\)");
            let stream = format!("BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET");
            write_obj(
                &mut pdf,
                &mut offsets,
                content_id,
                &format!(
                    "<< /Length {} >>\nstream\n{stream}\nendstream",
                    stream.len()
                ),
            );
        }

        write_obj(
            &mut pdf,
            &mut offsets,
            font_id,
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        );

        let xref_start = pdf.len();
        pdf.extend_from_slice(format!("xref\n0 {}\n", offsets.len()).as_bytes());
        pdf.extend_from_slice(b"0000000000 65535 f \n");
        for off in &offsets[1..] {
            pdf.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
        }
        pdf.extend_from_slice(
            format!(
                "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref_start}\n%%EOF\n",
                offsets.len()
            )
            .as_bytes(),
        );
        pdf
    }

    #[test]
    fn case_01_valid_pdf_upload_and_extraction() {
        let bytes = build_minimal_pdf(&[
            "Alice Student - Skills: Rust, SQL, PostgreSQL, C++, Node.js, CI/CD, AWS",
        ]);
        let kind = validate_file("alice.pdf", Some("application/pdf"), &bytes).unwrap();
        assert_eq!(kind, ResumeFileType::Pdf);
        let res = extract_resume(&bytes, kind).unwrap();
        assert!(res.text.contains("Alice Student"));
        assert!(res.text.contains("C++"));
        assert!(res.text.contains("Node.js"));
        assert!(res.text.contains("CI/CD"));
        assert_eq!(res.quality.page_count, Some(1));
    }

    #[test]
    fn case_02_valid_docx_upload_and_extraction() {
        let bytes = build_sample_docx(&[
            "Jane Student",
            "jane@example.com",
            "Skills: Rust, SQL, React.js, .NET, C#, REST API, PostgreSQL, AWS",
        ]);
        let kind = validate_file(
            "jane.docx",
            Some("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
            &bytes,
        )
        .unwrap();
        assert_eq!(kind, ResumeFileType::Docx);
        let res = extract_resume(&bytes, kind).unwrap();
        assert!(res.text.contains("Jane Student"));
        assert!(res.text.contains("React.js"));
        assert!(res.text.contains(".NET"));
        assert!(res.text.contains("C#"));
    }

    #[test]
    fn case_03_rejects_oversized_file_over_2mb() {
        let huge = vec![b'%'; MAX_UPLOAD_BYTES + 1];
        let err = validate_file("resume.pdf", Some("application/pdf"), &huge).unwrap_err();
        assert_eq!(err.code, "file_too_large");
        assert_eq!(err.status, StatusCode::PAYLOAD_TOO_LARGE);
    }

    #[test]
    fn case_04_rejects_empty_pdf_and_docx() {
        let err_pdf = validate_file("empty.pdf", Some("application/pdf"), b"").unwrap_err();
        assert_eq!(err_pdf.code, "empty_file");

        let empty_docx = build_sample_docx(&["   ", ""]);
        let kind = validate_file("empty.docx", None, &empty_docx).unwrap();
        let err_docx = extract_resume(&empty_docx, kind).unwrap_err();
        assert_eq!(err_docx.code, "empty_text");
    }

    #[test]
    fn case_05_rejects_corrupted_pdf_and_docx() {
        let bad_pdf = b"%PDF-1.4\nthis is not valid pdf structure";
        let kind = validate_file("broken.pdf", Some("application/pdf"), bad_pdf).unwrap();
        let err = extract_resume(bad_pdf, kind).unwrap_err();
        assert_eq!(err.code, "corrupted_file");

        let mut bad_docx = vec![0x50, 0x4B, 0x03, 0x04];
        bad_docx.extend_from_slice(b"corrupted zip bytes");
        let err = validate_file("broken.docx", None, &bad_docx).unwrap_err();
        assert_eq!(err.code, "corrupted_file");
    }

    #[test]
    fn case_06_rejects_exe_renamed_to_pdf_and_legacy_doc() {
        let fake_exe = b"MZ\x90\x00\x03\x00\x00\x00pretend-exe";
        let err = validate_file("malware.pdf", Some("application/pdf"), fake_exe).unwrap_err();
        assert_eq!(err.code, "invalid_signature");

        let err_doc = validate_file("old.doc", None, b"fake doc content").unwrap_err();
        assert_eq!(err_doc.code, "unsupported_format");
    }

    #[test]
    fn case_07_rejects_zip_renamed_to_docx() {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = zip::ZipWriter::new(&mut cursor);
            zip.start_file("notes.txt", SimpleFileOptions::default()).unwrap();
            zip.write_all(b"just a zip file").unwrap();
            zip.finish().unwrap();
        }
        let zip_bytes = cursor.into_inner();
        let err = validate_file("fake.docx", Some("application/zip"), &zip_bytes).unwrap_err();
        assert_eq!(err.code, "invalid_signature");
        assert!(err.message.contains("word/document.xml"));
    }

    #[test]
    fn case_08_detects_scanned_image_only_pdf() {
        // Real PDF with a blank page (no text operators) simulates a scanned/image-only PDF.
        let bytes = build_minimal_pdf(&[""]);
        let kind = validate_file("scan.pdf", Some("application/pdf"), &bytes).unwrap();
        let err = extract_resume(&bytes, kind).unwrap_err();
        assert_eq!(err.code, "scanned_pdf");
        assert!(err.message.to_lowercase().contains("scanned"));
        assert!(!err.message.to_lowercase().contains("ocr complete"));
    }

    #[test]
    fn case_09_detects_password_protected_pdf() {
        let encrypted_pdf = b"%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj\n%%EOF";
        let kind = validate_file("locked.pdf", Some("application/pdf"), encrypted_pdf).unwrap();
        let err = extract_resume(encrypted_pdf, kind).unwrap_err();
        assert_eq!(err.code, "encrypted_pdf");
        assert!(err.message.to_lowercase().contains("password"));
    }

    #[test]
    fn case_10_extracts_multipage_pdf() {
        let bytes = build_minimal_pdf(&[
            "Page One - Education: B.Tech Computer Science",
            "Page Two - Projects: Built ATS Resume Checker in Rust and React",
        ]);
        let kind = validate_file("twopage.pdf", Some("application/pdf"), &bytes).unwrap();
        let res = extract_resume(&bytes, kind).unwrap();
        assert_eq!(res.quality.page_count, Some(2));
        assert!(res.text.contains("Page One"));
        assert!(res.text.contains("Page Two"));
    }

    #[test]
    fn case_11_extracts_docx_tables_bullets_headers_and_unicode() {
        let doc_xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<w:document>
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>José Álvarez — Projects</w:t></w:r></w:p>
    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>Built API with C++, C#, .NET, Node.js, CI/CD</w:t></w:r></w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Language</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Rust &amp; Python</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Database</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>PostgreSQL</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>"#;
        let header_xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<w:hdr><w:p><w:r><w:t>jose@example.com | +91-9876543210</w:t></w:r></w:p></w:hdr>"#;

        let bytes = build_docx_with_xml(doc_xml, &[("word/header1.xml", header_xml)]);
        let kind = validate_file("jose.docx", None, &bytes).unwrap();
        let res = extract_resume(&bytes, kind).unwrap();

        assert!(res.text.contains("jose@example.com"));
        assert!(res.text.contains("José Álvarez"));
        assert!(res.text.contains("- Built API with C++, C#, .NET, Node.js, CI/CD"));
        assert!(res.text.contains("Language | Rust & Python"));
        assert!(res.text.contains("Database | PostgreSQL"));
    }

    #[test]
    fn case_12_quality_warnings_for_short_and_garbled_text() {
        let q_short = assess_extraction_quality("Too short resume text", None);
        assert!(q_short.warnings.iter().any(|w| w.contains("short")));

        let q_garbled = assess_extraction_quality("Hello \u{FFFD}\u{FFFD}\u{FFFD}\u{FFFD}\u{FFFD} world", None);
        assert_eq!(q_garbled.garbled_char_count, 5);
        assert!(q_garbled.warnings.iter().any(|w| w.contains("decoded")));
    }

    #[test]
    fn case_13_sanitizes_filenames_and_builds_safe_storage_path() {
        assert_eq!(sanitize_file_name("../../evil/my resume?.pdf"), "my resume.pdf");
        let uid = Uuid::nil();
        let rid = Uuid::nil();
        let path = build_storage_path(uid, rid, "../../My Resume 2026.pdf", ResumeFileType::Pdf);
        assert!(!path.contains(".."));
        assert!(path.starts_with(&format!("{uid}/{rid}/")));
        assert!(path.ends_with(".pdf"));
    }
}
