/**
 * Memo utilities for Solana chain anchors.
 *
 * The canonical prefix and digest validation are owned by Majik Signature so
 * the on-chain representation stays consistent across SDKs and applications.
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

export type SealDigestInput = string | HashEntry | MajikHash;

/**
 * Build the canonical V1 on-chain memo.
 *
 * The existing on-chain format is deliberately retained for compatibility
 * with historical Solana transactions. It currently supports SHA3-512 only.
 */
export function buildMemo(sealHash: SealDigestInput): MajikChainAnchorMemo {
  return MajikSignature.buildChainAnchorMemo(sealHash);
}

/**
 * Extract and normalize a SHA3-512 digest from a canonical Notary memo.
 *
 * Invalid prefixes, malformed hex, and incorrect digest lengths return null.
 */
export function extractSealHash(memo: string): string | null {
  if (typeof memo !== "string" || !memo.startsWith(MAJIK_NOTARY_MEMO_DOMAIN)) {
    return null;
  }

  const digest = memo.slice(MAJIK_NOTARY_MEMO_DOMAIN.length);

  // Preserve the established distinction between an unrelated/invalid memo
  // (null) and a valid domain prefix with no digest ("").
  if (digest.length === 0) return "";
  if (!/^[0-9a-f]{128}$/i.test(digest)) return null;

  return digest.toLowerCase();
}
