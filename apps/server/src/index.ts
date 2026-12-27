import { resolve } from 'node:path';
import { loadEnvFile, projectRoot } from './load-env.js';
import { buildApp } from './app.js';

// Load `.env` (if present) BEFORE reading any process.env values below.
// Shell/Docker-provided variables always win — loadEnvFile never overrides.
loadEnvFile();

// Paths resolve against the repo root, not the launch cwd, so `npm start`,
// workspace dev scripts, and Docker all agree on where data lives.
const root = projectRoot();
const PORT = Number.parseInt(process.env.PORT || '8080', 10);
const DATA_DIR = process.env.DATA_DIR || resolve(root, 'data');
const BACKGROUNDS_DIR = process.env.BACKGROUNDS_DIR || resolve(root, 'backgrounds');
const STICKERS_DIR = process.env.STICKERS_DIR || resolve(root, 'stickers');
const WEB_DIST = process.env.WEB_DIST || resolve(root, 'apps/web/dist');

async function main(): Promise<void> {
  const { app } = await buildApp({
    dataDir: DATA_DIR,
    backgroundsDir: BACKGROUNDS_DIR,
    stickersDir: STICKERS_DIR,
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
  app.log.info(`Photobooth server listening on http://0.0.0.0:${PORT} (data: ${DATA_DIR})`);
}

main().catch((err) => {
  console.error('Failed to start photobooth server:', err);
  process.exit(1);
});