import "dotenv/config";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/app_db";
process.env.SESSION_SECRET = process.env.SESSION_SECRET ?? "test-secret-for-vitest";
process.env.ALLOW_DEV_LOGIN = process.env.ALLOW_DEV_LOGIN ?? "1";
