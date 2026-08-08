import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

// 1. Save platform-injected system environment variables first
const systemSqlHost = process.env.SQL_HOST;
const systemSqlDbName = process.env.SQL_DB_NAME;
const systemSqlUser = process.env.SQL_USER;
const systemSqlPassword = process.env.SQL_PASSWORD;
const systemSqlPort = process.env.SQL_PORT;
const systemSqlAdminUser = process.env.SQL_ADMIN_USER;
const systemSqlAdminPassword = process.env.SQL_ADMIN_PASSWORD;

// 2. Load .env file
dotenv.config({ override: true });

// 3. Determine if we should use DATABASE_URL, Supabase, or fall back to system Cloud SQL
let sqlHost = process.env.SQL_HOST;
const databaseUrl = process.env.DATABASE_URL;
const supabaseUrl = process.env.SUPABASE_URL;

let sqlDbName = process.env.SQL_DB_NAME || "postgres";
let user = process.env.SQL_ADMIN_USER || process.env.SQL_USER || "postgres";
let password = process.env.SUPABASE_DB_PASSWORD || process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;
let port = process.env.SQL_PORT ? parseInt(process.env.SQL_PORT, 10) : 5432;

if (databaseUrl && databaseUrl.trim() !== '') {
  try {
    const parsed = new URL(databaseUrl.trim());
    sqlHost = parsed.hostname;
    if (parsed.port) port = parseInt(parsed.port, 10);
    if (parsed.username) user = decodeURIComponent(parsed.username);
    if (parsed.password) password = decodeURIComponent(parsed.password);
    if (parsed.pathname && parsed.pathname.length > 1) sqlDbName = parsed.pathname.substring(1);
  } catch (e) {
    console.error('Error parsing DATABASE_URL in drizzle.config.ts:', e);
  }
} else if (!sqlHost && supabaseUrl) {
  const cleanedUrl = supabaseUrl.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (cleanedUrl.includes('supabase')) {
    const projectRef = cleanedUrl.replace(/\.supabase\.co$/, '').replace(/^(api\.|app\.|db\.)?/, '');
    sqlHost = `db.${projectRef}.supabase.co`;
  } else {
    sqlHost = cleanedUrl;
  }
}

const isSupabase = Boolean(
  (sqlHost && sqlHost.includes("supabase")) || 
  (databaseUrl && databaseUrl.includes("supabase")) || 
  supabaseUrl
);
const hasSupabasePassword = Boolean(password && password.trim() !== "");

if (isSupabase && !hasSupabasePassword) {
  console.warn("\n[Supabase Warning] SUPABASE_DB_PASSWORD is not set or empty in .env. Falling back to Google Cloud SQL.\n");
  sqlHost = systemSqlHost;
  sqlDbName = systemSqlDbName;
  user = systemSqlAdminUser || systemSqlUser;
  password = systemSqlAdminPassword || systemSqlPassword;
  port = systemSqlPort ? parseInt(systemSqlPort, 10) : 5432;
}

if (!sqlHost) {
  throw new Error("SQL_HOST must be set in environment variables.");
}
if (!sqlDbName) {
  throw new Error("SQL_DB_NAME must be set in environment variables.");
}
if (!user) {
  throw new Error("SQL_ADMIN_USER must be set in environment variables.");
}
if (!password) {
  throw new Error("SQL_ADMIN_PASSWORD must be set in environment variables.");
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle", // Output directory for migrations.
  dialect: "postgresql",
  schemaFilter: ["public"],
  dbCredentials: {
    host: sqlHost,
    user: user,
    password: password,
    database: sqlDbName,
    ssl: isSupabase && hasSupabasePassword ? { rejectUnauthorized: false } : false,
  },
  verbose: true,
});
