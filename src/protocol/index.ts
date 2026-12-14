/**
 * Versioned Notary protocol facade.
 *
 * Receipt schemas and on-chain memo wire formats are versioned independently.
 * Historical V1 receipts and V1 memos remain verifiable, while new public
 * writers emit the latest V2 memo and V2 receipt representations.
 */

import type {
  ChainAnchorV2,
  MajikChainAnchor,
} from "@majikah/majik-signature";

import {
  extractSealHash as extractSealHashV1,
  parseMemoV1 as parseMemoV1Internal,
} from "./v1/memo.js";
import { migrateV1AnchorToV2 as migrateV1AnchorToV2Internal } from "./v1/anchor.js";
import { normalizeV2Anchor as normalizeV2AnchorInternal } from "./v2/anchor.js";
import {
  NOTARY_MEMO_PROTOCOL_VERSION as CURRENT_NOTARY_MEMO_PROTOCOL_VERSION,
  parseMemoV2 as parseMemoV2Internal,
} from "./v2/memo.js";

/** Explicit legacy V1 memo and receipt helpers. */
export {
  buildMemoV1,
  parseMemoV1,
} from "./v1/memo.js";
export type {
  ParsedNotaryMemoV1,
  SealDigestInput,
} from "./v1/memo.js";
export { migrateV1AnchorToV2Internal as migrateV1AnchorToV2 };
export type {
  LegacyNotaryAnchorV1,
} from "./v1/anchor.js";

/** Current V2 memo helpers are the default protocol-level writer. */
export {
  buildMemoV2,
  buildMemoV2 as buildMemo,
  MAJIK_NOTARY_MEMO_V2_DOMAIN,
  NOTARY_MEMO_PROTOCOL_VERSION,
  parseMemoV2,
} from "./v2/memo.js";
export type {
  NotaryMemoDigestInput,
  ParsedNotaryMemoV2,
} from "./v2/memo.js";
/**
 * Validate and canonicalize a current V2 anchor receipt.
 *
 * @param input - Untrusted V2 receipt-like value.
 * @returns A frozen canonical V2 anchor.
 * @throws {TypeError} If the receipt fields or algorithm-tagged digest are invalid.
 */
export { normalizeV2AnchorInternal as normalizeV2Anchor };

/** Latest anchor-record schema currently emitted by Majik Notary. */
export const LATEST_NOTARY_ANCHOR_VERSION = 2 as const;

/** Latest on-chain memo wire protocol emitted by Majik Notary. */
export const LATEST_NOTARY_MEMO_VERSION =
  CURRENT_NOTARY_MEMO_PROTOCOL_VERSION;

/** Expose the immutable historical memo version under an unambiguous name. */
export {
  NOTARY_MEMO_PROTOCOL_VERSION as NOTARY_MEMO_V1_PROTOCOL_VERSION,
} from "./v1/memo.js";

/**
 * Receipt input accepted by the normalizer and verification facade.
 * The union includes the historical Majik Signature V1 record and current V2.
 */
export type NotaryAnchorInput = MajikChainAnchor | ChainAnchorV2;

/**
 * Canonical current receipt shape returned by every normalization API.
 * This currently aliases Majik Signature's `ChainAnchorV2`.
 */
export type CanonicalNotaryAnchor = ChainAnchorV2;

/**
 * Parsed result from either memo protocol supported by this release.
 * The concrete variant is discriminated by its `version` property.
 */
export type ParsedNotaryMemo =
  | ReturnType<typeof parseMemoV1Internal>
  | ReturnType<typeof parseMemoV2Internal>;

/**
 * Identify a supported receipt schema version without changing the input.
 *
 * @param input - Untrusted receipt-like value.
 * @returns The supported receipt version (1 or 2).
 * @throws {TypeError} For malformed input and unsupported future versions.
 */
export function getNotaryAnchorVersion(input: unknown): 1 | 2 {
  if (
    input === null ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new TypeError("Notary anchor must be an object");
  }

  const version = (input as Record<string, unknown>).version;
  if (version === 1 || version === 2) return version;

  throw new TypeError(
    "Unsupported Notary anchor version: " + String(version),
  );
}

/**
 * Normalize any supported historical receipt to the latest anchor shape.
 *
 * This is deliberately one-way: the public read/verify path never downgrades
 * a V2 receipt to a legacy V1 representation.
 *
 * @param input - Historical V1 or current V2 receipt-like value.
 * @returns A validated, canonical V2 anchor.
 * @throws {TypeError} If the receipt or its version-specific fields are invalid.
 */
export function normalizeAnchor(input: unknown): ChainAnchorV2 {
  switch (getNotaryAnchorVersion(input)) {
    case 1:
      return migrateV1AnchorToV2Internal(input);
    case 2:
      return normalizeV2AnchorInternal(input);
  }
}

/**
 * Normalize a collection of mixed V1/V2 receipts to the latest V2 shape.
 *
 * @param inputs - Receipt-like values to normalize.
 * @returns Canonical V2 receipts in the same order as the input.
 * @throws {TypeError} If the input is not an array or a receipt is invalid.
 */
export function normalizeAnchors(
  inputs: readonly unknown[],
): ChainAnchorV2[] {
  if (!Array.isArray(inputs)) {
    throw new TypeError("Notary anchors must be supplied as an array");
  }

  return inputs.map((input) => normalizeAnchor(input));
}

/**
 * Parse a memo using the supported wire-protocol versions.
 * V2 is attempted first; historical V1 is retained as a fallback.
 *
 * @param memo - Raw memo string retrieved from a chain transaction.
 * @returns Parsed version-specific memo data, or `null` for an unsupported format.
 */
export function parseMemo(memo: string): ParsedNotaryMemo | null {
  return parseMemoV2Internal(memo) ?? parseMemoV1Internal(memo);
}

/**
 * Extract the digest's hexadecimal value from any supported memo version.
 *
 * For algorithm-aware processing, use parseMemo() and retain its algorithm ID.
 *
 * @param memo - Raw memo string to inspect.
 * @returns Canonical lowercase digest hex, or `null` when the memo is invalid.
 */
export function extractSealHash(memo: string): string | null {
  const parsedV2 = parseMemoV2Internal(memo);
  if (parsedV2) return parsedV2.digest.hash;
  return extractSealHashV1(memo);
}
