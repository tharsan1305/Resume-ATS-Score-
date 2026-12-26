-- Student Professional Profile & Developer Portfolio Migration
-- Safe to re-run: uses ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS / DROP POLICY IF EXISTS.
-- Keeps all existing public.profiles columns and policies untouched.
--
-- New tables (ALL with Row Level Security enabled):
--   1. public.student_social_profiles (one row per student; user_id is UNIQUE)
--   2. public.student_skills          (case-insensitive unique skill per student)
--   3. public.student_certifications  (student certifications & optional credential URLs)
--   4. public.student_projects        (student projects with status & optional URLs)
--   5. public.student_experience      (internships, jobs, leadership & roles)

create extension if not exists pgcrypto;

-- Extend public.profiles with optional professional, academic, and career preference fields
alter table public.profiles add column if not exists college_name text not null default '';
alter table public.profiles add column if not exists graduation_year text not null default '';
alter table public.profiles add column if not exists location text not null default '';
alter table public.profiles add column if not exists target_job_role text not null default '';
alter table public.profiles add column if not exists preferred_industry text not null default '';
alter table public.profiles add column if not exists preferred_location text not null default '';
alter table public.profiles add column if not exists employment_type text not null default '';
alter table public.profiles add column if not exists career_objective text not null default '';
alter table public.profiles add column if not exists internship_preference text not null default '';
alter table public.profiles add column if not exists preferred_tech_stack text not null default '';
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- 1. student_social_profiles (public developer & portfolio links; NO secrets/passwords/tokens)
create table if not exists public.student_social_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  linkedin_url text not null default '',
  github_url text not null default '',
  aws_builder_id text not null default '',
  aws_builder_profile_url text not null default '',
  leetcode_url text not null default '',
  hackerrank_url text not null default '',
  codechef_url text not null default '',
  geeksforgeeks_url text not null default '',
  portfolio_url text not null default '',
  personal_website_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. student_skills (categorized technical skills; unique case-insensitively per user)
create table if not exists public.student_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skill_name text not null,
  category text not null,
  created_at timestamptz not null default now()
);

-- 3. student_certifications
create table if not exists public.student_certifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  certification_name text not null,
  issuing_organization text not null,
  issue_date text not null,
  expiry_date text,
  credential_id text,
  credential_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. student_projects
create table if not exists public.student_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_name text not null,
  description text not null default '',
  technologies text not null default '',
  github_url text,
  demo_url text,
  start_date text,
  end_date text,
  status text not null default 'Completed' check (status in ('Planned', 'In Progress', 'Completed', 'Archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. student_experience
create table if not exists public.student_experience (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  organization text not null,
  role text not null,
  description text not null default '',
  start_date text not null default '',
  end_date text,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_student_social_profiles_user on public.student_social_profiles (user_id);
create unique index if not exists idx_student_skills_user_lower_name on public.student_skills (user_id, lower(skill_name));

-- Defense-in-depth URL scheme & length checks (guards direct PostgREST writes)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'student_social_urls_http_check'
      and conrelid = 'public.student_social_profiles'::regclass
  ) then
    alter table public.student_social_profiles
      add constraint student_social_urls_http_check check (
        (linkedin_url = '' or (char_length(linkedin_url) <= 300 and linkedin_url ~* '^https?://'))
        and (github_url = '' or (char_length(github_url) <= 300 and github_url ~* '^https?://'))
        and (aws_builder_profile_url = '' or (char_length(aws_builder_profile_url) <= 300 and aws_builder_profile_url ~* '^https?://'))
        and (leetcode_url = '' or (char_length(leetcode_url) <= 300 and leetcode_url ~* '^https?://'))
        and (hackerrank_url = '' or (char_length(hackerrank_url) <= 300 and hackerrank_url ~* '^https?://'))
        and (codechef_url = '' or (char_length(codechef_url) <= 300 and codechef_url ~* '^https?://'))
        and (geeksforgeeks_url = '' or (char_length(geeksforgeeks_url) <= 300 and geeksforgeeks_url ~* '^https?://'))
        and (portfolio_url = '' or (char_length(portfolio_url) <= 300 and portfolio_url ~* '^https?://'))
        and (personal_website_url = '' or (char_length(personal_website_url) <= 300 and personal_website_url ~* '^https?://'))
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'student_cert_url_http_check'
      and conrelid = 'public.student_certifications'::regclass
  ) then
    alter table public.student_certifications
      add constraint student_cert_url_http_check check (
        credential_url is null or credential_url = '' or (char_length(credential_url) <= 300 and credential_url ~* '^https?://')
      );
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'student_projects_urls_http_check'
      and conrelid = 'public.student_projects'::regclass
  ) then
    alter table public.student_projects
      add constraint student_projects_urls_http_check check (
        (github_url is null or github_url = '' or (char_length(github_url) <= 300 and github_url ~* '^https?://'))
        and (demo_url is null or demo_url = '' or (char_length(demo_url) <= 300 and demo_url ~* '^https?://'))
      );
  end if;
end $$;
create index if not exists idx_student_skills_user_category on public.student_skills (user_id, category);
create index if not exists idx_student_certifications_user on public.student_certifications (user_id, created_at desc);
create index if not exists idx_student_projects_user on public.student_projects (user_id, created_at desc);
create index if not exists idx_student_experience_user on public.student_experience (user_id, created_at desc);

-- ============================================================
-- Row Level Security (RLS) on ALL 5 new tables
-- Students manage ONLY their own rows; admins have SELECT only.
-- ============================================================
alter table public.student_social_profiles enable row level security;
alter table public.student_skills enable row level security;
alter table public.student_certifications enable row level security;
alter table public.student_projects enable row level security;
alter table public.student_experience enable row level security;

-- student_social_profiles policies
drop policy if exists "Users select own social profiles" on public.student_social_profiles;
create policy "Users select own social profiles"
  on public.student_social_profiles for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own social profiles" on public.student_social_profiles;
create policy "Users insert own social profiles"
  on public.student_social_profiles for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own social profiles" on public.student_social_profiles;
create policy "Users update own social profiles"
  on public.student_social_profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own social profiles" on public.student_social_profiles;
create policy "Users delete own social profiles"
  on public.student_social_profiles for delete
  using (auth.uid() = user_id);

-- student_skills policies
drop policy if exists "Users select own student skills" on public.student_skills;
create policy "Users select own student skills"
  on public.student_skills for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own student skills" on public.student_skills;
create policy "Users insert own student skills"
  on public.student_skills for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own student skills" on public.student_skills;
create policy "Users update own student skills"
  on public.student_skills for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own student skills" on public.student_skills;
create policy "Users delete own student skills"
  on public.student_skills for delete
  using (auth.uid() = user_id);

-- student_certifications policies
drop policy if exists "Users select own student certifications" on public.student_certifications;
create policy "Users select own student certifications"
  on public.student_certifications for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own student certifications" on public.student_certifications;
create policy "Users insert own student certifications"
  on public.student_certifications for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own student certifications" on public.student_certifications;
create policy "Users update own student certifications"
  on public.student_certifications for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own student certifications" on public.student_certifications;
create policy "Users delete own student certifications"
  on public.student_certifications for delete
  using (auth.uid() = user_id);

-- student_projects policies
drop policy if exists "Users select own student projects" on public.student_projects;
create policy "Users select own student projects"
  on public.student_projects for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own student projects" on public.student_projects;
create policy "Users insert own student projects"
  on public.student_projects for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own student projects" on public.student_projects;
create policy "Users update own student projects"
  on public.student_projects for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own student projects" on public.student_projects;
create policy "Users delete own student projects"
  on public.student_projects for delete
  using (auth.uid() = user_id);

-- student_experience policies
drop policy if exists "Users select own student experience" on public.student_experience;
create policy "Users select own student experience"
  on public.student_experience for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own student experience" on public.student_experience;
create policy "Users insert own student experience"
  on public.student_experience for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own student experience" on public.student_experience;
create policy "Users update own student experience"
  on public.student_experience for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own student experience" on public.student_experience;
create policy "Users delete own student experience"
  on public.student_experience for delete
  using (auth.uid() = user_id);
