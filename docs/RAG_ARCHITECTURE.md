# RAG Architecture & Implementation Plan — ATS Resume Checker

> **Current Status:** **Stages 1 & 2 complete** (Audit + Architecture Plan + Independent Embedding Service & Connection Test). Stages 3–10 are planned next and will NOT be faked before implementation.

## 1. Stage 1 Repository Audit

| Layer | Existing Asset (Reused) | Gap for RAG |
|---|---|---|
| **Auth & Admin Guard** | `auth.rs`: `AuthUser` (JWT) & `AdminUser` (`public.user_roles`, `403` for students) | Ready to guard `/api/admin/knowledge/*` and `/api/admin/rag/*`. |
| **Document Parsing** | `parser.rs`: PDF/DOCX extraction, magic bytes, 2 MB cap, zip-bomb cap | Extend with `.txt` & `.md` support for admin knowledge docs in Stage 4. |
| **Chat LLM** | `ai_provider.rs` + `services/groq_service.rs` + `ai.rs` (Groq live: `openai/gpt-oss-20b`) | Already separates HTTP transport from prompts/JSON validation. |
| **Deterministic Scoring** | `scoring.rs` + `scoring_taxonomy.rs` (`50/25/15/10`) | Untouched. RAG & Groq never overwrite official ATS scores. |
| **Embeddings** | `services/embedding_service.rs` *(built in Stage 2)* | Needs real `EMBEDDING_*` credentials in `apps/backend/.env`. |
| **Database** | 7 live Supabase tables with RLS (`profiles`, `user_roles`, `resumes`, `job_descriptions`, `analyses`, `ai_usage`, `ai_improvement_history`) | Needs `pgvector` extension + `ats_knowledge_*` / `ats_rag_queries` tables in Stage 3. |

## 2. Target RAG Pipeline

```
Admin Knowledge Docs (PDF / DOCX / TXT / MD)
   │
   ▼
services/knowledge_service.rs  (validate → extract → duplicate check)
   │
   ▼
Chunking Service               (~700 tokens, ~100 overlap, heading-aware)
   │
   ▼
services/embedding_service.rs  (separate EMBEDDING_* provider, dim check)
   │
   ▼
Supabase PostgreSQL + pgvector (ats_knowledge_documents, ats_knowledge_chunks)
   │
   ▼
services/rag_service.rs        (query embed → cosine similarity → threshold + dedupe)
   │
   ▼
services/groq_service.rs + ai.rs (untrusted XML context + Groq openai/gpt-oss-20b)
   │
   ▼
Grounded Response + Verified Source References (or honest "general guidance")
```

## 3. 10-Stage Implementation Roadmap

1. **Stage 1 (Done):** Repository audit & RAG architecture plan.
2. **Stage 2 (Done):** Independent `EmbeddingConfig` (`EMBEDDING_DIMENSIONS`, `EMBEDDING_TIMEOUT_SECS`), `services/embedding_service.rs` (OpenAI-compatible, Gemini, Hugging Face, Ollama shapes, batching, dim validation, retries, mocked tests), `GET /api/admin/rag/status`, and `POST /api/admin/embedding/test-connection`.
3. **Stage 3 (Next):** Verify `pgvector` on Supabase PostgreSQL, write migration for `ats_knowledge_documents`, `ats_knowledge_chunks`, `ats_rag_queries`, `ats_embedding_config`, cosine similarity RPC function, indexes, and RLS policies.
4. **Stage 4:** Admin document ingestion (PDF, DOCX, TXT, MD) + heading-aware configurable chunking (`~700` tokens, `~100` overlap) + duplicate hash check.
5. **Stage 5:** Batch embedding generation, indexing, re-indexing, retry failed, delete document & chunks.
6. **Stage 6:** `services/rag_service.rs` semantic retrieval with similarity threshold, top-k, and chunk deduplication.
7. **Stage 7:** Integrate retrieved context with Groq LLM (strict untrusted-data XML wrapping, zero fabricated sources/skills).
8. **Stage 8:** Student `/knowledge-assistant` chat UI + source cards + feedback + history.
9. **Stage 9:** Upgrade existing 6 AI Resume Coach operations to use retrieved knowledge where helpful.
10. **Stage 10:** Security/isolation tests, caching/cost tuning, and final documentation (`KNOWLEDGE_INGESTION.md`, `RAG_API_DOCUMENTATION.md`, `AI_SECURITY.md`).

## 4. Security & Privacy Rules
- Student resumes **never** enter the shared knowledge base.
- Knowledge ingestion endpoints strictly enforce `AdminUser` (`403` for students).
- Retrieved chunks, resumes, and job descriptions are treated strictly as **untrusted data**.
- Never mix embeddings from incompatible models/dimensions (`DimensionMismatch` guard).
- Never claim RAG was used when zero relevant chunks pass the similarity threshold.

## 5. Implementation Status (Stages 4–7 and 9)

- **Stage 4 (Done, text formats):** `services/knowledge_service.rs` chunks `.txt` and `.md` documents heading-aware (about 2800 characters per chunk, 400 overlap). Each document is hashed (SHA-256) and duplicates are refused. PDF and DOCX must be pasted as extracted text for now.
- **Stage 5 (Partly done):** batch embedding (16 per request), all-or-nothing chunk storage, and delete. A document that fails to index is removed so it can be retried. Re-indexing an existing document needs its text to be posted again, because the original text is not stored.
- **Stage 6 (Done):** `knowledge_service::retrieve` calls `match_ats_knowledge_chunks` with a threshold of 0.5 and top 4. Each lookup is logged to `ats_rag_queries` with chunk IDs and the similarity score only. No question or resume text is logged.
- **Stage 7 (Done):** retrieved passages are wrapped in `<ats_knowledge>` as untrusted data and labelled [S1], [S2]... The model is told to cite them. If nothing clears the threshold, the answer is labelled general guidance.
- **Stage 9 (Partly done):** the AI Resume Coach assistant (`/api/coach/chat`) uses retrieval and returns `sources` (title, category, similarity; passage text stays on the server). Other coach modules are not yet grounded.
- **Stage 8 (Not done):** no standalone knowledge-assistant page. Sources are shown only for answers received in the current session.
- **Stage 10 (Not done):** the live pgvector and RPC path has not been run against Supabase. Only the chunking, hashing, validation and prompt-building logic is unit tested.

### Admin API (requires an admin account)
- `POST /api/admin/knowledge` with `{ "title", "description", "category", "source_name", "file_type": "txt" | "md", "text" }`. Returns 201 with the indexed document, 409 for duplicates or a locked embedding model, and 400 for invalid input.
- `GET /api/admin/knowledge` lists documents (latest 200).
- `DELETE /api/admin/knowledge/{id}` removes a document and its chunks.

### Embedding model lock
The first successful ingestion writes the provider, model and dimension (768) to `ats_embedding_config`. Later ingestion with a different provider, model or dimension returns 409. Changing the model means deleting the knowledge documents and re-adding them.
