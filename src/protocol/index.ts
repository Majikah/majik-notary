/**
 * Versioned Notary protocol facade.
 *
 * V1 receipts are accepted as inputs. All normalized data returned by this
 * module uses the current V2 ChainAnchorV2 representation. The V1 on-chain
 * memo protocol remains independently versioned and is not rewritten.
 */

import type {
  ChainAnchorV2,
  MajikChainAnchor,
} from "@majikah/majik-signature";

import { migrateV1AnchorToV2 } from "./v1/anchor.js";
import { normalizeV2Anchor } from "./v2/anchor.js";

export * from "./v1/index.js";
export * from "./v2/index.js";

/** Latest anchor-record schema currently emitted by Majik Notary. */
export const LATEST_NOTARY_ANCHOR_VERSION = 2 as const;

/** Accepted historical or current anchor-record input. */
export type NotaryAnchorInput = MajikChainAnchor | ChainAnchorV2;

/** Canonical output shape returned by every normalization API. */
export type CanonicalNotaryAnchor = ChainAnchorV2;

/**
 * Identify a supported receipt schema version without changing the input.
 *
 * @throws TypeError for malformed input and unsupported future versions.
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
 */
export function normalizeAnchor(input: unknown): ChainAnchorV2 {
  switch (getNotaryAnchorVersion(input)) {
    case 1:
      return migrateV1AnchorToV2(input);
    case 2:
      return normalizeV2Anchor(input);
  }
}

/** Normalize a collection of mixed V1/V2 receipts to the latest V2 shape. */
export function normalizeAnchors(
  inputs: readonly unknown[],
): ChainAnchorV2[] {
  if (!Array.isArray(inputs)) {
    throw new TypeError("Notary anchors must be supplied as an array");
  }

  return inputs.map((input) => normalizeAnchor(input));
}
