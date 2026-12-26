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
