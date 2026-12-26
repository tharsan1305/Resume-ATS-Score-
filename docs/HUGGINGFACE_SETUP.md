# Hugging Face Setup Guide (Optional / Previous Provider)

> **Status:** **Optional / previous provider.** The ATS Resume Checker migrated its default AI provider to **Groq** (see [GROQ_SETUP.md](GROQ_SETUP.md)) because Hugging Face Inference Providers (`https://router.huggingface.co/v1`) returned **`HTTP 402 Payment Required`** unless a payment card (3D Secure) or pre-paid credits were added.

## Why Hugging Face Was Replaced
- `GET https://router.huggingface.co/v1/models` succeeded and listed supported models.
- `POST https://router.huggingface.co/v1/chat/completions` returned `HTTP 402` requesting billing verification before generating text.

## Re-Enabling Hugging Face (Optional)
If you add billing/credits in Hugging Face (`https://huggingface.co/settings/billing/payment`), you can switch back without any code changes by updating `apps/backend/.env`:

```env
AI_PROVIDER=huggingface
AI_API_KEY=your_huggingface_token_here
AI_API_BASE_URL=https://router.huggingface.co/v1
AI_MODEL=your_verified_supported_model_id
AI_RATE_LIMIT_PER_HOUR=10
```

*(Legacy variable names `HF_TOKEN`, `HF_BASE_URL`, and `HF_MODEL` also still work as fallbacks in `apps/backend/src/ai_provider.rs`.)*

> **Security:** Never commit real Hugging Face tokens or paste them into docs, chat, or GitHub.
