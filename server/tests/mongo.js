import { before, after } from "node:test";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import mongoose from "mongoose";
let dir, db;
before(async () => {
  // Never use application credentials or an existing database.
  dir = await mkdtemp(join(tmpdir(), "coin-test-"));
  db = spawn("mongod", ["--dbpath", dir, "--bind_ip", "127.0.0.1", "--port", "0"],
    { windowsHide: true, stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("MongoDB startup timeout")), 20000);
    db.once("error", reject);
    db.once("exit", code => { clearTimeout(timeout); reject(new Error("mongod exited " + code)); });
    let log = "";
    db.stdout.on("data", chunk => {
      log += chunk;
      const match = log.match(/Waiting for connections.*?"port":(\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
  });
  await mongoose.connect("mongodb://127.0.0.1:" + port + "/coin_test");
});

after(async () => {
  await mongoose.disconnect();
  if (db?.pid && db.exitCode === null) {
    const stopped = once(db, "exit");
    db.kill();
    await stopped;
  }
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 4 });
});

