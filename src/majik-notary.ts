/**
 * MajikNotary — public facade for chain anchoring of sealed Majik Signature files.
 *
 * The facade is intentionally stable. Protocol-versioned code lives under
 * ./protocol and chain-specific RPC code lives under ./chains.
 */

import {
  HASH_ALGORITHM_ID,
  MajikSignature,
} from "@majikah/majik-signature";
import type {
  ChainAnchorV2,
  HashEntry,
  MajikChainAnchor,
  MajikChainAnchorMemo,
  MajikHash,
} from "@majikah/majik-signature";
import type { KeyPairSigner, Rpc, SolanaRpcApi } from "@solana/kit";

import { NOTARY_CHAIN, type NotaryNetwork } from "./chains/solana/constants.js";
import {
  buildRegisterTransaction,
  fetchOnChainMemo,
  pollConfirmation,
  submitTransaction,
  toKitSignature,
} from "./chains/solana/index.js";
import { buildMemoV1, parseMemoV1 } from "./protocol/v1/memo.js";
import {
  getNotaryAnchorVersion,
  normalizeAnchor as normalizeAnchorProtocol,
  normalizeAnchors as normalizeAnchorsProtocol,
} from "./protocol/index.js";

/** Latest V2 anchor or historical V1 anchor accepted by verification APIs. */
export type NotaryAnchor = ChainAnchorV2 | MajikChainAnchor;

/**
 * Resolve the exact memo bytes that must exist on-chain.
 *
 * The receipt digest is already normalized. A valid historical V1 memo is
 * preserved byte-for-byte (including uppercase hex) because it is part of the
 * transaction's immutable message. New V2 records use the SDK's canonical
 * lowercase V1 memo until a separately versioned memo protocol is introduced.
 */
function expectedMemoForAnchor(
  anchor: ChainAnchorV2,
): { memo: string } | { reason: string } {
  const parsedMemo = parseMemoV1(anchor.memo);

  if (parsedMemo) {
    if (
      anchor.digest.alg !== HASH_ALGORITHM_ID.SHA3_512 ||
      parsedMemo.digest !== anchor.digest.hash
    ) {
      return {
        reason: "Embedded V1 memo does not match its algorithm-tagged seal digest",
      };
    }

    return { memo: anchor.memo };
  }

  try {
    const canonicalMemo = buildMemoV1(anchor.digest);
    if (anchor.memo !== canonicalMemo) {
      return {
        reason:
          "Embedded V2 memo does not match its algorithm-tagged seal digest",
      };
    }
    return { memo: canonicalMemo };
  } catch (error) {
    return {
      reason:
        error instanceof Error
          ? error.message
          : "Unsupported seal digest for the deployed Notary memo protocol",
    };
  }
}

/** Public API for Solana-based chain anchoring of Majik Signature files. */
export class MajikNotary {
  /**
   * Build the current deployed V1 on-chain memo.
   *
   * The memo wire protocol is independently versioned from the anchor receipt
   * schema. V1 currently supports SHA3-512 only.
   */
  static buildMemo(
    sealHash: string | HashEntry | MajikHash,
  ): MajikChainAnchorMemo {
    return buildMemoV1(sealHash);
  }

  /**
   * Return the version of a supported Notary receipt.
   * This performs structural version detection only.
   */
  static getAnchorVersion(anchor: unknown): 1 | 2 {
    return getNotaryAnchorVersion(anchor);
  }

  /**
   * Upgrade a supported historical receipt to the current V2 representation.
   *
   * Transaction identity and memo bytes are preserved. The digest is
   * canonicalized through MajikHash and the legacy nested payload is flattened.
   */
  static normalizeAnchor(anchor: unknown): ChainAnchorV2 {
    return normalizeAnchorProtocol(anchor);
  }

  /** Normalize mixed historical/current receipts to the latest V2 schema. */
  static normalizeAnchors(anchors: readonly unknown[]): ChainAnchorV2[] {
    return normalizeAnchorsProtocol(anchors);
  }

  /**
   * Verify a V2 anchor or a historical V1 anchor against Solana.
   *
   * Legacy inputs are normalized first. Verification then checks the original
   * transaction memo bytes and live transaction status from the supplied RPC.
   * The embedded status is descriptive and is not trusted.
   */
  static async verifyOnChain(
    anchor: NotaryAnchor,
    rpc: Rpc<SolanaRpcApi>,
  ): Promise<{ valid: boolean; reason?: string }> {
    let canonicalAnchor: ChainAnchorV2;

    try {
      canonicalAnchor = normalizeAnchorProtocol(anchor);
    } catch (error) {
      return {
        valid: false,
        reason:
          error instanceof Error
            ? error.message
            : "Notary anchor could not be normalized",
      };
    }

    if (canonicalAnchor.chain !== NOTARY_CHAIN) {
      return {
        valid: false,
        reason: "Unsupported anchor chain '" + canonicalAnchor.chain + "'",
      };
    }

    const expected = expectedMemoForAnchor(canonicalAnchor);
    if ("reason" in expected) {
      return { valid: false, reason: expected.reason };
    }

    const txSignature = toKitSignature(canonicalAnchor.txSignature);
    const onChainMemo = await fetchOnChainMemo(txSignature, rpc);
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

    const confirmation = await pollConfirmation(txSignature, rpc);
    if (
      confirmation.status === "pending" ||
      confirmation.status === "failed"
    ) {
      return {
        valid: false,
        reason: "Transaction status is currently '" + confirmation.status + "'",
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
   * Only the seal digest and protocol memo are sent on-chain; file bytes are
   * never uploaded by this library. New receipts always use V2.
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

    const memo = buildMemoV1(sealInfo.hash);
    const built = await buildRegisterTransaction(memo, feePayerSigner, rpc);
    const txSignature = await submitTransaction(built, rpc);

    const pollIntervalMs = options.pollIntervalMs ?? 1000;
    const timeoutMs = options.timeoutMs ?? 30_000;
    const startedAt = Date.now();

    let confirmation = await pollConfirmation(txSignature, rpc);
    while (confirmation.status === "pending") {
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error(
          "Anchor transaction " +
            txSignature +
            " did not confirm within " +
            timeoutMs +
            "ms",
        );
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      confirmation = await pollConfirmation(txSignature, rpc);
    }

    if (confirmation.status === "failed") {
      throw new Error("Anchor transaction " + txSignature + " failed");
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

    // Normalize even newly created records so one canonical path owns output.
    const canonicalAnchor = normalizeAnchorProtocol(anchor);
    const registered = await MajikSignature.registerChainAnchor(
      file,
      canonicalAnchor,
    );
    return { blob: registered.blob, anchor: canonicalAnchor };
  }
}

// Prevent runtime modification of the public API.
Object.freeze(MajikNotary);
Object.freeze(MajikNotary.prototype);
