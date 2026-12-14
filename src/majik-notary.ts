/**
 * MajikNotary — chain-neutral facade for anchoring sealed Majik Signature files.
 *
 * Chain-specific submission and verification live in registered adapters.
 * Memo and receipt protocol handling remains independent from chain adapters.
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

import {
  chainAdapterRegistry,
  type ChainAdapter,
} from "./chains/index.js";
import type { NotaryNetwork } from "./chains/solana/constants.js";
import { buildMemoV1 } from "./protocol/v1/memo.js";
import { buildMemoV2 } from "./protocol/v2/memo.js";
import { resolveAnchorMemo } from "./protocol/verify-memo.js";
import {
  getNotaryAnchorVersion,
  normalizeAnchor as normalizeAnchorProtocol,
  normalizeAnchors as normalizeAnchorsProtocol,
} from "./protocol/index.js";

/** Latest V2 anchor or historical V1 anchor accepted by verification APIs. */
export type NotaryAnchor = ChainAnchorV2 | MajikChainAnchor;

/**
 * Options for chain-neutral notarization through a registered adapter.
 *
 * @typeParam TContext - Context type required by the selected adapter.
 */
export interface ChainNotarizeOptions<TContext = unknown> {
  /** Registered chain identifier, e.g. solana or an application adapter ID. */
  readonly chain: string;
  /** Adapter-supported network identifier. */
  readonly network: string;
  /** Chain-specific RPC/client and signer context passed unchanged to the adapter. */
  readonly context: TContext;
  /** Confirmation polling interval in milliseconds; defaults to 1,000. */
  readonly pollIntervalMs?: number;
  /** Maximum confirmation wait in milliseconds; defaults to 30,000. */
  readonly timeoutMs?: number;
}

/**
 * Options retained for the deprecated four-argument Solana notarization overload.
 */
export interface LegacySolanaNotarizeOptions {
  /** Solana cluster selected for the transaction. */
  readonly network: NotaryNetwork;
  /** Confirmation polling interval in milliseconds; defaults to 1,000. */
  readonly pollIntervalMs?: number;
  /** Maximum confirmation wait in milliseconds; defaults to 30,000. */
  readonly timeoutMs?: number;
}

/**
 * Public facade for notarizing and verifying sealed Majik Signature files.
 *
 * The facade verifies seals and memo/digest relationships, delegates
 * chain-specific operations to registered adapters, and embeds normalized
 * receipts through Majik Signature.
 *
 * @remarks
 * Importing this class from the package root also loads the built-in Solana
 * adapter into the default registry.
 */
export class MajikNotary {
  /**
   * Build the latest algorithm-tagged Notary memo (currently V2).
   *
   * @param sealHash - HashEntry, MajikHash, or legacy bare SHA3-512 hex digest.
   * @returns Canonical Notary Memo V2 string.
   * @throws {TypeError} If the digest or algorithm is invalid.
   */
  static buildMemo(
    sealHash: string | HashEntry | MajikHash,
  ): MajikChainAnchorMemo {
    return buildMemoV2(sealHash);
  }

  /**
   * Build an explicit V2 memo, independent of the current default alias.
   *
   * @param sealHash - Algorithm-tagged digest or legacy SHA3-512 hex string.
   * @returns Canonical Notary Memo V2 string.
   * @throws {TypeError} If the digest or algorithm is invalid.
   */
  static buildMemoV2(
    sealHash: string | HashEntry | MajikHash,
  ): MajikChainAnchorMemo {
    return buildMemoV2(sealHash);
  }

  /**
   * Build the immutable historical V1 SHA3-512 memo for compatibility.
   *
   * @param sealHash - Digest input accepted by the historical V1 builder.
   * @returns Original V1 memo format.
   * @throws {TypeError} If the digest cannot be represented by V1.
   */
  static buildMemoV1(
    sealHash: string | HashEntry | MajikHash,
  ): MajikChainAnchorMemo {
    return buildMemoV1(sealHash);
  }

  /**
   * Register an adapter for a new or application-provided chain.
   *
   * @typeParam TContext - The adapter's application-defined context type.
   * @param adapter - Adapter to add to the default registry.
   * @returns The same adapter instance.
   * @throws {TypeError} If its metadata is invalid.
   * @throws {Error} If its chain identifier is already registered.
   */
  static registerChainAdapter<TContext>(
    adapter: ChainAdapter<TContext>,
  ): ChainAdapter<TContext> {
    chainAdapterRegistry.register(adapter);
    return adapter;
  }

  /**
   * Return the chain/network combinations known to the default registry.
   *
   * @returns Frozen support metadata for every registered adapter.
   */
  static listChainAdapters() {
    return chainAdapterRegistry.list();
  }

  /**
   * Return the version of a supported Notary receipt.
   * This performs structural version detection only.
   *
   * @param anchor - Untrusted receipt-like input.
   * @returns The detected supported version, either 1 or 2.
   * @throws {TypeError} If the input is malformed or its version is unsupported.
   */
  static getAnchorVersion(anchor: unknown): 1 | 2 {
    return getNotaryAnchorVersion(anchor);
  }

  /**
   * Upgrade a supported historical receipt to the current V2 representation.
   *
   * Transaction identity and memo bytes are preserved. The digest is
   * canonicalized through MajikHash and the legacy nested payload is flattened.
   *
   * @param anchor - Historical V1 or current V2 receipt input.
   * @returns A canonical V2 receipt.
   * @throws {TypeError} If the receipt or its memo/digest relationship is invalid.
   */
  static normalizeAnchor(anchor: unknown): ChainAnchorV2 {
    return normalizeAnchorProtocol(anchor);
  }

  /**
   * Normalize mixed historical/current receipts to the latest V2 schema.
   *
   * @param anchors - Array of untrusted V1/V2 receipt-like values.
   * @returns A new array of canonical V2 receipts.
   * @throws {TypeError} If the input is not an array or any receipt is invalid.
   */
  static normalizeAnchors(anchors: readonly unknown[]): ChainAnchorV2[] {
    return normalizeAnchorsProtocol(anchors);
  }

  /**
   * Verify a receipt using the adapter registered for anchor.chain.
   *
   * The context is adapter-specific. For Solana, pass either the historical
   * raw Rpc<SolanaRpcApi> object or { rpc }. Other adapters define their own
   * context types and verification behavior.
   *
   * @param anchor - Historical V1 or current V2 receipt to verify.
   * @param context - Context required by the adapter registered for the receipt chain.
   * @returns A result indicating whether the chain evidence is valid.
   *
   * @remarks
   * Receipt normalization and memo/digest binding failures are returned as
   * `valid: false`. Adapter lookup errors are also returned as invalid
   * results. An adapter may still throw when its provider cannot complete a
   * trustworthy verification request.
   */
  static async verifyOnChain(
    anchor: NotaryAnchor,
    context: unknown,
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

    const expected = resolveAnchorMemo(canonicalAnchor);
    if ("reason" in expected) {
      return { valid: false, reason: expected.reason };
    }

    let adapter: ChainAdapter<unknown>;
    try {
      adapter = chainAdapterRegistry.resolve(
        canonicalAnchor.chain,
        canonicalAnchor.network,
      );
    } catch (error) {
      return {
        valid: false,
        reason:
          error instanceof Error
            ? error.message
            : "No compatible chain adapter is registered",
      };
    }

    return adapter.verifyAnchor({
      anchor: canonicalAnchor,
      expectedMemo: expected.memo,
      context,
    });
  }

  /**
   * Notarize a file through the registered chain adapter.
   *
   * Register an adapter first, then supply its chain, network, and adapter-
   * specific context. The core verifies the seal and digest, constructs the
   * V2 memo, delegates submission to the adapter, and stores a canonical V2
   * receipt in the file envelope.
   *
   * @typeParam TContext - Context type expected by the selected chain adapter.
   * @param file - Signed and sealed file blob to anchor.
   * @param options - Chain, network, adapter context, and polling configuration.
   * @returns The updated file blob and its canonical V2 anchor receipt.
   * @throws {Error} If seal verification, adapter lookup, or submission fails.
   */
  static notarize<TContext>(
    file: Blob,
    options: ChainNotarizeOptions<TContext>,
  ): Promise<{ blob: Blob; anchor: ChainAnchorV2 }>;

  /**
   * Historical Solana convenience overload.
   *
   * @deprecated Prefer the chain-neutral options overload and provide
   * { chain: "solana", network, context: { feePayerSigner, rpc } }.
   *
   * @param file - Signed and sealed file blob to anchor.
   * @param feePayerSigner - Solana transaction fee payer.
   * @param rpc - Solana RPC client for the selected cluster.
   * @param options - Cluster and confirmation polling configuration.
   * @returns The updated file blob and its canonical V2 anchor receipt.
   */
  static notarize(
    file: Blob,
    feePayerSigner: KeyPairSigner,
    rpc: Rpc<SolanaRpcApi>,
    options: LegacySolanaNotarizeOptions,
  ): Promise<{ blob: Blob; anchor: ChainAnchorV2 }>;

  static async notarize(
    file: Blob,
    optionsOrSigner: ChainNotarizeOptions<unknown> | KeyPairSigner,
    legacyRpc?: Rpc<SolanaRpcApi>,
    legacyOptions?: LegacySolanaNotarizeOptions,
  ): Promise<{ blob: Blob; anchor: ChainAnchorV2 }> {
    if (legacyOptions) {
      if (!legacyRpc) {
        throw new TypeError("A Solana RPC client is required");
      }
      return this.notarizeWithChain(file, {
        chain: "solana",
        network: legacyOptions.network,
        context: {
          rpc: legacyRpc,
          feePayerSigner: optionsOrSigner as KeyPairSigner,
        },
        pollIntervalMs: legacyOptions.pollIntervalMs,
        timeoutMs: legacyOptions.timeoutMs,
      });
    }

    if (
      optionsOrSigner === null ||
      typeof optionsOrSigner !== "object" ||
      !("chain" in optionsOrSigner) ||
      !("network" in optionsOrSigner) ||
      !("context" in optionsOrSigner)
    ) {
      throw new TypeError("Chain notarization options are required");
    }

    return this.notarizeWithChain(file, optionsOrSigner);
  }

  /**
   * Explicit chain-neutral notarization entry point.
   *
   * This method performs the same operation as the options-object overload of
   * `notarize`; it is provided for discoverability and explicit naming.
   *
   * @typeParam TContext - Context type expected by the selected chain adapter.
   * @param file - Signed and sealed file blob to anchor.
   * @param options - Chain, network, adapter context, and polling configuration.
   * @returns The updated file blob and its canonical V2 anchor receipt.
   * @throws {Error} If seal verification, adapter lookup, or submission fails.
   */
  static async notarizeWithChain<TContext>(
    file: Blob,
    options: ChainNotarizeOptions<TContext>,
  ): Promise<{ blob: Blob; anchor: ChainAnchorV2 }> {
    if (
      !options ||
      typeof options.chain !== "string" ||
      typeof options.network !== "string"
    ) {
      throw new TypeError("A supported chain and network must be supplied");
    }

    const adapter = chainAdapterRegistry.resolve<TContext>(
      options.chain,
      options.network,
    );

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

    const memo = buildMemoV2(sealInfo.hash);
    const submission = await adapter.submitAnchor({
      chain: options.chain,
      network: options.network,
      digest: sealInfo.hash,
      memo,
      context: options.context,
      pollIntervalMs: options.pollIntervalMs ?? 1000,
      timeoutMs: options.timeoutMs ?? 30_000,
    });

    if (
      typeof submission.txSignature !== "string" ||
      submission.txSignature.length === 0 ||
      (submission.inclusionHeight !== null &&
        (!Number.isSafeInteger(submission.inclusionHeight) ||
          submission.inclusionHeight < 0)) ||
      (submission.blockTime !== null &&
        (!Number.isSafeInteger(submission.blockTime) ||
          submission.blockTime < 0)) ||
      (submission.status !== "confirmed" &&
        submission.status !== "finalized")
    ) {
      throw new TypeError(
        "Chain adapter returned an invalid or unconfirmed anchor submission",
      );
    }

    const anchor: ChainAnchorV2 = {
      version: 2,
      id: crypto.randomUUID(),
      chain: options.chain,
      network: options.network,
      digest: sealInfo.hash,
      memo,
      txSignature: submission.txSignature,
      slot: submission.inclusionHeight,
      blockTime: submission.blockTime,
      confirmedAt: submission.confirmedAt ?? new Date().toISOString(),
      status: submission.status,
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
