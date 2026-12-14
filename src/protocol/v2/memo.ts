/**
 * Majik Notary memo protocol V2.
 *
 * V2 commits an algorithm-tagged MajikHash digest. Unlike V1, the algorithm
 * identifier is part of the memo wire format and is never inferred from the
 * digest length. The legacy bare-string input is retained as an explicit
 * compatibility convention for SHA3-512.
 */

import {
  HASH_ALGORITHM_ID,
  MajikHash,
} from "@majikah/majik-signature";
import type {
  HashEntry,
  MajikChainAnchorMemo,
} from "@majikah/majik-signature";

/** Current on-chain memo protocol version emitted by new notarizations. */
export const NOTARY_MEMO_PROTOCOL_VERSION = 2 as const;

/** Immutable domain separator for the algorithm-tagged V2 memo format. */
export const MAJIK_NOTARY_MEMO_V2_DOMAIN = "majik-notary-v-2:";

/**
 * Digest input accepted by the V2 memo builder.
 *
 * Prefer an algorithm-tagged HashEntry or MajikHash. A bare hexadecimal
 * string is interpreted as the historical SHA3-512 representation.
 */
export type NotaryMemoDigestInput = string | HashEntry | MajikHash;

/**
 * Parsed V2 memo contents with an algorithm-tagged digest.
 */
export interface ParsedNotaryMemoV2 {
  /** Literal protocol discriminator `2`. */
  readonly version: 2;
  /** Canonical hash algorithm identifier and lowercase digest value. */
  readonly digest: HashEntry;
}

function normalizeDigest(input: NotaryMemoDigestInput): HashEntry {
  if (typeof input === "string") {
    // Compatibility for existing callers that supplied a bare V1 digest.
    // Never infer an algorithm from arbitrary digest lengths.
    return MajikHash.fromHex(input, HASH_ALGORITHM_ID.SHA3_512).toJSON();
  }

  const digest =
    input instanceof MajikHash ? input : MajikHash.fromJSON(input);
  return digest.toJSON();
}

/**
 * Build a canonical V2 memo.
 *
 * Wire format:
 * majik-notary-v-2:{namespaced-algorithm-id}:{lowercase-hex-digest}
 *
 * @param sealDigest - Algorithm-tagged digest or legacy bare SHA3-512 hex input.
 * @returns Canonical V2 memo string.
 * @throws {TypeError} When the algorithm is unknown or the digest is invalid.
 */
export function buildMemoV2(
  sealDigest: NotaryMemoDigestInput,
): MajikChainAnchorMemo {
  const digest = normalizeDigest(sealDigest);
  return (
    MAJIK_NOTARY_MEMO_V2_DOMAIN +
    digest.alg +
    ":" +
    digest.hash
  );
}

/**
 * Parse a canonical V2 memo.
 *
 * The algorithm identifier may itself contain a colon, so the digest
 * delimiter is located from the right. MajikHash performs strict algorithm
 * and digest-length validation; uppercase or non-canonical hex is rejected.
 *
 * @param memo - Raw memo string retrieved from a chain transaction.
 * @returns Parsed V2 memo, or `null` when malformed or unsupported.
 */
export function parseMemoV2(memo: string): ParsedNotaryMemoV2 | null {
  if (
    typeof memo !== "string" ||
    memo.length > 512 ||
    !memo.startsWith(MAJIK_NOTARY_MEMO_V2_DOMAIN)
  ) {
    return null;
  }

  const encodedDigest = memo.slice(MAJIK_NOTARY_MEMO_V2_DOMAIN.length);
  const separator = encodedDigest.lastIndexOf(":");
  if (separator <= 0 || separator === encodedDigest.length - 1) {
    return null;
  }

  const alg = encodedDigest.slice(0, separator);
  const hash = encodedDigest.slice(separator + 1);

  if (!/^[0-9a-f]+$/.test(hash)) return null;

  try {
    const digest = MajikHash.fromJSON({ alg, hash }).toJSON();
    return Object.freeze({
      version: 2,
      digest: Object.freeze(digest),
    });
  } catch {
    return null;
  }
}

/**
 * Current-version shorthand for integrations importing the V2 subpath.
 *
 * Equivalent to `buildMemoV2`.
 */
export const buildMemo = buildMemoV2;
