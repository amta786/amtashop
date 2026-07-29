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

  // 2. Create the primary pool if defined and different from the backup
  const customHost = process.env.SQL_HOST;
  const isSupabase = customHost && customHost.includes('supabase');
  const hasSupabasePassword = process.env.SUPABASE_DB_PASSWORD && process.env.SUPABASE_DB_PASSWORD.trim() !== "";
  
  const hasPrimary = customHost && customHost !== systemSqlHost;

  if (hasPrimary) {
    if (isSupabase && !hasSupabasePassword) {
      console.warn('[Supabase Setup] SUPABASE_DB_PASSWORD is not set or empty in .env. Automatically falling back to platform-provided Google Cloud SQL database.');
      activePool = backupPool;
      return;
    }

    const dbPassword = isSupabase ? process.env.SUPABASE_DB_PASSWORD : (process.env.SQL_PASSWORD || process.env.SQL_ADMIN_PASSWORD);

    primaryPool = new Pool({
      host: customHost,
      user: process.env.SQL_USER || 'postgres',
      password: dbPassword,
      database: process.env.SQL_DB_NAME || 'postgres',
      port: process.env.SQL_PORT ? parseInt(process.env.SQL_PORT, 10) : 5432,
      ssl: isSupabase ? { rejectUnauthorized: false } : false,
      connectionTimeoutMillis: 5000, // Short timeout for fast fallback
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

