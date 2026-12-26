-- Run this complete script in Supabase Dashboard -> SQL Editor (also applied idempotently by backend startup).
-- Safe to re-run: uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / DROP POLICY IF EXISTS / ON CONFLICT.
--
-- Tables (ALL with Row Level Security enabled):
--   1. public.profiles         (student profile details; user_id is UNIQUE)
--   2. public.user_roles       (student/admin role; users CANNOT insert/update/delete)
--   3. public.resumes          (saved resumes + optional private Storage path)
--   4. public.job_descriptions (saved job descriptions)
--   5. public.analyses         (scores, JSONB breakdown, keywords, sections, suggestions, corrections)
--   6. public.ai_usage         (per-student AI call timestamps for persistent rate limiting; no resume text)

create extension if not exists pgcrypto;

-- 1. profiles (one row per student; user_id is UNIQUE)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  full_name text not null default '',
  dept text not null default '',
  sec text not null default '',
  sprn_number text not null default '',
  year text not null default '',
  phone_number text not null default '',
  email text not null default '',
  created_at timestamptz not null default now()
);

-- 2. user_roles (separate table that users CANNOT edit)
create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now()
);

-- 3. resumes
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null default 'Pasted resume',
  file_type text,
  resume_text text not null,
  storage_path text,
  mime_type text,
  file_size integer,
  extraction_status text not null default 'completed' check (extraction_status in ('uploaded', 'processing', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Idempotent upgrades for existing resumes tables
alter table public.resumes add column if not exists storage_path text;
alter table public.resumes add column if not exists mime_type text;
alter table public.resumes add column if not exists file_size integer;
alter table public.resumes add column if not exists file_type text;
alter table public.resumes add column if not exists extraction_status text not null default 'completed';
alter table public.resumes add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'resumes_extraction_status_check'
      and conrelid = 'public.resumes'::regclass
  ) then
    alter table public.resumes
      add constraint resumes_extraction_status_check
      check (extraction_status in ('uploaded', 'processing', 'completed', 'failed'));
  end if;
end $$;

-- 4. job_descriptions
create table if not exists public.job_descriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Untitled Job',
  description text not null,
  created_at timestamptz not null default now()
);

-- Target job details (Phase 2). Safe to re-run on existing databases.
alter table public.job_descriptions add column if not exists company text not null default '';
alter table public.job_descriptions add column if not exists location text not null default '';
alter table public.job_descriptions add column if not exists job_url text not null default '';

-- 5. analyses (links resume + job description; JSONB for breakdown, lists, suggestions, corrections)
create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  resume_id uuid not null references public.resumes (id) on delete cascade,
  job_id uuid not null references public.job_descriptions (id) on delete cascade,
  score integer check (score is null or (score >= 0 and score <= 100)),
  breakdown jsonb,
  matched_keywords jsonb not null default '[]'::jsonb,
  missing_keywords jsonb not null default '[]'::jsonb,
  missing_sections jsonb not null default '[]'::jsonb,
  suggestions jsonb not null default '[]'::jsonb,
  corrections jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.analyses add column if not exists suggestions jsonb not null default '[]'::jsonb;

-- 6. ai_usage (tracks AI call counts per student without storing resume content)
create table if not exists public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null,
  tokens_used integer,
  created_at timestamptz not null default now()
);

alter table public.ai_usage add column if not exists tokens_used integer;

-- 7. ai_improvement_history (tracks every AI suggestion with pending/accepted/rejected status)
create table if not exists public.ai_improvement_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  analysis_id uuid references public.analyses (id) on delete cascade,
  improvement_type text not null,
  original_text text not null default '',
  suggested_text text not null default '',
  explanation text not null default '',
  missing_info_note text,
  unsupported_warning boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);

-- Helpful indexes
create index if not exists idx_profiles_dept_sec_year on public.profiles (dept, sec, year);
create index if not exists idx_resumes_user_id on public.resumes (user_id, created_at desc);
create index if not exists idx_job_descriptions_user_id on public.job_descriptions (user_id, created_at desc);
create index if not exists idx_analyses_user_created on public.analyses (user_id, created_at desc);
create index if not exists idx_ai_usage_user_created on public.ai_usage (user_id, created_at desc);
create index if not exists idx_ai_history_user_created on public.ai_improvement_history (user_id, created_at desc);
create index if not exists idx_ai_history_analysis on public.ai_improvement_history (analysis_id);

-- ============================================================
-- Helper function to check if the current user is an admin
-- ============================================================
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;

-- ============================================================
-- Row Level Security (RLS) on ALL tables
-- ============================================================
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.resumes enable row level security;
alter table public.job_descriptions enable row level security;
alter table public.analyses enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_improvement_history enable row level security;

-- user_roles policies (read own role only; NO INSERT/UPDATE/DELETE for normal users)
drop policy if exists "Users select own role" on public.user_roles;
create policy "Users select own role"
  on public.user_roles for select using (auth.uid() = user_id);

-- profiles policies
drop policy if exists "Users select own profile" on public.profiles;
create policy "Users select own profile"
  on public.profiles for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile"
  on public.profiles for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own profile" on public.profiles;
create policy "Users delete own profile"
  on public.profiles for delete using (auth.uid() = user_id);

-- resumes policies
drop policy if exists "Users select own resumes" on public.resumes;
create policy "Users select own resumes"
  on public.resumes for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own resumes" on public.resumes;
create policy "Users insert own resumes"
  on public.resumes for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own resumes" on public.resumes;
create policy "Users update own resumes"
  on public.resumes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own resumes" on public.resumes;
create policy "Users delete own resumes"
  on public.resumes for delete using (auth.uid() = user_id);

-- job_descriptions policies
drop policy if exists "Users select own jobs" on public.job_descriptions;
create policy "Users select own jobs"
  on public.job_descriptions for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own jobs" on public.job_descriptions;
create policy "Users insert own jobs"
  on public.job_descriptions for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own jobs" on public.job_descriptions;
create policy "Users update own jobs"
  on public.job_descriptions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own jobs" on public.job_descriptions;
create policy "Users delete own jobs"
  on public.job_descriptions for delete using (auth.uid() = user_id);

-- analyses policies (also verify referenced resume_id and job_id belong to auth.uid())
drop policy if exists "Users select own analyses" on public.analyses;
create policy "Users select own analyses"
  on public.analyses for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own analyses" on public.analyses;
create policy "Users insert own analyses"
  on public.analyses for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.resumes r
      where r.id = resume_id and r.user_id = auth.uid()
    )
    and exists (
      select 1 from public.job_descriptions j
      where j.id = job_id and j.user_id = auth.uid()
    )
  );

drop policy if exists "Users update own analyses" on public.analyses;
create policy "Users update own analyses"
  on public.analyses for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.resumes r
      where r.id = resume_id and r.user_id = auth.uid()
    )
    and exists (
      select 1 from public.job_descriptions j
      where j.id = job_id and j.user_id = auth.uid()
    )
  );

drop policy if exists "Users delete own analyses" on public.analyses;
create policy "Users delete own analyses"
  on public.analyses for delete using (auth.uid() = user_id);

-- ai_usage policies (students may read only their own usage count; server inserts via backend)
drop policy if exists "Users select own ai usage" on public.ai_usage;
create policy "Users select own ai usage"
  on public.ai_usage for select using (auth.uid() = user_id or public.is_admin());

-- ai_improvement_history policies (students manage only their own rows; admins read-only)
drop policy if exists "Users select own ai history" on public.ai_improvement_history;
create policy "Users select own ai history"
  on public.ai_improvement_history for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own ai history" on public.ai_improvement_history;
create policy "Users insert own ai history"
  on public.ai_improvement_history for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own ai history" on public.ai_improvement_history;
create policy "Users update own ai history"
  on public.ai_improvement_history for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own ai history" on public.ai_improvement_history;
create policy "Users delete own ai history"
  on public.ai_improvement_history for delete using (auth.uid() = user_id);

-- ============================================================
-- Auto-save student signup metadata into public.profiles
-- and ALWAYS assign role = 'student' in public.user_roles.
-- NEVER reads role from signup metadata!
-- ============================================================
create or replace function public.handle_new_student_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    user_id,
    full_name,
    dept,
    sec,
    sprn_number,
    year,
    phone_number,
    email
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'dept', ''),
    coalesce(new.raw_user_meta_data ->> 'sec', ''),
    coalesce(new.raw_user_meta_data ->> 'sprn_number', ''),
    coalesce(new.raw_user_meta_data ->> 'year', ''),
    coalesce(new.raw_user_meta_data ->> 'phone_number', ''),
    coalesce(new.email, '')
  )
  on conflict (user_id) do update set
    full_name = excluded.full_name,
    dept = excluded.dept,
    sec = excluded.sec,
    sprn_number = excluded.sprn_number,
    year = excluded.year,
    phone_number = excluded.phone_number,
    email = excluded.email;

  -- Always assign default 'student' role; never trust signup metadata for roles.
  insert into public.user_roles (user_id, role)
  values (new.id, 'student')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_student_user();

-- Backfill any existing users into public.user_roles as 'student' (does not overwrite admins).
insert into public.user_roles (user_id, role)
select id, 'student' from auth.users
on conflict (user_id) do nothing;

-- ============================================================
-- Optional: Private Supabase Storage Bucket Setup (student-resumes)
-- Run in Supabase Dashboard -> SQL Editor (or create via Storage UI).
-- Keep the bucket PRIVATE (public = false). Never expose service_role key!
-- Path format used by backend: {user_id}/{resume_id}/{safe_filename}
-- ============================================================
/*
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-resumes',
  'student-resumes',
  false,
  2097152, -- 2 MB
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do nothing;

drop policy if exists "Students read own resume files" on storage.objects;
create policy "Students read own resume files"
  on storage.objects for select
  using (bucket_id = 'student-resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Students upload own resume files" on storage.objects;
create policy "Students upload own resume files"
  on storage.objects for insert
  with check (bucket_id = 'student-resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Students delete own resume files" on storage.objects;
create policy "Students delete own resume files"
  on storage.objects for delete
  using (bucket_id = 'student-resumes' and (storage.foldername(name))[1] = auth.uid()::text);
*/
