import mongoose from "mongoose";

// One document per scheduled job (e.g. "recharge-reconcile"). A run holds
// the lock while lockedUntil is in the future; owner says which run.
const jobLockSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
    },
    lockedUntil: {
      type: Date,
    },
    owner: {
      type: String,
    },
  },
  {
    versionKey: false,
  }
);

const JobLock = mongoose.model("JobLock", jobLockSchema);

export default JobLock;
