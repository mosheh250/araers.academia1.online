import http from 'node:http';
import { assertConfig, config } from './config/env.js';
import { pingDatabase, pool } from './config/database.js';
import { createApp } from './app.js';
import { initSocket } from './services/socket.js';
import { flushBackground } from './services/incidentService.js';
import { isEmailConfigured } from './services/emailService.js';
import { isSmsConfigured } from './services/smsService.js';

assertConfig();

const app = createApp();
const server = http.createServer(app);
initSocket(server);

// Passenger (cPanel / DirectAdmin) provides its own port/socket via PORT.
const port = process.env.PORT || config.port;

server.listen(port, async () => {
  console.log(`[raers] ${config.nodeEnv} server listening on ${port}`);
  try {
    await pingDatabase();
    console.log(`[raers] database connected (${config.db.name}@${config.db.host})`);
  } catch (err) {
    console.error(`[raers] WARNING: database not reachable: ${err.message}. Run \`npm run seed\` after configuring .env.`);
  }
  console.log(`[raers] channels: in-app=on, email=${isEmailConfigured() ? 'on' : 'off (not configured)'}, sms=${isSmsConfigured() ? 'on' : 'off (not configured)'}`);
});

async function shutdown(signal) {
  console.log(`[raers] ${signal} received, shutting down`);
  server.close();
  await flushBackground();
  await pool.end().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
