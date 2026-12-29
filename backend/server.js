import app from './src/app.js';
import env from './src/config/env.js';
import { testConnection, closePool } from './src/config/db.js';

let server = null;

async function start() {
  try {
    await testConnection();
    console.log(
      `[DB] Connected to MySQL (${env.db.host}:${env.db.port}/${env.db.database})`
    );
  } catch (err) {
    console.error('[DB] Failed to connect to MySQL:', err.message);
    console.error(
      '[DB] Verify backend/.env credentials and ensure schema.sql has been imported.'
    );
    process.exit(1);
  }

  server = app.listen(env.port, () => {
    console.log(
      `[API] CodeGama Wallet API running on http://localhost:${env.port} (${env.nodeEnv})`
    );
    console.log(
      `[API] Default currency: ${env.currency.default} | Supported: ${env.currency.supported.join(', ')}`
    );
    console.log(
      `[API] Daily outbound limit: INR ${env.fraud.dailyLimitInr} | Burst rule: ${env.fraud.burstMaxCount}+ tx >= INR ${env.fraud.highValueThresholdInr} in ${env.fraud.burstWindowMinutes} min`
    );
  });
}

async function shutdown(signal) {
  console.log(`\n[API] Received ${signal}. Shutting down gracefully...`);
  if (server) {
    server.close(async () => {
      await closePool();
      console.log('[API] Shutdown complete.');
      process.exit(0);
    });
  } else {
    await closePool();
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
