import { resolve } from 'node:path';
import { loadEnvFile, projectRoot } from './load-env.js';
import { buildApp } from './app.js';

// Load `.env` (if present) BEFORE reading any process.env values below.
// Shell/Docker-provided variables always win — loadEnvFile never overrides.
const loadedEnv = loadEnvFile();

// Paths resolve against the repo root, not the launch cwd, so `npm start`,
// workspace dev scripts, and Docker all agree on where data lives.
const root = projectRoot();
const PORT = Number.parseInt(process.env.PORT || '8080', 10);
const DATA_DIR = process.env.DATA_DIR || resolve(root, 'data');
const BACKGROUNDS_DIR = process.env.BACKGROUNDS_DIR || resolve(root, 'backgrounds');
const STICKERS_DIR = process.env.STICKERS_DIR || resolve(root, 'stickers');
const THEMES_DIR = process.env.THEMES_DIR || resolve(root, 'themes');
const WEB_DIST = process.env.WEB_DIST || resolve(root, 'apps/web/dist');

async function main(): Promise<void> {
  const { app } = await buildApp({
    dataDir: DATA_DIR,
    backgroundsDir: BACKGROUNDS_DIR,
    stickersDir: STICKERS_DIR,
    themesDir: THEMES_DIR,
    webDistDir: WEB_DIST,
    adminCodeSeed: process.env.ADMIN_CODE,
    immichApiKey: process.env.IMMICH_API_KEY ?? '',
    smtpEnv: {
      host: process.env.SMTP_HOST,
      port: process.env.SMTP_PORT,
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      from: process.env.SMTP_FROM,
    },
  });

  await app.listen({ port: PORT, host: '0.0.0.0' });
  // NOTE: console.log, not app.log — the app runs with Fastify's logger
  // disabled, so app.log.* would be a silent no-op.
  console.log(`BoothStack Server listening on http://0.0.0.0:${PORT} (data: ${DATA_DIR})`);
  if (loadedEnv) console.log(`Environment loaded from ${loadedEnv}`);
  // Startup summary of env-provided integration config (secrets masked) —
  // makes "is my .env being picked up?" answerable from the log alone.
  const env = process.env;
  console.log(
    `Integrations — Immich base URL: ${env.IMMICH_BASE_URL || '(unset — admin page)'} · ` +
      `album: per-event (admin page) · api key: ${env.IMMICH_API_KEY ? 'set' : 'unset'} · ` +
      `enabled(env): ${env.IMMICH_ENABLED ?? '(admin page)'} | ` +
      `SMTP: ${env.SMTP_HOST ? `${env.SMTP_HOST}:${env.SMTP_PORT || 587}` : 'unset (emails queue locally)'}`,
  );
}

main().catch((err) => {
  console.error('Failed to start BoothStack Server:', err);
  process.exit(1);
});