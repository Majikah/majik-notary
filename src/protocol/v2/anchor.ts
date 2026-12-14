/**
 * Current Notary receipt representation.
 *
 * The V2 anchor schema uses Majik Signature's algorithm-tagged HashEntry.
 * Digest parsing is delegated to MajikHash so algorithm validation and
 * canonical lowercase-hex rules follow the upstream registered hash handlers.
 */

import { MajikHash } from "@majikah/majik-signature";
import type { ChainAnchorV2 } from "@majikah/majik-signature";

const VALID_STATUSES = new Set([
  "pending",
  "confirmed",
  "finalized",
  "failed",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, maxLength = 256): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLength
  );
}

function isNullableSafeInteger(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0)
  );
}

function isNullableTimestamp(value: unknown): value is string | null {
  return (
    value === null ||
    (typeof value === "string" &&
      value.length <= 128 &&
      Number.isFinite(Date.parse(value)))
  );
}

/**
 * Validate and canonicalize a V2 chain anchor.
 *
 * The digest is parsed through MajikHash rather than a hard-coded algorithm
 * allowlist. Any hash algorithm registered by Majik Signature is therefore
 * eligible for the V2 receipt model; chain memo adapters may impose additional
 * protocol-specific restrictions when verifying an on-chain transaction.
 *
 * @param input - Untrusted V2 receipt-like object.
 * @returns A frozen, validated V2 receipt with a canonical digest.
 * @throws {TypeError} If receipt fields are malformed or the digest is unsupported.
 */
export function normalizeV2Anchor(input: unknown): ChainAnchorV2 {
  if (
    !isRecord(input) ||
    input.version !== 2 ||
    !isNonEmptyString(input.id) ||
    !isNonEmptyString(input.chain) ||
    !isNonEmptyString(input.network) ||
    !isNonEmptyString(input.memo, 4096) ||
    !isNonEmptyString(input.txSignature) ||
    !isNullableSafeInteger(input.slot) ||
    !isNullableSafeInteger(input.blockTime) ||
    !isNullableTimestamp(input.confirmedAt) ||
    typeof input.status !== "string" ||
    !VALID_STATUSES.has(input.status)
  ) {
    throw new TypeError("Not a valid Majik Notary V2 anchor");
  }

  let digest: ReturnType<MajikHash["toJSON"]>;
  try {
    digest = MajikHash.fromJSON(input.digest).toJSON();
  } catch (error) {
    throw new TypeError(
      "Majik Notary V2 anchor has an invalid or unsupported digest",
      { cause: error },
    );
  }

  const normalized: ChainAnchorV2 = {
    version: 2,
    id: input.id,
    chain: input.chain,
    network: input.network,
    digest,
    memo: input.memo,
    txSignature: input.txSignature,
    slot: input.slot,
    blockTime: input.blockTime,
    confirmedAt: input.confirmedAt,
    status: input.status as ChainAnchorV2["status"],
  };

  return Object.freeze(normalized);
}
