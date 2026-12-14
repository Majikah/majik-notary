/**
 * Solana adapter constants.
 *
 * Chain-specific identifiers live beside the adapter that consumes them.
 */

/** Chain identifier stored in Majik chain-anchor receipts. */
export const NOTARY_CHAIN = "solana" as const;

/** Solana clusters currently supported by this adapter. */
export type NotaryNetwork = "mainnet-beta" | "devnet";

/** Canonical SPL Memo Program address. */
export const MEMO_PROGRAM_ADDRESS =
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr" as const;
