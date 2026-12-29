import EmbeddedPostgres from "embedded-postgres";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { createApp } from "../dist/app.js";
import { createPool } from "../dist/db.js";
import { readConfig } from "../dist/config.js";

export async function run(callback) {
  const temp = await mkdtemp(join(tmpdir(), "walletflow-browser-"));
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  probe.close();
  const password = randomUUID();
  const db = new EmbeddedPostgres({
    databaseDir: join(temp, "db"),
    user: "wallet",
    password,
    port,
    persistent: false,
    autoRehydrateSymlinks: true,
    postgresFlags: [
      "-c",
      "unix_socket_directories=",
      "-c",
      "listen_addresses=127.0.0.1",
    ],
    onLog: () => {},
  });
  const cfg = readConfig({
    DATABASE_URL: `postgresql://wallet:${password}@127.0.0.1:${port}/postgres`,
    JWT_SECRET: randomUUID(),
    ...(callback ? { USER_RATE_LIMIT: "500", FINANCIAL_RATE_LIMIT: "12" } : {}),
  });
  const pool = createPool(cfg);
  let server,
    started = false;
  try {
    await db.initialise();
    await db.start();
    started = true;
    await pool.query(
      await readFile(new URL("../sql/001_init.sql", import.meta.url), "utf8"),
    );
    const site = express();
    site.use(express.static("dist"));
    site.use((req, res, next) =>
      req.path.startsWith("/api") ||
      req.path.startsWith("/docs") ||
      req.path === "/openapi.json"
        ? next()
        : res.sendFile("index.html", { root: "dist" }),
    );
    site.use(createApp(cfg, pool));
    server = site.listen(callback ? 0 : 4173, "127.0.0.1");
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port;
    if (callback) await callback(url, cfg);
    else {
      console.log(
        "Temporary WalletFlow demo at " +
          url +
          " · Ctrl+C to stop and discard data",
      );
      await once(process, "SIGINT");
    }
  } finally {
    server?.close();
    await pool.end();
    if (started) await db.stop();
    await rm(temp, { force: true, recursive: true });
  }
}
if (process.argv.includes("--demo")) await run();
