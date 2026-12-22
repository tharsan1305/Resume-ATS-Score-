-- Run this complete script once in Supabase Dashboard -> SQL Editor.
-- It creates all 4 tables, enables Row Level Security (RLS) on every table,
-- adds strict per-user policies, and auto-saves student signup details.

-- Needed for gen_random_uuid()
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

-- 2. resumes
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null default 'Pasted resume',
  resume_text text not null,
  created_at timestamptz not null default now()
);

-- 3. job_descriptions
create table if not exists public.job_descriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Untitled Job',
  description text not null,
  created_at timestamptz not null default now()
);

-- 4. analyses (links resume + job description; JSONB for breakdown & lists)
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
  corrections jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Helpful indexes for filtering by user_id and sorting newest first
create index if not exists idx_resumes_user_id on public.resumes (user_id);
create index if not exists idx_job_descriptions_user_id on public.job_descriptions (user_id);
create index if not exists idx_analyses_user_created on public.analyses (user_id, created_at desc);

-- ============================================================
-- Row Level Security (RLS) on ALL tables
-- ============================================================
alter table public.profiles enable row level security;
alter table public.resumes enable row level security;
alter table public.job_descriptions enable row level security;
alter table public.analyses enable row level security;

-- profiles policies
drop policy if exists "Users select own profile" on public.profiles;
create policy "Users select own profile"
  on public.profiles for select using (auth.uid() = user_id);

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
  on public.resumes for select using (auth.uid() = user_id);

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
  on public.job_descriptions for select using (auth.uid() = user_id);

drop policy if exists "Users insert own jobs" on public.job_descriptions;
create policy "Users insert own jobs"
  on public.job_descriptions for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own jobs" on public.job_descriptions;
create policy "Users update own jobs"
  on public.job_descriptions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own jobs" on public.job_descriptions;
create policy "Users delete own jobs"
  on public.job_descriptions for delete using (auth.uid() = user_id);

-- analyses policies
drop policy if exists "Users select own analyses" on public.analyses;
create policy "Users select own analyses"
  on public.analyses for select using (auth.uid() = user_id);

drop policy if exists "Users insert own analyses" on public.analyses;
create policy "Users insert own analyses"
  on public.analyses for insert with check (auth.uid() = user_id);

drop policy if exists "Users update own analyses" on public.analyses;
create policy "Users update own analyses"
  on public.analyses for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users delete own analyses" on public.analyses;
create policy "Users delete own analyses"
  on public.analyses for delete using (auth.uid() = user_id);

-- ============================================================
-- Auto-save student signup metadata into public.profiles
-- (works even when email confirmation is turned ON)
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

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_student_user();
