import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile();

function need(name: string, minLength = 1): string {
  const value = process.env[name] ?? '';
  if (value.length < minLength) {
    throw new Error(`Set ${name} in backend/.env (at least ${minLength} characters)`);
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 4100),
  mongoUrl: need('MONGO_URL'),
  jwtSecret: need('JWT_SECRET', 32),
  pinExportKey: process.env.PIN_EXPORT_KEY ?? '',
  adminEmail: need('ADMIN_EMAIL').toLowerCase(),
  adminPassword: need('ADMIN_PASSWORD', 8),
  production: process.env.NODE_ENV === 'production',
};
