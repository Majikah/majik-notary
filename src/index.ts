/**
 * Stable package entry point.
 *
 * Chain protocols and their adapters are independent. Solana is registered as
 * the built-in adapter; applications can register additional adapters.
 */

export * from "./protocol/index.js";
export * from "./chains/index.js";
export * from "./chains/solana/constants.js";
export * from "./chains/solana/index.js";
export * from "./chains/solana/adapter.js";
export * from "./majik-notary.js";
