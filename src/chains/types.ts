import type { ChainAnchorV2, HashEntry } from "@majikah/majik-signature";

/** Shared confirmation lifecycle used by chain adapters and V2 receipts. */
export type ChainConfirmationStatus =
  | "pending"
  | "confirmed"
  | "finalized"
  | "failed";

/**
 * Result returned after a chain adapter submits a memo transaction and polls
 * for inclusion. inclusionHeight is chain-neutral: a Solana slot, EVM block
 * number, or the equivalent finality height for another ledger.
 */
export interface ChainAnchorSubmission {
  /** Chain-native transaction identifier, stored as txSignature in receipts. */
  readonly txSignature: string;
  /** Block/slot/height in which the transaction was included, if available. */
  readonly inclusionHeight: number | null;
  /** Unix timestamp in seconds supplied by the chain, if available. */
  readonly blockTime: number | null;
  /** Confirmation/finality state returned by the chain. */
  readonly status: ChainConfirmationStatus;
  /** ISO timestamp when the adapter observed successful confirmation. */
  readonly confirmedAt?: string | null;
}

/** Result of verifying a receipt against the chain's canonical transaction. */
export interface ChainVerificationResult {
  readonly valid: boolean;
  readonly reason?: string;
}

/** Data shared with every adapter when a new seal is anchored. */
export interface ChainAnchorRequest<TContext = unknown> {
  readonly chain: string;
  readonly network: string;
  readonly digest: HashEntry;
  readonly memo: string;
  /** Adapter-specific client/signer configuration. */
  readonly context: TContext;
  readonly pollIntervalMs: number;
  readonly timeoutMs: number;
}

/** Data shared with every adapter when a receipt is verified. */
export interface ChainVerificationRequest<TContext = unknown> {
  readonly anchor: ChainAnchorV2;
  /** Exact memo string validated against the receipt digest by the core. */
  readonly expectedMemo: string;
  /** Adapter-specific RPC/client configuration. */
  readonly context: TContext;
}

/**
 * Chain integration contract.
 *
 * Adapters own network submission and chain-specific verification only.
 * Seal verification, memo protocol validation, receipt normalization, and
 * envelope registration remain in the chain-neutral Notary core.
 *
 * Implementations must verify the exact expectedMemo bytes/field on-chain;
 * they must not silently normalize or reconstruct committed transaction data.
 */
export interface ChainAdapter<TContext = unknown> {
  /** Stable lowercase chain identifier stored in ChainAnchorV2.chain. */
  readonly chain: string;
  /** Networks supported by this adapter, e.g. devnet or eip155:1. */
  readonly networks: readonly string[];
  /** Submit and confirm a memo commitment on the selected network. */
  submitAnchor(
    request: ChainAnchorRequest<TContext>,
  ): Promise<ChainAnchorSubmission>;
  /** Verify the transaction and exact memo commitment against the chain. */
  verifyAnchor(
    request: ChainVerificationRequest<TContext>,
  ): Promise<ChainVerificationResult>;
}

/** Chain/network tuple used for support discovery and adapter selection. */
export interface ChainNetworkSupport {
  readonly chain: string;
  readonly networks: readonly string[];
}
