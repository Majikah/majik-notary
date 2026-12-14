/**
 * MajikNotary — Solana chain anchoring for sealed Majik Signature V2 files.
 *
 * Majik Signature owns the seal and the canonical memo contract. Majik Notary
 * submits that memo to Solana and embeds the confirmed V2 anchor receipt.
 */

import { MajikSignature } from "@majikah/majik-signature";
import type {
  ChainAnchorV2,
  HashEntry,
  MajikChainAnchor,
  MajikChainAnchorMemo,
  MajikHash,
} from "@majikah/majik-signature";
import type { KeyPairSigner, Rpc, SolanaRpcApi } from "@solana/kit";

import { buildMemo, extractSealHash } from "./core/memo.js";
import { NOTARY_CHAIN, type NotaryNetwork } from "./core/constants.js";
import {
  buildRegisterTransaction,
  submitTransaction,
  pollConfirmation,
  fetchOnChainMemo,
  toKitSignature,
} from "./core/solana.js";

/** V2-native anchor or a historical V1 anchor that remains verifiable. */
export type NotaryAnchor = ChainAnchorV2 | MajikChainAnchor;

/**
 * Resolve the memo that must exist on-chain.
 *
 * New V2 anchors must contain the canonical Signature-owned memo. Historical
 * V1 anchors retain their exact memo bytes, including hex casing, after their
 * digest is independently checked against the memo payload.
 */
function expectedMemoForAnchor(
  anchor: NotaryAnchor,
): { memo: string } | { reason: string } {
  if ("payload" in anchor) {
    if (anchor.payload.digest.algorithm !== "SHA3-512") {
      return {
        reason: "Legacy Notary anchors must reference SHA3-512 digests",
      };
    }

    const memoDigest = extractSealHash(anchor.memo);
    if (
      memoDigest === null ||
      memoDigest !== anchor.payload.digest.value.toLowerCase()
    ) {
      return {
        reason: "Embedded V1 memo does not match its recorded seal digest",
      };
    }

    return { memo: anchor.memo };
  }

  try {
    const memo = buildMemo(anchor.digest);
    if (anchor.memo !== memo) {
      return {
        reason:
          "Embedded V2 memo does not match its algorithm-tagged seal digest",
      };
    }
    return { memo };
  } catch (error) {
    return {
      reason:
        error instanceof Error
          ? error.message
          : "Unsupported seal digest for the current Notary memo protocol",
    };
  }
}

/** Public API for Solana-based chain anchoring of Majik Signature V2 files. */
export class MajikNotary {
  /**
   * Build the canonical legacy-compatible Notary memo.
   *
   * The current on-chain memo protocol is V1 and therefore accepts only
   * SHA3-512 digests. Pass the algorithm-tagged V2 seal digest when possible.
   */
  static buildMemo(
    sealHash: string | HashEntry | MajikHash,
  ): MajikChainAnchorMemo {
    return buildMemo(sealHash);
  }

  /**
   * Verify a V2 anchor or a historical V1 anchor against Solana.
   *
   * The embedded status is descriptive and is not trusted. The transaction,
   * Memo Program instruction, memo bytes, and current chain status are fetched
   * from the supplied RPC endpoint.
   */
  static async verifyOnChain(
    anchor: NotaryAnchor,
    rpc: Rpc<SolanaRpcApi>,
  ): Promise<{ valid: boolean; reason?: string }> {
    const chain = "payload" in anchor ? anchor.payload.chain : anchor.chain;
    if (chain !== NOTARY_CHAIN) {
      return { valid: false, reason: `Unsupported anchor chain '${chain}'` };
    }

    const expected = expectedMemoForAnchor(anchor);
    if ("reason" in expected) {
      return { valid: false, reason: expected.reason };
    }

    const onChainMemo = await fetchOnChainMemo(
      toKitSignature(anchor.txSignature),
      rpc,
    );
    if (onChainMemo === null) {
      return {
        valid: false,
        reason:
          "Transaction not found or no valid SPL Memo instruction exists on-chain",
      };
    }
    if (onChainMemo !== expected.memo) {
      return {
        valid: false,
        reason: "On-chain memo does not match the claimed seal digest",
      };
    }

    const confirmation = await pollConfirmation(
      toKitSignature(anchor.txSignature),
      rpc,
    );
    if (confirmation.status === "pending" || confirmation.status === "failed") {
      return {
        valid: false,
        reason: `Transaction status is currently '${confirmation.status}'`,
      };
    }

    return { valid: true };
  }

  /**
   * Notarize an already-signed and sealed V2 file.
   *
   * The network is explicit so the caller cannot accidentally label a
   * Mainnet transaction as Devnet (or vice versa). The caller must ensure that
   * the supplied RPC endpoint belongs to the selected network.
   *
   * Only the canonical SHA3-512 seal digest is placed on-chain; file bytes are
   * never uploaded by this library.
   */
  static async notarize(
    file: Blob,
    feePayerSigner: KeyPairSigner,
    rpc: Rpc<SolanaRpcApi>,
    options: {
      network: NotaryNetwork;
      pollIntervalMs?: number;
      timeoutMs?: number;
    },
  ): Promise<{ blob: Blob; anchor: ChainAnchorV2 }> {
    if (
      !options ||
      (options.network !== "devnet" && options.network !== "mainnet-beta")
    ) {
      throw new TypeError(
        "A supported Solana network must be supplied explicitly",
      );
    }

    const sealVerification = await MajikSignature.verifySeal(file);
    if (!sealVerification.valid) {
      throw new Error(
        sealVerification.reason ??
          "Cannot notarize a file with an invalid or missing seal",
      );
    }

    const { permitted, reason } = await MajikSignature.canAnchor(file);
    if (!permitted) {
      throw new Error(reason ?? "File is not eligible for chain anchoring");
    }

    const sealInfo = await MajikSignature.getSealInfo(file);
    if (!sealInfo) {
      throw new Error(
        "Invariant violated: verified seal metadata could not be read",
      );
    }

    // Signature validates the algorithm and creates the unchanged memo format.
    const memo = buildMemo(sealInfo.hash);
    const built = await buildRegisterTransaction(memo, feePayerSigner, rpc);
    const txSignature = await submitTransaction(built, rpc);

    const pollIntervalMs = options.pollIntervalMs ?? 1000;
    const timeoutMs = options.timeoutMs ?? 30_000;
    const startedAt = Date.now();

    let confirmation = await pollConfirmation(txSignature, rpc);
    while (confirmation.status === "pending") {
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error(
          `Anchor transaction ${txSignature} did not confirm within ${timeoutMs}ms`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      confirmation = await pollConfirmation(txSignature, rpc);
    }

    if (confirmation.status === "failed") {
      throw new Error(`Anchor transaction ${txSignature} failed`);
    }

    const anchor: ChainAnchorV2 = {
      version: 2,
      id: crypto.randomUUID(),
      chain: NOTARY_CHAIN,
      network: options.network,
      digest: sealInfo.hash,
      memo,
      txSignature,
      slot: confirmation.slot ?? null,
      blockTime: confirmation.blockTime ?? null,
      confirmedAt: new Date().toISOString(),
      status: confirmation.status,
    };

    const registered = await MajikSignature.registerChainAnchor(file, anchor);
    return { blob: registered.blob, anchor };
  }
}

// Prevent runtime modification of the public API.
Object.freeze(MajikNotary);
Object.freeze(MajikNotary.prototype);
