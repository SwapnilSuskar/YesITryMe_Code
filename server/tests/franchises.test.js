import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import express from "express";
import jwt from "jsonwebtoken";
import "./mongo.js";
import User from "../models/User.js";
import router from "../routes/franchises.js";

let server, base, owner, other;
before(async () => {
  process.env.JWT_SECRET = randomUUID();
  const users = ["ADMIN", "YITM01", "YITM02", "BLOCKED"].map((userId, i) => ({
    userId, isActive: true, status: i === 3 ? "blocked" : "active",
    role: i ? "user" : "admin", firstName: "Sample", lastName: userId,
    mobile: "900000000" + i, email: userId + "@example.test", referralLink: userId,
  }));
  const { insertedIds } = await User.collection.insertMany(users);
  owner = String(insertedIds[1]);
  other = String(insertedIds[2]);
  const app = express();
  app.use(express.json(), router);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => server?.close());

async function call(path, userId = "ADMIN", body, method = body ? "POST" : "GET") {
  const headers = { "Content-Type": "application/json" };
  if (userId) headers.Authorization = "Bearer " + jwt.sign({ userId }, process.env.JWT_SECRET);
  const res = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
  const json = await res.json();
  return { code: res.status, ...json };
}
const grant = pin => ({ pin, owner, district: "Pune", state: "Maharashtra" });

test("only admins manage PINs and look up eligible users", async () => {
  assert.equal((await call("/mine", null)).code, 401);
  assert.equal((await call("/mine", "BLOCKED")).code, 403);
  assert.equal((await call("/", "YITM01", grant("411001"))).code, 403);
  assert.equal((await call("/member?q=9000000001", "YITM02")).code, 403);
  assert.equal((await call("/member?q=9000000001")).data._id, owner);
  assert.equal((await call("/member?q=BLOCKED")).code, 404);
  assert.equal((await call("/", "ADMIN", grant("011111"))).code, 400);
});

test("concurrent grants reserve one PIN once, and one owner can hold several", async () => {
  const results = await Promise.all([1, 2].map(() => call("/", "ADMIN", grant("411001"))));
  assert.deepEqual(results.map(r => r.code).sort(), [201, 409]);
  assert.equal((await call("/", "ADMIN", grant("411002"))).code, 201);
  const mine = await call("/mine", "YITM01");
  assert.equal(mine.data.length, 2);
  assert.equal(mine.data[0].history, undefined);
  assert.equal((await call("/mine", "YITM02")).data.length, 0);
  assert.equal((await call("/?q=YITM01")).total, 2);
});

test("suspension reserves a PIN, release permits reassignment, stale edits fail", async () => {
  const pin = "411003";
  const change = (version, status) => call("/" + pin, "ADMIN", { version, status }, "PATCH");
  const item = await call("/", "ADMIN", grant(pin));
  const suspended = await change(item.data.__v, "suspended");
  assert.equal(suspended.code, 200);
  const next = { ...grant(pin), owner: other };
  assert.equal((await call("/", "ADMIN", next)).code, 409);
  const active = await change(suspended.data.__v, "active");
  assert.equal(active.code, 200);
  assert.equal((await change(active.data.__v, "released")).code, 200);
  assert.equal((await call("/", "ADMIN", next)).code, 201);
  assert.equal((await change(active.data.__v, "released")).code, 409);
  assert.equal((await call("/mine", "YITM01")).data.some(f => f._id === pin), false);
  assert.equal((await call("/mine", "YITM02")).data[0]._id, pin);
  assert.equal((await call("/" + pin + "/history")).data.length, 5);
  assert.equal((await call("/" + pin + "/history", "YITM01")).code, 403);
});

test("admins can edit, transfer, delete, restore and reuse a territory", async () => {
  const pin = "411004";
  const path = "/" + pin;
  const patch = (item, fields) => call(path, "ADMIN", { version: item.__v, ...fields }, "PATCH");
  const { data: item } = await call("/", "ADMIN", grant(pin));
  assert.match((await call("/member?q=BLOCKED")).message, /blocked/);
  assert.equal((await call("/member?q=%2B91%209000000002")).data._id, other);
  const location = { district: "Mumbai", state: "Maharashtra" };
  const edited = await patch(item, location);
  assert.equal(edited.data.assignedAt, item.assignedAt);
  assert.equal((await call("/?q=mumb&sort=pin")).data[0]._id, pin);
  assert.equal((await patch(item, location)).code, 409);
  const blocked = await User.findOne({ userId: "BLOCKED" });
  assert.equal((await patch(edited.data, { ...location, owner: blocked.id })).code, 404);
  const moved = await patch(edited.data, { ...location, owner: other });
  assert.equal(moved.data.userId, "YITM02");
  assert.ok((await call("/?q=9000000002")).data.some(row => row._id === pin));
  const body = { version: moved.data.__v };
  assert.equal((await call(path, "YITM02", body, "DELETE")).code, 403);
  const deleted = await call(path, "ADMIN", body, "DELETE");
  assert.equal(deleted.data.status, "deleted");
  assert.equal((await call(path, "ADMIN", body, "DELETE")).code, 409);
  assert.equal((await call("/?q=" + pin)).total, 0);
  assert.equal((await call("/?status=deleted")).total, 1);
  assert.ok(!(await call("/mine", "YITM02")).data.some(row => row._id === pin));
  assert.equal((await patch(deleted.data, { status: "active" })).code, 409);
  const restored = await patch(deleted.data, { status: "released" });
  assert.equal(restored.data.status, "released");
  await call(path, "ADMIN", { version: restored.data.__v }, "DELETE");
  assert.equal((await call("/", "ADMIN", grant(pin))).code, 201);
  assert.equal((await call(path + "/history")).data.length, 7);
});
