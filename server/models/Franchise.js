import mongoose from "mongoose";

// MongoDB's unique _id is the PIN itself. A released PIN can be granted again
// without discarding earlier decisions or depending on a separate index build.
const schema = new mongoose.Schema({
  _id: { type: String, match: /^[1-9]\d{5}$/, required: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  userId: { type: String, required: true },
  district: { type: String, required: true, maxlength: 80 },
  state: { type: String, required: true, maxlength: 80 },
  status: { type: String, enum: ["active", "suspended", "released", "deleted"], required: true },
  assignedAt: { type: Date, required: true },
  history: [{
    _id: false,
    action: String, status: String, by: String, at: Date, userId: String,
    owner: mongoose.Schema.Types.ObjectId, district: String, state: String,
  }],
}, { timestamps: true });
schema.index({ owner: 1, status: 1 });
schema.index({ userId: 1 });
schema.index({ updatedAt: -1, _id: 1 });

export default mongoose.model("Franchise", schema);
