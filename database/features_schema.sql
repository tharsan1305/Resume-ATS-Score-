-- Student Suite Expansion Migration: Builder, Job Tracker, Mock Interview, Skill Gap, Career Roadmap
-- Safe to re-run: IF NOT EXISTS / DROP POLICY IF EXISTS.
-- ALL tables have Row Level Security (RLS) strictly scoped to auth.uid() = user_id.

create extension if not exists pgcrypto;

-- 1. Resume Builder Drafts (never overwrites uploaded originals)
create table if not exists public.resume_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'My Resume Draft',
  template text not null default 'classic' check (template in ('classic', 'modern', 'compact')),
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Job Application Tracker
create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  company text not null,
  role text not null,
  status text not null default 'Saved' check (status in ('Saved', 'Applied', 'Interview', 'Rejected', 'Selected')),
  deadline text,
  job_description text not null default '',
  notes text not null default '',
  analysis_id uuid references public.analyses (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. AI Mock Interview Sessions
create table if not exists public.mock_interviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  job_title text not null default 'Target Role',
  mode text not null default 'technical' check (mode in ('technical', 'hr')),
  job_description text not null default '',
  questions jsonb not null default '[]'::jsonb,
  evaluations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 4. Skill Development Progress Tracker
create table if not exists public.skill_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skill text not null,
  status text not null default 'To Learn' check (status in ('To Learn', 'Learning', 'Learned')),
  target_role text not null default '',
  updated_at timestamptz not null default now(),
  unique (user_id, skill)
);

-- 5. Personalized Career Roadmaps
create table if not exists public.career_roadmaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  target_role text not null,
  milestones jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, target_role)
);

-- Indexes
create index if not exists idx_resume_drafts_user on public.resume_drafts (user_id, updated_at desc);
create index if not exists idx_job_apps_user_status on public.job_applications (user_id, status, updated_at desc);
create index if not exists idx_mock_interviews_user on public.mock_interviews (user_id, created_at desc);
create index if not exists idx_skill_progress_user on public.skill_progress (user_id, updated_at desc);
create index if not exists idx_career_roadmaps_user on public.career_roadmaps (user_id, updated_at desc);

-- Row Level Security (strict per-student isolation)
alter table public.resume_drafts enable row level security;
alter table public.job_applications enable row level security;
alter table public.mock_interviews enable row level security;
alter table public.skill_progress enable row level security;
alter table public.career_roadmaps enable row level security;

drop policy if exists "Users manage own resume drafts" on public.resume_drafts;
create policy "Users manage own resume drafts"
  on public.resume_drafts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own job applications" on public.job_applications;
create policy "Users manage own job applications"
  on public.job_applications for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own mock interviews" on public.mock_interviews;
create policy "Users manage own mock interviews"
  on public.mock_interviews for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own skill progress" on public.skill_progress;
create policy "Users manage own skill progress"
  on public.skill_progress for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own career roadmaps" on public.career_roadmaps;
create policy "Users manage own career roadmaps"
  on public.career_roadmaps for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 6. Resume Builder version history (snapshot of a draft before each changed save)
create table if not exists public.resume_draft_versions (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references public.resume_drafts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  template text not null,
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_resume_draft_versions_draft
  on public.resume_draft_versions (draft_id, created_at desc);

alter table public.resume_draft_versions enable row level security;

drop policy if exists "Users manage own resume draft versions" on public.resume_draft_versions;
create policy "Users manage own resume draft versions"
  on public.resume_draft_versions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 7. Resume Builder templates: allow the five templates (Phase 3).
-- Re-created on every run so databases created with the earlier three-template check are upgraded.
alter table public.resume_drafts drop constraint if exists resume_drafts_template_check;
alter table public.resume_drafts
  add constraint resume_drafts_template_check
  check (template in ('classic', 'modern', 'compact', 'fresher', 'experienced'));

-- 8. AI Resume Coach conversations (Phase 4). Stores questions and answers only, never resume text.
create table if not exists public.ai_coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  resume_id uuid not null references public.resumes (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 8000),
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_coach_messages_resume
  on public.ai_coach_messages (user_id, resume_id, created_at);

alter table public.ai_coach_messages enable row level security;

drop policy if exists "Users manage own coach messages" on public.ai_coach_messages;
create policy "Users manage own coach messages"
  on public.ai_coach_messages for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Phase 8: keep the knowledge sources behind each coach answer (NULL = recorded before sources were stored).
alter table public.ai_coach_messages add column if not exists sources jsonb;
