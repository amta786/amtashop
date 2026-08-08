// First, preserve the platform-injected environment variables before we load .env overrides
const systemSqlHost = process.env.SQL_HOST;
const systemSqlUser = process.env.SQL_USER;
const systemSqlPassword = process.env.SQL_PASSWORD;
const systemSqlDbName = process.env.SQL_DB_NAME;
const systemSqlPort = process.env.SQL_PORT;

import dotenv from 'dotenv';
dotenv.config({ override: true });

import { drizzle } from 'drizzle-orm/node-postgres';
import pkg from 'pg';
import * as schema from './schema.ts';

const { Pool } = pkg;

let activePool: any = null;
let primaryPool: any = null;
let backupPool: any = null;
let isPrimaryFailed = false;
let initialized = false;

// Initialize both pools (primary/custom and backup/platform)
export const initPools = () => {
  if (initialized) return;
  initialized = true;

  // 1. Create the backup pool (the platform-injected Cloud SQL database, which is guaranteed to work)
  if (systemSqlHost) {
    const isUnixSocket = systemSqlHost.startsWith('/');
    const port = isUnixSocket 
      ? 5432 
      : (systemSqlPort ? parseInt(systemSqlPort, 10) : 5432);

    backupPool = new Pool({
      host: systemSqlHost,
      user: systemSqlUser,
      password: systemSqlPassword,
      database: systemSqlDbName,
      port,
      connectionTimeoutMillis: 15000,
    });

    backupPool.on('error', (err: any) => {
      console.error('[PostgreSQL] Unexpected error on Backup Pool client:', err);
    });
  }

  // 2. Create the primary pool if DATABASE_URL, SQL_HOST, or SUPABASE_URL is provided
  let customHost = process.env.SQL_HOST;
  const databaseUrl = process.env.DATABASE_URL;
  const supabaseUrl = process.env.SUPABASE_URL;

  let dbUser = process.env.SQL_USER || process.env.SQL_ADMIN_USER || 'postgres';
  let dbPassword = process.env.SUPABASE_DB_PASSWORD || process.env.SQL_PASSWORD || process.env.SQL_ADMIN_PASSWORD || '';
  let dbName = process.env.SQL_DB_NAME || 'postgres';
  let dbPort = process.env.SQL_PORT ? parseInt(process.env.SQL_PORT, 10) : 5432;

  if (databaseUrl && databaseUrl.trim() !== '') {
    try {
      const parsed = new URL(databaseUrl.trim());
      customHost = parsed.hostname;
      if (parsed.port) dbPort = parseInt(parsed.port, 10);
      if (parsed.username) dbUser = decodeURIComponent(parsed.username);
      if (parsed.password) dbPassword = decodeURIComponent(parsed.password);
      if (parsed.pathname && parsed.pathname.length > 1) dbName = parsed.pathname.substring(1);
    } catch (e) {
      console.error('[PostgreSQL] Error parsing DATABASE_URL:', e);
    }
  } else if (!customHost && supabaseUrl) {
    const cleanedUrl = supabaseUrl.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (cleanedUrl.includes('supabase')) {
      const projectRef = cleanedUrl.replace(/\.supabase\.co$/, '').replace(/^(api\.|app\.|db\.)?/, '');
      customHost = `db.${projectRef}.supabase.co`;
    } else {
      customHost = cleanedUrl;
    }
  }

  const isSupabase = Boolean(
    (customHost && customHost.includes('supabase')) || 
    (databaseUrl && databaseUrl.includes('supabase')) || 
    supabaseUrl
  );
  const hasSupabasePassword = Boolean(dbPassword && dbPassword.trim() !== '');
  
  const hasPrimary = Boolean(customHost && customHost !== systemSqlHost);

  if (hasPrimary) {
    if (isSupabase && !hasSupabasePassword) {
      console.warn('[Supabase Setup] SUPABASE_DB_PASSWORD / DATABASE_URL password is not set or empty in .env. Automatically falling back to platform-provided Google Cloud SQL database.');
      activePool = backupPool;
      return;
    }

    primaryPool = new Pool({
      host: customHost,
      user: dbUser,
      password: dbPassword,
      database: dbName,
      port: dbPort,
      ssl: isSupabase ? { rejectUnauthorized: false } : false,
      connectionTimeoutMillis: 10000,
    });

    primaryPool.on('error', (err: any) => {
      console.error('[PostgreSQL] Unexpected error on Primary Pool client:', err);
      if (!isPrimaryFailed) {
        console.warn('[PostgreSQL] Primary Pool error encountered. Permanently falling back to Backup Pool.');
        isPrimaryFailed = true;
        activePool = backupPool;
      }
    });

    activePool = primaryPool;
  } else {
    activePool = backupPool;
  }
};

// Create a Proxy that transparently delegates all calls to the active pool.
// If a query or connection attempt fails on the primary pool, we catch the error,
// print a helpful warning, permanently switch activePool to the backup pool,
// and retry the operation on the backup pool so that the application remains fully functional.
export const poolProxy = new Proxy({}, {
  get(target, prop, receiver) {
    initPools();
    const currentPool = activePool || backupPool;
    if (!currentPool) return undefined;

    if (prop === 'query') {
      return async (...args: any[]) => {
        const pool = activePool || backupPool;
        if (pool === primaryPool && !isPrimaryFailed) {
          try {
            return await pool.query(...args);
          } catch (err: any) {
            console.warn('[PostgreSQL] Primary Pool query failed. Automatically falling back to Backup Pool. Error:', err.message || err);
            isPrimaryFailed = true;
            activePool = backupPool;
            return await backupPool.query(...args);
          }
        }
        return await pool.query(...args);
      };
    }

    if (prop === 'connect') {
      return async (...args: any[]) => {
        const pool = activePool || backupPool;
        if (pool === primaryPool && !isPrimaryFailed) {
          try {
            return await pool.connect(...args);
          } catch (err: any) {
            console.warn('[PostgreSQL] Primary Pool connection failed. Automatically falling back to Backup Pool. Error:', err.message || err);
            isPrimaryFailed = true;
            activePool = backupPool;
            return await backupPool.connect(...args);
          }
        }
        return await pool.connect(...args);
      };
    }

    const value = Reflect.get(currentPool, prop, receiver);
    if (typeof value === 'function') {
      return value.bind(currentPool);
    }
    return value;
  }
});

// Backward compatibility: export a createPool function that returns our proxy pool
export const createPool = () => poolProxy;

// Initialize Drizzle with the proxy pool and schema
export const db = drizzle(poolProxy as any, { schema });

// Auto-initialize schema (CREATE TABLE IF NOT EXISTS) for primary database / Supabase
export const ensureDatabaseSchema = async () => {
  try {
    initPools();
    console.log('[PostgreSQL] Initializing database schema and verifying tables...');
    
    await (poolProxy as any).query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password TEXT DEFAULT 'customer123',
        role TEXT NOT NULL DEFAULT 'customer',
        avatar TEXT,
        phone TEXT,
        addresses TEXT,
        total_spent DOUBLE PRECISION NOT NULL DEFAULT 0,
        total_earned DOUBLE PRECISION NOT NULL DEFAULT 0,
        loyalty_tier TEXT NOT NULL DEFAULT 'Bronze',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );

      ALTER TABLE users ADD COLUMN IF NOT EXISTS password TEXT DEFAULT 'customer123';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS total_spent DOUBLE PRECISION NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS total_earned DOUBLE PRECISION NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS loyalty_tier TEXT NOT NULL DEFAULT 'Bronze';

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        images TEXT NOT NULL,
        price DOUBLE PRECISION NOT NULL,
        discount DOUBLE PRECISION NOT NULL DEFAULT 0,
        category TEXT NOT NULL,
        brand TEXT NOT NULL,
        sku TEXT NOT NULL,
        stock INTEGER NOT NULL,
        rating DOUBLE PRECISION NOT NULL DEFAULT 0,
        reviews_count INTEGER NOT NULL DEFAULT 0,
        tags TEXT,
        specifications TEXT,
        variants TEXT,
        shipping_info TEXT,
        seller_id TEXT,
        video_url TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );

      ALTER TABLE products ADD COLUMN IF NOT EXISTS seller_id TEXT;
      ALTER TABLE products ADD COLUMN IF NOT EXISTS video_url TEXT;

      CREATE TABLE IF NOT EXISTS product_media (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        media_type TEXT NOT NULL,
        file_name TEXT NOT NULL,
        media_url TEXT NOT NULL,
        thumbnail_url TEXT,
        display_order INTEGER NOT NULL DEFAULT 0,
        is_primary BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        guest_email TEXT,
        items TEXT NOT NULL,
        shipping_address TEXT NOT NULL,
        billing_address TEXT NOT NULL,
        payment_method TEXT NOT NULL,
        payment_status TEXT NOT NULL,
        order_status TEXT NOT NULL,
        coupon_applied TEXT,
        discount_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        tax_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        shipping_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
        total_amount DOUBLE PRECISION NOT NULL,
        tracking_number TEXT,
        tracking_carrier TEXT,
        tracking_history TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        buyer_id TEXT,
        seller_id TEXT,
        amount DOUBLE PRECISION NOT NULL,
        commission_rate DOUBLE PRECISION NOT NULL DEFAULT 10,
        buyer_cashback DOUBLE PRECISION NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);
    console.log('[PostgreSQL] Database schema initialized and verified successfully.');
  } catch (err: any) {
    console.error('[PostgreSQL] Error in ensureDatabaseSchema:', err.message || err);
  }
};

