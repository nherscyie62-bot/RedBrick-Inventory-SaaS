import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

// Standalone runner: no Supabase CLI, Supabase database, or dev seed required.
// Use the same standard connection variable as the application.
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const directory = path.resolve(import.meta.dirname, "../../supabase/migrations");
const files = (await readdir(directory)).filter((name) => /^\d{14}_[a-z0-9_]+\.sql$/.test(name)).sort();
if (!files.length) throw new Error("No SQL migration files found");
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
await client.connect();
try {
  // Prevent concurrent Railway replicas/deploys applying the same migration.
  await client.query("SELECT pg_advisory_lock(724618230)");
  await client.query(`CREATE TABLE IF NOT EXISTS public.malo_schema_migrations (
    name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  for (const name of files) {
    const source = await readFile(path.join(directory, name), "utf8");
    const hash = createHash("sha256").update(source).digest("hex");
    const previous = await client.query("SELECT sha256 FROM public.malo_schema_migrations WHERE name=$1", [name]);
    if (previous.rows.length) {
      if (previous.rows[0].sha256 !== hash) throw new Error(`Applied migration was modified: ${name}`);
      process.stdout.write(`Already applied: ${name}\n`); continue;
    }
    // Wrap the entire migration and history insert atomically. Existing files
    // may have outer BEGIN/COMMIT statements; only remove those outer wrappers.
    const sql = source.replace(/^\s*BEGIN\s*;/i, "").replace(/COMMIT\s*;\s*$/i, "");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO public.malo_schema_migrations (name,sha256) VALUES ($1,$2)", [name, hash]);
      await client.query("COMMIT");
      process.stdout.write(`Applied: ${name}\n`);
    } catch (error) {
      await client.query("ROLLBACK"); throw error;
    }
  }
} finally {
  await client.query("SELECT pg_advisory_unlock(724618230)").catch(() => {});
  await client.end();
}
