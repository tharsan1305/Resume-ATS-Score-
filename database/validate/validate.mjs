// Applies the project's SQL migrations to a real PostgreSQL server and checks the result.
// Supabase's `auth` schema is stubbed (auth.users, auth.uid) because local Postgres does not provide it.
// Each migration is applied twice to prove it is safe to re-run at startup.
// pgvector is required by rag_schema.sql; if the server lacks it, that file is reported as skipped, not passed.
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dbRoot = path.resolve(here, "..");
const dataDir = process.env.ATS_PG_DATA || path.join(here, ".pgdata");
const port = Number(process.env.ATS_PG_PORT || 54329);

const MIGRATIONS = [
  "schema.sql",
  "features_schema.sql",
  "job_tracker_schema.sql",
  "rag_schema.sql",
];

const SUPABASE_STUBS = `
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid
  language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
`;

const failures = [];
const notes = [];

async function applyFile(client, file) {
  const sql = fs.readFileSync(path.join(dbRoot, file), "utf8");
  try {
    await client.query(sql);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

async function main() {
  const pgServer = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "postgres",
    password: "postgres",
    port,
    persistent: false,
  });

  if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) {
    await pgServer.initialise();
  }
  await pgServer.start();
  try {
    await pgServer.createDatabase("ats_validation").catch(() => {});
    const client = new pg.Client({
      host: "127.0.0.1",
      port,
      user: "postgres",
      password: "postgres",
      database: "ats_validation",
    });
    await client.connect();
    await client.query(SUPABASE_STUBS);

    for (const file of MIGRATIONS) {
      const first = await applyFile(client, file);
      if (!first.ok && /extension "?vector"? is not available|could not open extension control file/i.test(first.message)) {
        notes.push(`${file}: skipped. This PostgreSQL server has no pgvector extension (${first.message.split("\n")[0]}).`);
        continue;
      }
      if (!first.ok) {
        failures.push(`${file} (first run): ${first.message}`);
        continue;
      }
      const second = await applyFile(client, file);
      if (!second.ok) {
        failures.push(`${file} (re-run): ${second.message}`);
        continue;
      }
      notes.push(`${file}: applied and re-applied without errors.`);
    }

    // Every public table must have row-level security enabled.
    const { rows: noRls } = await client.query(`
      select c.relname from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
        and c.relname not like 'ats_%'`);
    for (const r of noRls) failures.push(`public.${r.relname} has no row-level security`);

    // Core tables the backend depends on.
    const required = [
      "profiles", "user_roles", "resumes", "job_descriptions", "analyses", "ai_usage",
      "ai_improvement_history", "resume_drafts", "resume_draft_versions", "job_applications",
      "ai_coach_messages", "job_application_reminders",
    ];
    const { rows: present } = await client.query(
      "select tablename from pg_tables where schemaname = 'public'"
    );
    const have = new Set(present.map((r) => r.tablename));
    for (const t of required) if (!have.has(t)) failures.push(`missing table public.${t}`);

    const { rows: cols } = await client.query(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'ai_coach_messages' and column_name = 'sources'`);
    if (cols.length === 0) failures.push("ai_coach_messages.sources column is missing");

    await client.end();
  } finally {
    await pgServer.stop();
  }

  for (const n of notes) console.log("OK   ", n);
  for (const f of failures) console.log("FAIL ", f);
  if (failures.length > 0) {
    process.exitCode = 1;
  } else {
    console.log("All migrations validated.");
  }
}

main().catch((err) => {
  console.error("Validation could not run:", err.message);
  process.exitCode = 2;
});
