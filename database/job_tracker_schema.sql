-- Career Management / Job Application Tracker Schema Upgrade
-- Safe and idempotent to re-run on existing Supabase PostgreSQL databases.
-- Extends existing public.job_applications (NO duplicate table).
-- Adds 4 RLS-enabled companion tables strictly scoped to auth.uid() = user_id.

create extension if not exists pgcrypto;

-- 1. Extend existing public.job_applications with rich career tracking columns
alter table public.job_applications
  add column if not exists company_website text not null default '',
  add column if not exists careers_url text not null default '',
  add column if not exists job_posting_url text not null default '',
  add column if not exists location text not null default '',
  add column if not exists employment_type text not null default '',
  add column if not exists work_mode text not null default '',
  add column if not exists salary_range text not null default '',
  add column if not exists required_skills text not null default '',
  add column if not exists preferred_skills text not null default '',
  add column if not exists applied_date text,
  add column if not exists contact_person text not null default '',
  add column if not exists contact_email text not null default '',
  add column if not exists source_platform text not null default 'Manual',
  add column if not exists external_job_id text not null default '',
  add column if not exists confirmation_ref text not null default '',
  add column if not exists application_submitted boolean not null default false,
  add column if not exists experience_requirements text not null default '',
  add column if not exists import_method text not null default 'manual',
  add column if not exists resume_used_id uuid references public.resumes (id) on delete set null;

-- Safely update import_method CHECK constraint to include 'extension'
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'job_applications'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%import_method%'
  loop
    execute format('alter table public.job_applications drop constraint if exists %I', c.conname);
  end loop;

  alter table public.job_applications
    add constraint job_applications_import_method_check
    check (import_method in ('url', 'manual', 'email', 'extension'));
end $$;

-- Safely update status CHECK constraint to include 'Withdrawn'
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'job_applications'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%status%'
  loop
    execute format('alter table public.job_applications drop constraint if exists %I', c.conname);
  end loop;

  alter table public.job_applications
    add constraint job_applications_status_check
    check (status in ('Saved', 'Applied', 'Assessment Pending', 'Assessment Completed', 'Under Review', 'Interview', 'Offer', 'Selected', 'Rejected', 'Withdrawn'));
end $$;

-- Safe URL scheme CHECK constraints (^https?:// or empty, <= 300 chars)
do $$
begin
  if exists (
    select 1 from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public' and rel.relname = 'job_applications'
      and con.conname = 'job_applications_company_website_check'
  ) then
    alter table public.job_applications drop constraint job_applications_company_website_check;
  end if;
  alter table public.job_applications
    add constraint job_applications_company_website_check
    check (company_website = '' or (char_length(company_website) <= 300 and company_website ~* '^https?://'));

  if exists (
    select 1 from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public' and rel.relname = 'job_applications'
      and con.conname = 'job_applications_careers_url_check'
  ) then
    alter table public.job_applications drop constraint job_applications_careers_url_check;
  end if;
  alter table public.job_applications
    add constraint job_applications_careers_url_check
    check (careers_url = '' or (char_length(careers_url) <= 300 and careers_url ~* '^https?://'));

  if exists (
    select 1 from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public' and rel.relname = 'job_applications'
      and con.conname = 'job_applications_job_posting_url_check'
  ) then
    alter table public.job_applications drop constraint job_applications_job_posting_url_check;
  end if;
  alter table public.job_applications
    add constraint job_applications_job_posting_url_check
    check (job_posting_url = '' or (char_length(job_posting_url) <= 300 and job_posting_url ~* '^https?://'));
end $$;

-- 2. Application Status History / Timeline
create table if not exists public.job_application_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  previous_status text,
  new_status text not null check (new_status in ('Saved', 'Applied', 'Assessment Pending', 'Assessment Completed', 'Under Review', 'Interview', 'Offer', 'Selected', 'Rejected', 'Withdrawn')),
  note text not null default '',
  changed_at timestamptz not null default now()
);

do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'job_application_history'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%new_status%'
  loop
    execute format('alter table public.job_application_history drop constraint if exists %I', c.conname);
  end loop;

  alter table public.job_application_history
    add constraint job_application_history_new_status_check
    check (new_status in ('Saved', 'Applied', 'Assessment Pending', 'Assessment Completed', 'Under Review', 'Interview', 'Offer', 'Selected', 'Rejected', 'Withdrawn'));
end $$;

-- 3. Application Reminders & Deadlines
create table if not exists public.job_application_reminders (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text not null default '',
  reminder_at timestamptz not null,
  is_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Categorized Application Notes
create table if not exists public.job_application_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  content text not null default '',
  category text not null default 'General' check (category in (
    'General',
    'Interview Preparation',
    'Recruiter Communication',
    'Technical Preparation',
    'Follow-up',
    'Other'
  )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Links Between Job Applications and Saved ATS Resume Analyses
create table if not exists public.job_application_analyses (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  resume_analysis_id uuid not null references public.analyses (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (application_id, resume_analysis_id)
);

-- 6. Application Events & Rounds (Assessments, Interviews, Recruiter Calls)
create table if not exists public.job_application_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  event_type text not null check (event_type in (
    'interview_round',
    'assessment',
    'recruiter_call',
    'follow_up',
    'application_submitted',
    'offer',
    'other'
  )),
  title text not null,
  event_date text not null,
  details text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.job_application_events
  add column if not exists event_date text not null default '',
  add column if not exists details text not null default '',
  add column if not exists updated_at timestamptz not null default now();

do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'job_application_events'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%event_type%'
  loop
    execute format('alter table public.job_application_events drop constraint if exists %I', c.conname);
  end loop;

  alter table public.job_application_events
    add constraint job_application_events_event_type_check
    check (event_type in (
      'interview_round',
      'assessment',
      'recruiter_call',
      'follow_up',
      'application_submitted',
      'offer',
      'other'
    ));
end $$;

-- 7. Application Documents (Resumes & Artifacts linked to an Application)
create table if not exists public.job_application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  resume_id uuid references public.resumes (id) on delete set null,
  document_type text not null default 'Resume',
  label text not null default '',
  created_at timestamptz not null default now()
);

alter table public.job_application_documents
  add column if not exists label text not null default '';

-- Indexes
create index if not exists idx_job_apps_user_deadline on public.job_applications (user_id, deadline);
create index if not exists idx_job_apps_user_employment on public.job_applications (user_id, employment_type, work_mode);
create index if not exists idx_job_app_history_app on public.job_application_history (application_id, user_id, changed_at desc);
create index if not exists idx_job_app_reminders_user on public.job_application_reminders (user_id, is_completed, reminder_at asc);
create index if not exists idx_job_app_reminders_app on public.job_application_reminders (application_id, user_id, reminder_at asc);
create index if not exists idx_job_app_notes_app on public.job_application_notes (application_id, user_id, updated_at desc);
create index if not exists idx_job_app_analyses_app on public.job_application_analyses (application_id, user_id, created_at desc);
create index if not exists idx_job_app_events_app on public.job_application_events (application_id, user_id, created_at desc);
create index if not exists idx_job_app_docs_app on public.job_application_documents (application_id, user_id, created_at desc);

-- Strict Row Level Security (per-student isolation)
alter table public.job_application_history enable row level security;
alter table public.job_application_reminders enable row level security;
alter table public.job_application_notes enable row level security;
alter table public.job_application_analyses enable row level security;
alter table public.job_application_events enable row level security;
alter table public.job_application_documents enable row level security;

drop policy if exists "Users manage own job application history" on public.job_application_history;
create policy "Users manage own job application history"
  on public.job_application_history for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own job application reminders" on public.job_application_reminders;
create policy "Users manage own job application reminders"
  on public.job_application_reminders for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own job application notes" on public.job_application_notes;
create policy "Users manage own job application notes"
  on public.job_application_notes for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own job application analyses" on public.job_application_analyses;
create policy "Users manage own job application analyses"
  on public.job_application_analyses for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own job application events" on public.job_application_events;
create policy "Users manage own job application events"
  on public.job_application_events for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users manage own job application documents" on public.job_application_documents;
create policy "Users manage own job application documents"
  on public.job_application_documents for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
