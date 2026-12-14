// Loads the single root .env file and exposes a typed config object.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env'), quiet: true });

const bool = (v, def = false) => (v === undefined || v === '' ? def : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));
const int = (v, def) => (Number.isFinite(Number.parseInt(v, 10)) ? Number.parseInt(v, 10) : def);

const env = process.env;
const nodeEnv = env.NODE_ENV || 'development';

export const config = {
  nodeEnv,
  isProd: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: int(env.PORT, 4000),
  clientUrls: (env.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  appBaseUrl: env.APP_BASE_URL || env.CLIENT_URL || 'http://localhost:5173',
  trustProxy: int(env.TRUST_PROXY, 0),
  cookieSecure: bool(env.COOKIE_SECURE, nodeEnv === 'production'),
  db: {
    host: env.DB_HOST || 'localhost',
    port: int(env.DB_PORT, 3306),
    name: env.DB_NAME || 'raers_db',
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
  },
  jwt: {
    secret: env.JWT_SECRET || '',
    expiresIn: env.JWT_EXPIRES_IN || '8h',
  },
  uploads: {
    dir: path.resolve(ROOT_DIR, env.UPLOAD_DIR || 'server/uploads'),
    maxMb: int(env.MAX_UPLOAD_MB, 5),
  },
  email: {
    host: env.EMAIL_HOST || '',
    port: int(env.EMAIL_PORT, 587),
    secure: bool(env.EMAIL_SECURE, false),
    user: env.EMAIL_USER || '',
    password: env.EMAIL_PASSWORD || '',
    from: env.EMAIL_FROM || 'RAERS <no-reply@example.com>',
  },
  sms: {
    provider: (env.SMS_PROVIDER || '').toLowerCase(),
    apiKey: env.SMS_API_KEY || '',
    username: env.SMS_USERNAME || '',
    senderId: env.SMS_SENDER_ID || '',
    callbackToken: env.SMS_CALLBACK_TOKEN || '',
  },
};

export function assertConfig() {
  const weak = !config.jwt.secret || config.jwt.secret.length < 32 || config.jwt.secret.startsWith('replace_with');
  if (weak) {
    const msg = 'JWT_SECRET is missing or too weak (min 32 chars). Set it in the root .env file.';
    if (config.isProd) throw new Error(msg);
    console.warn(`[config] WARNING: ${msg}`);
  }
}
