/**
 * Majik Notary memo protocol V1.
 *
 * This is a historical on-chain wire contract, not the current anchor-record
 * schema. Its prefix and SHA3-512 digest encoding are immutable because
 * already-confirmed Solana transactions contain these exact bytes.
 *
 * New receipt schemas may wrap this memo, but must never rewrite it.
 */

import {
  MAJIK_NOTARY_MEMO_DOMAIN,
  MajikSignature,
} from "@majikah/majik-signature";
import type {
  HashEntry,
  MajikChainAnchorMemo,
  MajikHash,
} from "@majikah/majik-signature";

/** The immutable version of the currently deployed on-chain memo contract. */
export const NOTARY_MEMO_PROTOCOL_VERSION = 1 as const;

/** Input accepted by the current Signature-owned canonical memo builder. */
export type SealDigestInput = string | HashEntry | MajikHash;

/** Parsed V1 memo data. The digest is always normalized to lowercase hex. */
export interface ParsedNotaryMemoV1 {
  readonly version: 1;
  readonly digest: string;
}

/**
 * Build the deployed V1 on-chain memo through Majik Signature's canonical
 * implementation. V1 is intentionally limited to SHA3-512.
 */
export function buildMemoV1(
  sealDigest: SealDigestInput,
): MajikChainAnchorMemo {
  const memo = MajikSignature.buildChainAnchorMemo(sealDigest);
  if (!parseMemoV1(memo)) {
    throw new TypeError("Majik Signature returned an invalid Notary V1 memo");
  }
  return memo;
}

/**
 * Parse a deployed V1 memo without changing the original memo bytes.
 *
 * A null result means that the memo is not a valid V1 memo. Callers that need
 * to verify historical transactions must compare the returned normalized
 * digest while preserving the original memo string for the chain lookup.
 */
export function parseMemoV1(memo: string): ParsedNotaryMemoV1 | null {
  if (
    typeof memo !== "string" ||
    !memo.startsWith(MAJIK_NOTARY_MEMO_DOMAIN)
  ) {
    return null;
  }

  const digest = memo.slice(MAJIK_NOTARY_MEMO_DOMAIN.length);
  if (!/^[0-9a-f]{128}$/i.test(digest)) return null;

  return Object.freeze({ version: 1, digest: digest.toLowerCase() });
}

/**
 * Backward-compatible memo builder. New integrations should prefer
 * buildMemoV1() to make the wire-protocol version explicit.
 */
export function buildMemo(
  sealDigest: SealDigestInput,
): MajikChainAnchorMemo {
  return buildMemoV1(sealDigest);
}

/**
 * Extract and normalize a V1 SHA3-512 digest.
 *
 * The historical empty-prefix behavior is retained: the exact V1 domain with
 * no digest returns an empty string; unrelated or malformed values return null.
 */
export function extractSealHash(memo: string): string | null {
  if (
    typeof memo !== "string" ||
    !memo.startsWith(MAJIK_NOTARY_MEMO_DOMAIN)
  ) {
    return null;
  }

  const digest = memo.slice(MAJIK_NOTARY_MEMO_DOMAIN.length);
  if (digest.length === 0) return "";
  return parseMemoV1(memo)?.digest ?? null;
}
