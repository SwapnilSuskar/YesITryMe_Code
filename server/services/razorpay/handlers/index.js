// Registry of Razorpay purpose handlers. See ../contract.js for the interface.
import packageHandler from "./package.js";
import superPackageHandler from "./superPackage.js";
import walletTopUpHandler from "./walletTopUp.js";
import productOrderHandler from "./productOrder.js";

const handlers = Object.freeze({
  package: packageHandler,
  super_package: superPackageHandler,
  wallet_topup: walletTopUpHandler,
  product_order: productOrderHandler,
});

/**
 * @param {string} purpose
 * @returns {import("../contract.js").PurposeHandler | null}
 */
export const getPurposeHandler = (purpose) =>
  Object.prototype.hasOwnProperty.call(handlers, purpose) ? handlers[purpose] : null;

export default handlers;
