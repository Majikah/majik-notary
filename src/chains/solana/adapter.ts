import type {
  ChainAnchorRequest,
  ChainAnchorSubmission,
  ChainAdapter,
  ChainVerificationRequest,
} from "../types.js";
import type { KeyPairSigner, Rpc, SolanaRpcApi } from "@solana/kit";

import { NOTARY_CHAIN, type NotaryNetwork } from "./constants.js";
import {
  buildRegisterTransaction,
  fetchOnChainMemo,
  pollConfirmation,
  submitTransaction,
  toKitSignature,
} from "./index.js";

/**
 * Context required by the built-in Solana chain adapter.
 *
 * @remarks
 * A fee payer is required for new notarizations but not for read-only anchor
 * verification. The supplied RPC client must target the network selected in
 * the notarization options or recorded in the anchor receipt.
 */
export interface SolanaChainContext {
  /** Solana RPC client used for submission and/or transaction lookup. */
  readonly rpc: Rpc<SolanaRpcApi>;
  /** Required to submit a new transaction; not required for verification. */
  readonly feePayerSigner?: KeyPairSigner;
}

/**
 * Context forms accepted by the Solana adapter.
 *
 * The raw RPC form remains supported for compatibility with earlier
 * `verifyOnChain(anchor, rpc)` integrations.
 */
export type SolanaChainContextInput =
  | SolanaChainContext
  | Rpc<SolanaRpcApi>;

/** Normalize the object and legacy raw-RPC context forms. */
function resolveContext(
  context: SolanaChainContextInput,
): SolanaChainContext {
  if (
    context !== null &&
    typeof context === "object" &&
    "rpc" in context
  ) {
    return context as SolanaChainContext;
  }
  return { rpc: context as Rpc<SolanaRpcApi> };
}

/**
 * Built-in Solana chain adapter.
 *
 * The adapter owns SPL Memo transaction construction, signing, submission,
 * transaction retrieval, and confirmation checks. Memo protocol parsing and
 * seal verification are performed by the shared Notary core.
 */
export const solanaChainAdapter: ChainAdapter<SolanaChainContextInput> =
  Object.freeze({
    chain: NOTARY_CHAIN,
    networks: Object.freeze(["devnet", "mainnet-beta"] as const),

    /**
     * Build, sign, submit, and confirm a Solana SPL Memo transaction.
     *
     * @param request - Memo and transaction context supplied by the Notary core.
     * @returns Confirmed transaction identity and inclusion metadata.
     * @throws {TypeError} When no fee-payer signer is supplied.
     * @throws {Error} When submission fails, confirmation times out, or execution fails.
     */
    async submitAnchor(
      request: ChainAnchorRequest<SolanaChainContextInput>,
    ): Promise<ChainAnchorSubmission> {
      const context = resolveContext(request.context);
      if (!context.feePayerSigner) {
        throw new TypeError(
          "Solana notarization requires a feePayerSigner in adapter context",
        );
      }

      const built = await buildRegisterTransaction(
        request.memo,
        context.feePayerSigner,
        context.rpc,
      );
      const txSignature = await submitTransaction(built, context.rpc);
      const startedAt = Date.now();

      let confirmation = await pollConfirmation(txSignature, context.rpc);
      while (confirmation.status === "pending") {
        if (Date.now() - startedAt > request.timeoutMs) {
          throw new Error(
            "Anchor transaction " +
              txSignature +
              " did not confirm within " +
              request.timeoutMs +
              "ms",
          );
        }

        await new Promise((resolve) =>
          setTimeout(resolve, request.pollIntervalMs),
        );
        confirmation = await pollConfirmation(txSignature, context.rpc);
      }

      if (confirmation.status === "failed") {
        throw new Error("Anchor transaction " + txSignature + " failed");
      }

      return {
        txSignature,
        inclusionHeight: confirmation.slot ?? null,
        blockTime: confirmation.blockTime ?? null,
        status: confirmation.status,
        confirmedAt: new Date().toISOString(),
      };
    },

    /**
     * Retrieve and verify the exact memo and live confirmation state of a Solana transaction.
     *
     * @param request - Canonical anchor, exact memo expected by the core, and RPC context.
     * @returns Whether the transaction exists, contains the exact memo, and is confirmed.
     */
    async verifyAnchor({
      anchor,
      expectedMemo,
      context,
    }: ChainVerificationRequest<SolanaChainContextInput>) {
      const { rpc } = resolveContext(context);
      const txSignature = toKitSignature(anchor.txSignature);
      const onChainMemo = await fetchOnChainMemo(txSignature, rpc);

      if (onChainMemo === null) {
        return {
          valid: false,
          reason:
            "Transaction not found or no valid SPL Memo instruction exists on-chain",
        };
      }

      if (onChainMemo !== expectedMemo) {
        return {
          valid: false,
          reason: "On-chain memo does not match the claimed seal digest",
        };
      }

      const confirmation = await pollConfirmation(txSignature, rpc);
      if (
        confirmation.status === "pending" ||
        confirmation.status === "failed"
      ) {
        return {
          valid: false,
          reason:
            "Transaction status is currently '" +
            confirmation.status +
            "'",
        };
      }

      return { valid: true };
    },
  });

/**
 * Check whether a string names a cluster supported by the built-in adapter.
 *
 * @param value - Untrusted network identifier.
 * @returns A type predicate for `NotaryNetwork`.
 */
export function isSolanaNetwork(value: string): value is NotaryNetwork {
  return value === "devnet" || value === "mainnet-beta";
}
