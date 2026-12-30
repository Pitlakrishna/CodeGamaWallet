import mysql from 'mysql2/promise';
import env from './env.js';

const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: env.db.connectionLimit,
  queueLimit: 0,
  timezone: 'local', // Matches MySQL SYSTEM timezone so timestamps serialize to true UTC ISO strings
  decimalNumbers: false, // Preserve exact DECIMAL(18,4)/(18,6) strings from MySQL
  supportBigNumbers: true,
  bigNumberStrings: false,
  multipleStatements: false,
  allowPublicKeyRetrieval: env.db.allowPublicKeyRetrieval,
});

async function testConnection() {
  const conn = await pool.getConnection();
  try {
    await conn.ping();
  } finally {
    conn.release();
  }
}

async function closePool() {
  await pool.end();
}

export { pool, testConnection, closePool };
