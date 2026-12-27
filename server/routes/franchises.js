import express from "express";
import Franchise from "../models/Franchise.js";
import User from "../models/User.js";
import { protect, admin } from "../middleware/authMiddleware.js";

const router = express.Router();
const manage = express.Router();
const clean = value => typeof value === "string" ? value.trim() : "";
const pinFormat = /^[1-9]\d{5}$/;
const fail = (res, code, message) => res.status(code).json({ success: false, message });
const eligible = { role: "user", isActive: true, status: { $ne: "blocked" } };
const ownerFields = "userId firstName lastName isActive status";
const conflict = "This PIN is already reserved or has changed. Refresh the list.";
const handle = fn => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, conflict);
    console.error("Franchise operation failed", error.message);
    fail(res, 500, "Could not complete the franchise request.");
  }
};

router.use(protect, (req, res, next) => {
  if (!req.user.isActive || req.user.status === "blocked") return fail(res, 403, "Account unavailable.");
  res.set("Cache-Control", "no-store");
  next();
});

router.get("/mine", handle(async (req, res) => {
  const data = await Franchise.find({ owner: req.user._id, status: { $in: ["active", "suspended"] } })
    .select("district state status assignedAt").sort({ _id: 1 }).lean();
  res.json({ success: true, data });
}));

router.use("/", admin, manage);

function mobileNumber(key) {
  const digits = key.replace(/[()\s-]/g, "").replace(/^\+91/, "");
  return /^\d{10}$/.test(digits) ? digits : null;
}

manage.get("/member", handle(async (req, res) => {
  const key = clean(req.query.q);
  if (!key || key.length > 60) return fail(res, 400, "Enter a user ID or mobile number.");
  const mobile = mobileNumber(key);
  const data = await User.findOne(mobile ? { mobile } : { userId: key.toUpperCase() })
    .select(ownerFields + " role").lean();
  if (!data) return fail(res, 404, "No account matches that ID or mobile number.");
  if (data.role !== "user") return fail(res, 404, "Only regular users can hold a franchise.");
  if (data.status === "blocked") return fail(res, 404, "This account is blocked.");
  if (!data.isActive) return fail(res, 404, "This account is inactive.");
  res.json({ success: true, data });
}));

manage.get("/", handle(async (req, res) => {
  const q = clean(req.query.q).toUpperCase();
  const status = clean(req.query.status);
  const page = Number(req.query.page || 1);
  const sort = clean(req.query.sort) || "updated";
  if (!["updated", "pin", "assigned"].includes(sort) || !Number.isSafeInteger(page) || page < 1 || page > 100000 || q.length > 60 ||
      (status && !["active", "suspended", "released", "deleted"].includes(status))) {
    return fail(res, 400, "Invalid franchise filters.");
  }
  const filter = {};
  const mobile = mobileNumber(q);
  if (mobile) {
    const user = await User.findOne({ mobile }).select("_id").lean();
    filter.owner = user?._id || null;
  } else if (pinFormat.test(q)) filter._id = q;
  else if (q) {
    const literal = new RegExp(q.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&"), "i");
    filter.$or = [{ userId: q }, { district: literal }, { state: literal }];
  }
  filter.status = status || { $ne: "deleted" };
  const order = sort === "pin" ? { _id: 1 } : sort === "assigned" ? { assignedAt: -1, _id: 1 } : { updatedAt: -1, _id: 1 };
  const [data, total] = await Promise.all([
    Franchise.find(filter).select("-history").populate("owner", ownerFields)
      .sort(order).skip((page - 1) * 20).limit(20).lean(),
    Franchise.countDocuments(filter),
  ]);
  res.json({ success: true, data, total });
}));

manage.get("/:pin/history", handle(async (req, res) => {
  const item = await Franchise.findById(req.params.pin).select("history").lean();
  if (!item) return fail(res, 404, "PIN not found.");
  res.json({ success: true, data: item.history.reverse() });
}));

manage.post("/", handle(async (req, res) => {
  const { pin, owner, district, state } = Object.fromEntries(
    ["pin", "owner", "district", "state"].map(k => [k, clean(req.body?.[k])])
  );
  if (!pinFormat.test(pin)) return fail(res, 400, "Enter a six-digit Indian PIN code.");
  if (![district, state].every(v => v.length >= 2 && v.length <= 80)) {
    return fail(res, 400, "Enter the district and state or union territory.");
  }
  if (!/^[a-f\d]{24}$/i.test(owner)) return fail(res, 400, "Select a user first.");
  const user = await User.findOne({ _id: owner, ...eligible }).select("userId").lean();
  if (!user) return fail(res, 404, "This user is no longer eligible.");
  const at = new Date();
  const grant = { owner, userId: user.userId, district, state, status: "active" };
  // An upsert against a reserved PIN hits the unique _id and returns 409.
  const data = await Franchise.findOneAndUpdate(
    { _id: pin, status: { $in: ["released", "deleted"] } },
    { $set: { ...grant, assignedAt: at }, $inc: { __v: 1 },
      $push: { history: { ...grant, by: req.user.userId, at } } },
    { new: true, upsert: true, runValidators: true, projection: { history: 0 } }
  );
  res.status(201).json({ success: true, data });
}));

async function update(req, res) {
  const { pin } = req.params;
  const { version, status, owner, district, state } = req.body || {};
  if (!pinFormat.test(pin) || !Number.isSafeInteger(version)) return fail(res, 400, "Invalid PIN or version.");
  const current = await Franchise.findOne({ _id: pin, __v: version }).select("-history").lean();
  if (!current) return fail(res, 409, conflict);

  const at = new Date();
  const changes = {};
  let action;
  if (req.method === "DELETE") {
    if (current.status === "deleted") return fail(res, 409, conflict);
    changes.status = "deleted";
    action = "Deleted";
  } else if (status !== undefined) {
    const transitions = {
      active: ["suspended", "released"], suspended: ["active", "released"],
      released: [], deleted: ["released"],
    };
    if (!transitions[current.status].includes(status)) return fail(res, 409, conflict);
    if (status === "active" && !await User.exists({ _id: current.owner, ...eligible })) {
      return fail(res, 409, "This account cannot be reactivated.");
    }
    changes.status = status;
    action = current.status === "deleted" ? "Restored as available" : status === "active" ? "Reactivated" : status;
  } else {
    if (!["active", "suspended"].includes(current.status)) return fail(res, 409, conflict);
    changes.district = clean(district);
    changes.state = clean(state);
    if (!Object.values(changes).every(v => v.length >= 2 && v.length <= 80)) {
      return fail(res, 400, "Enter the district and state or union territory.");
    }
    action = "Location updated";
    if (owner !== undefined && owner !== String(current.owner)) {
      if (typeof owner !== "string" || !/^[a-f\d]{24}$/i.test(owner)) return fail(res, 400, "Invalid holder.");
      const user = await User.findOne({ _id: owner, ...eligible }).select("userId").lean();
      if (!user) return fail(res, 404, "This user is no longer eligible.");
      Object.assign(changes, { owner: user._id, userId: user.userId, assignedAt: at });
      action = "Transferred from " + current.userId;
    } else if (changes.district === current.district && changes.state === current.state) {
      return fail(res, 400, "Change the location or choose a different holder.");
    }
  }
  const { status: nextStatus, owner: holder, userId, district: area, state: region } = { ...current, ...changes };
  const event = { action, status: nextStatus, owner: holder, userId, district: area, state: region, by: req.user.userId, at };
  const data = await Franchise.findOneAndUpdate(
    { _id: pin, __v: version },
    { $set: changes, $inc: { __v: 1 }, $push: { history: event } },
    { new: true, runValidators: true, projection: { history: 0 } }
  );
  if (!data) return fail(res, 409, conflict);
  res.json({ success: true, data });
}

manage.patch("/:pin", handle(update));
manage.delete("/:pin", handle(update));

export default router;
