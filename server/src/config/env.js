require('dotenv').config();

const parseList = (value, fallback = []) => {
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
};

const ADMIN_EMAIL = 'cmnaveeen@gmail.com';

const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrls: parseList(process.env.CLIENT_URL, ['http://localhost:5173', 'http://localhost:4173']),
  supabaseUrl: String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  supabaseAnonKey: String(process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  supabaseJwtSecret: String(process.env.SUPABASE_JWT_SECRET || '').trim(),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  sessionSecret: process.env.SESSION_SECRET || 'dev-ephemeral-social-chat-secret-key',
  adminEmail: ADMIN_EMAIL,
  allowDemoAuth: process.env.ALLOW_DEMO_AUTH !== 'false',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
};

module.exports = config;
