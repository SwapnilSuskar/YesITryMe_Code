import { test, before } from "node:test";
import assert from "node:assert/strict";
import "./mongo.js";
import mongoose from "mongoose";
import Coin from "../models/Coin.js";
import Product from "../models/Product.js";
import ProductOrder from "../models/ProductOrder.js";
import Request from "../models/WithdrawalRequest.js";
import { createProductOrder } from "../controllers/productOrderController.js";
import { approveWithdrawalRequest, processWithdrawal, rejectWithdrawalRequest } from "../controllers/coinsController.js";

before(async () => { await Coin.init(); });

const response = () => ({
  code: 200,
  status(code) { this.code = code; return this; },
  json(body) { this.body = body; return this; },
});
const load = userId => Coin.findOne({ userId });
const successes = results => results.filter(r => r.status === "fulfilled").length;

test("concurrent creation and credits preserve every ledger entry", async () => {
  const wallets = await Promise.all(Array.from({ length: 10 }, () => Coin.getOrCreateWallet("earn")));
  await Promise.all(wallets.map((w, i) => w.addCoins("view", 1000, {}, "earn-" + i)));
  const w = await load("earn");
  assert.deepEqual([w.balance, w.totalEarned, w.activeIncome, w.transactions.length], [10000, 10000, 10000, 10]);
  assert.equal(w.transactions[0].status, "completed");
  assert.ok(w.transactions[0].createdAt);
});

test("stale wallets cannot overspend or refund twice", async () => {
  const w = await Coin.create({ userId: "buyer", balance: 100 });
  const other = await load("buyer");
  const results = await Promise.allSettled([w, other].map((doc, i) => doc.deductCoins("product_order", 100, {}, "order" + i)));
  assert.equal(successes(results), 1);
  const current = await load("buyer");
  assert.equal(current.balance, 0);
  await assert.rejects(current.deductCoins("product_order", 100, {}, current.transactions[0].reference), /already applied/);
  assert.equal(successes(await Promise.allSettled([w, other].map(doc => doc.restoreCoins("product_order", 100, {}, "refund")))), 1);
  const result = await load("buyer");
  assert.deepEqual([result.balance, result.totalWithdrawn, result.transactions.length], [100, 0, 2]);
});

test("activation is granted once and refreshes the returned wallet", async () => {
  const w = await Coin.create({ userId: "bonus" });
  const other = await load("bonus");
  await w.addCoins("activation_bonus", 1000, {}, "bonus");
  assert.equal(w.balance, 1000);
  assert.equal(w.activationBonusGranted, true);
  await assert.rejects(other.addCoins("activation_bonus", 1000, {}, "bonus2"), /already granted/);
});

async function pending(userId, balance) {
  const w = await Coin.create({ userId, balance });
  const request = await Request.create({ userId, coins: 20000, amount: 200 });
  const withdrawalId = "WITHDRAWAL_REQUEST_" + request.id;
  await w.addTransaction("withdrawal", -20000, { status: "pending" }, withdrawalId, "pending");
  return { user: { role: "admin", userId: "admin" }, params: { requestId: request.id }, body: { withdrawalId, action: "approve" } };
}

test("both admin routes competing for approval debit exactly once", async () => {
  const req = await pending("approve", 60000);
  const responses = [response(), response()];
  await Promise.all([approveWithdrawalRequest(req, responses[0]), processWithdrawal(req, responses[1])]);
  assert.equal(responses.filter(r => r.code === 200).length, 1);
  const w = await load("approve");
  assert.deepEqual([w.balance, w.totalWithdrawn], [40000, 20000]);
  assert.equal((await Request.findById(req.params.requestId)).status, "approved");
});

test("failed approval stays pending and rejection never credits unspent coins", async () => {
  const req = await pending("reject", 5000);
  const res = response();
  await approveWithdrawalRequest(req, res);
  assert.equal(res.code, 400);
  assert.equal((await Request.findById(req.params.requestId)).status, "pending");
  await rejectWithdrawalRequest(req, response());
  assert.equal((await Request.findById(req.params.requestId)).status, "rejected");
  assert.equal((await load("reject")).balance, 5000);
});

test("checkout caps discounts and never debits on creation or insert failure", async t => {
  process.env.FLAT_DELIVERY_CHARGE = "0";
  await Coin.create({ userId: "shop", balance: 10000 });
  const productId = new mongoose.Types.ObjectId();
  await Product.collection.insertOne({ _id: productId, title: "Test", status: "active", pricing: [{ packageName: "one", price: 100 }] });
  const req = { user: { userId: "shop" }, body: {
    items: [{ productId, packageName: "one", quantity: 1 }], coinDiscountRupees: 100,
    shipping: { fullName: "Test", address: "Test", mobile: "9000000000", pincode: "400001" },
  }};
  const res = response();
  await createProductOrder(req, res);
  assert.equal(res.code, 201);
  assert.equal(res.body.data.amountPayable, 80);
  assert.equal(res.body.data.coinsDeducted, false);
  t.mock.method(console, "error", () => {});
  t.mock.method(ProductOrder, "create", async () => { throw new Error("simulated order failure"); });
  const failed = response();
  await createProductOrder(req, failed);
  assert.equal(failed.code, 500);
  assert.equal(failed.body.message, "simulated order failure");
  const w = await load("shop");
  assert.equal(w.balance, 10000);
  assert.equal(w.transactions.length, 0);
});

test("retry after a request write failure syncs the first approval without a second debit", async t => {
  const req = await pending("retry", 50000);
  t.mock.method(console, "error", () => {});
  const failure = t.mock.method(Request, "findOneAndUpdate", async () => { throw new Error("interrupted"); });
  const first = response();
  await approveWithdrawalRequest(req, first);
  assert.equal(first.code, 500);
  failure.mock.restore();
  assert.equal((await load("retry")).balance, 30000);
  const retry = response();
  req.user.userId = "another-admin";
  await approveWithdrawalRequest(req, retry);
  assert.equal(retry.code, 200);
  assert.equal(retry.body.data.approvedBy, "admin");
  assert.equal((await load("retry")).balance, 30000);
});

test("duplicate debit references are blocked even with enough balance for both", async () => {
  const w = await Coin.create({ userId: "duplicate", balance: 500 });
  const other = await load("duplicate");
  const results = await Promise.allSettled([w, other].map(doc => doc.deductCoins("product_order", 100, {}, "same")));
  assert.equal(successes(results), 1);
  assert.match(results.find(r => r.status === "rejected").reason.message, /already applied/);
  const saved = await load("duplicate");
  assert.deepEqual([saved.balance, saved.totalWithdrawn, saved.transactions.length], [400, 100, 1]);
});
