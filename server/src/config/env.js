require('dotenv').config();

const parseList = (value, fallback = []) => {
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
};

const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrls: parseList(process.env.CLIENT_URL, ['http://localhost:5173', 'http://localhost:4173']),
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  sessionSecret: process.env.SESSION_SECRET || 'dev-ephemeral-social-chat-secret-key',
  adminEmails: parseList(process.env.ADMIN_EMAILS, ['admin@socialchat.local']),
  adminTelegramIds: parseList(process.env.ADMIN_TELEGRAM_IDS, []),
  storageMode: process.env.STORAGE_MODE || 'json',
  allowDemoAuth: process.env.ALLOW_DEMO_AUTH !== 'false',
  databaseUrl: process.env.DATABASE_URL || '',
  mongodbUri: process.env.MONGODB_URI || '',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
};

module.exports = config;
