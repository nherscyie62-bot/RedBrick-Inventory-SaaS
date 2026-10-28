import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;
const isVercel = process.env.VERCEL === "1";
const connectionString = isVercel
  ? process.env.POSTGRES_URL ?? process.env.POSTGRES_PRISMA_URL
  : process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    isVercel
      ? "POSTGRES_URL must be set by the Supabase Vercel integration."
      : "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new Pool({
  connectionString,
  ...(isVercel
    ? {
        max: 1,
        idleTimeoutMillis: 5_000,
        connectionTimeoutMillis: 10_000,
      }
    : {}),
});
export const db = drizzle(pool, { schema });

export * from "./schema";
