/**
 * Stable package entry point.
 *
 * Keep the existing root exports while exposing protocol-versioned helpers
 * and chain adapters through explicit, documented subpath entry points.
 */

export * from "./protocol/index.js";
export * from "./chains/solana/constants.js";
export * from "./chains/solana/index.js";
export * from "./majik-notary.js";
