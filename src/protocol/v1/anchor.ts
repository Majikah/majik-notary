/**
 * Legacy Notary receipt V1 reader and one-way migration.
 *
 * V1 receipts used the nested payload shape. They remain readable and
 * verifiable, but normalization always produces the current ChainAnchorV2
 * representation. The committed memo and transaction identity are preserved.
 */

import { HASH_ALGORITHM_ID } from "@majikah/majik-signature";
import type {
  ChainAnchorV2,
  MajikChainAnchor,
} from "@majikah/majik-signature";

import { parseMemoV1 } from "./memo.js";

/**
 * Historical Majik Signature / Majik Notary V1 anchor shape.
 *
 * The V1 payload nests the chain, network, and SHA3-512 digest. New receipts
 * should use the canonical V2 representation instead.
 */
export type LegacyNotaryAnchorV1 = MajikChainAnchor;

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
 * Upgrade a historical V1 anchor receipt to the canonical V2 shape.
 *
 * This is a metadata migration only. It does not rewrite the memo, submit a
 * transaction, alter the transaction signature, or claim that the original
 * transaction used a newer memo protocol.
 *
 * @throws TypeError when the input is malformed or its memo does not commit
 * to the same SHA3-512 digest as the historical receipt.
 *
 * @param input - Untrusted legacy receipt object.
 * @returns Frozen canonical V2 receipt preserving the committed transaction data.
 */
export function migrateV1AnchorToV2(input: unknown): ChainAnchorV2 {
  if (!isRecord(input) || input.version !== 1) {
    throw new TypeError("Not a valid Majik Notary V1 anchor");
  }

  const payloadValue = input.payload;
  if (!isRecord(payloadValue)) {
    throw new TypeError("Majik Notary V1 anchor has no valid payload");
  }

  const digestValue = payloadValue.digest;
  if (!isRecord(digestValue)) {
    throw new TypeError("Majik Notary V1 anchor has no valid digest");
  }

  const payload = payloadValue;
  const digest = digestValue;

  if (
    !isNonEmptyString(input.id) ||
    !isNonEmptyString(payload.chain) ||
    !isNonEmptyString(payload.network) ||
    digest.algorithm !== "SHA3-512" ||
    typeof digest.value !== "string" ||
    !/^[0-9a-f]{128}$/i.test(digest.value) ||
    typeof input.memo !== "string" ||
    !isNonEmptyString(input.txSignature) ||
    !isNullableSafeInteger(input.slot) ||
    !isNullableSafeInteger(input.blockTime) ||
    !isNullableTimestamp(input.confirmedAt) ||
    typeof input.status !== "string" ||
    !VALID_STATUSES.has(input.status)
  ) {
    throw new TypeError("Majik Notary V1 anchor contains invalid fields");
  }

  const parsedMemo = parseMemoV1(input.memo);
  const normalizedDigest = digest.value.toLowerCase();

  if (!parsedMemo || parsedMemo.digest !== normalizedDigest) {
    throw new TypeError(
      "Majik Notary V1 memo does not match its recorded SHA3-512 digest",
    );
  }

  const migrated: ChainAnchorV2 = {
    version: 2,
    id: input.id,
    chain: payload.chain,
    network: payload.network,
    digest: {
      alg: HASH_ALGORITHM_ID.SHA3_512,
      hash: normalizedDigest,
    },
    // Preserve exact committed bytes; never rebuild a historical memo.
    memo: input.memo,
    txSignature: input.txSignature,
    slot: input.slot,
    blockTime: input.blockTime,
    confirmedAt: input.confirmedAt,
    status: input.status as ChainAnchorV2["status"],
  };

  return Object.freeze(migrated);
}
