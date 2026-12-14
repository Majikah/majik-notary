import type { ChainAnchorV2, HashEntry } from "@majikah/majik-signature";

/**
 * Lifecycle state reported for an on-chain anchor transaction.
 *
 * Adapters may observe all four states while polling. The Notary core only
 * embeds a receipt after the adapter returns `confirmed` or `finalized`.
 */
export type ChainConfirmationStatus =
  | "pending"
  | "confirmed"
  | "finalized"
  | "failed";

/**
 * Canonical result of submitting a memo commitment through a chain adapter.
 *
 * `inclusionHeight` is chain-neutral: it may represent a Solana slot, an EVM
 * block number, or the corresponding inclusion height on another ledger.
 *
 * @remarks
 * The current Majik Signature V2 receipt schema stores `inclusionHeight` in
 * its legacy `slot` field for compatibility. A future receipt revision may
 * expose a chain-neutral field directly.
 */
export interface ChainAnchorSubmission {
  /** Chain-native transaction identifier, stored as `txSignature` in the receipt. */
  readonly txSignature: string;
  /** Non-negative block, slot, or ledger height; `null` when unavailable. */
  readonly inclusionHeight: number | null;
  /** Chain-provided Unix timestamp in seconds; `null` when unavailable. */
  readonly blockTime: number | null;
  /** Transaction confirmation or finality state observed by the adapter. */
  readonly status: ChainConfirmationStatus;
  /** ISO 8601 timestamp at which the adapter observed successful confirmation. */
  readonly confirmedAt?: string | null;
}

/**
 * Outcome of independently verifying an embedded anchor receipt against its
 * canonical transaction on the selected chain.
 */
export interface ChainVerificationResult {
  /** Whether the transaction and its committed memo satisfy the adapter's checks. */
  readonly valid: boolean;
  /** Human-readable failure reason when `valid` is `false`. */
  readonly reason?: string;
}

/**
 * Common request passed to an adapter when Notary submits a new commitment.
 *
 * @typeParam TContext - Application-defined chain client and signer context.
 */
export interface ChainAnchorRequest<TContext = unknown> {
  /** Registered chain identifier selected by the caller. */
  readonly chain: string;
  /** Network identifier declared by the selected adapter. */
  readonly network: string;
  /** Algorithm-tagged seal digest supplied by Majik Signature. */
  readonly digest: HashEntry;
  /** Canonical Notary memo V2 string to commit on-chain. */
  readonly memo: string;
  /** Adapter-specific client, signer, and configuration values. */
  readonly context: TContext;
  /** Polling interval in milliseconds requested by the caller. */
  readonly pollIntervalMs: number;
  /** Maximum confirmation wait in milliseconds requested by the caller. */
  readonly timeoutMs: number;
}

/**
 * Common request passed to an adapter when an anchor receipt is verified.
 *
 * @typeParam TContext - Application-defined read-only chain client context.
 */
export interface ChainVerificationRequest<TContext = unknown> {
  /** Canonical V2 receipt produced by the Notary protocol normalizer. */
  readonly anchor: ChainAnchorV2;
  /**
   * Exact memo string validated by the Notary core against the receipt digest.
   * The adapter must compare the chain-native committed value to this string
   * without trimming, re-encoding, or otherwise normalizing it.
   */
  readonly expectedMemo: string;
  /** Adapter-specific RPC/client configuration used to retrieve the transaction. */
  readonly context: TContext;
}

/**
 * Contract implemented by every chain integration.
 *
 * The adapter owns chain-specific submission, transaction lookup, commitment
 * retrieval, and finality verification. The chain-neutral Notary core retains
 * responsibility for seal verification, memo/digest binding, receipt
 * normalization, and Majik Signature envelope registration.
 *
 * @typeParam TContext - Application-defined client/signer context required by
 * this adapter. Use a concrete type to retain compile-time safety.
 *
 * @remarks
 * Implementations must verify the exact `expectedMemo` value from the
 * canonical transaction. They must not silently reconstruct, trim, or
 * normalize committed transaction data. Submission must not resolve until
 * the transaction is confirmed or finalized.
 */
export interface ChainAdapter<TContext = unknown> {
  /** Stable lowercase chain identifier stored in `ChainAnchorV2.chain`. */
  readonly chain: string;
  /** Unique network identifiers supported by this adapter. */
  readonly networks: readonly string[];
  /**
   * Submit a memo commitment and wait for an acceptable confirmation state.
   *
   * @param request - Chain, network, digest, memo, context, and polling policy.
   * @returns Transaction identity and inclusion/finality metadata.
   * @throws When submission fails, confirmation times out, or the transaction fails.
   */
  submitAnchor(
    request: ChainAnchorRequest<TContext>,
  ): Promise<ChainAnchorSubmission>;
  /**
   * Verify the receipt against the chain's canonical transaction.
   *
   * @param request - Canonical receipt, exact expected memo, and client context.
   * @returns A verification result; invalid evidence should return `valid: false`.
   * @throws When the adapter cannot complete a trustworthy lookup or validation.
   */
  verifyAnchor(
    request: ChainVerificationRequest<TContext>,
  ): Promise<ChainVerificationResult>;
}

/**
 * Read-only summary of an adapter's registered chain and supported networks.
 */
export interface ChainNetworkSupport {
  /** Registered chain identifier. */
  readonly chain: string;
  /** Frozen list of network identifiers supported by the adapter. */
  readonly networks: readonly string[];
}
