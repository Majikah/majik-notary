import { describe, expect, it } from "vitest";
import {
  HASH_ALGORITHM_ID,
  MAJIK_NOTARY_MEMO_DOMAIN,
} from "@majikah/majik-signature";
import type {
  ChainAnchorV2,
  MajikChainAnchor,
} from "@majikah/majik-signature";

import {
  buildMemo,
  getNotaryAnchorVersion,
  LATEST_NOTARY_ANCHOR_VERSION,
  LATEST_NOTARY_MEMO_VERSION,
  parseMemoV2,
  normalizeAnchor,
  normalizeAnchors,
} from "../src/protocol/index.js";

const uppercaseDigest = "AB".repeat(64);

const legacyAnchor: MajikChainAnchor = {
  version: 1,
  id: "legacy-anchor-1",
  payload: {
    chain: "solana",
    network: "devnet",
    digest: {
      algorithm: "SHA3-512",
      value: uppercaseDigest,
    },
  },
  // Historical casing is intentionally preserved.
  memo: MAJIK_NOTARY_MEMO_DOMAIN + uppercaseDigest,
  txSignature: "5".repeat(64),
  slot: 123,
  blockTime: 1_797_257_447,
  confirmedAt: "2026-12-14T00:00:00.000Z",
  status: "confirmed",
};

describe("Notary protocol versioning", () => {
  it("declares receipt and memo V2 independently as the current protocols", () => {
    expect(LATEST_NOTARY_ANCHOR_VERSION).toBe(2);
    expect(LATEST_NOTARY_MEMO_VERSION).toBe(2);
  });

  it("uses the V2 memo builder as the default protocol export", () => {
    const digest = {
      alg: HASH_ALGORITHM_ID.SHA_256,
      hash: "ab".repeat(32),
    };
    expect(parseMemoV2(buildMemo(digest))?.digest).toEqual(digest);
  });

  it("detects historical V1 and current V2 anchor shapes", () => {
    expect(getNotaryAnchorVersion(legacyAnchor)).toBe(1);

    const current = normalizeAnchor(legacyAnchor);
    expect(getNotaryAnchorVersion(current)).toBe(2);
  });

  it("migrates a V1 receipt into V2 while preserving committed evidence", () => {
    const migrated = normalizeAnchor(legacyAnchor);

    expect(migrated).toEqual({
      version: 2,
      id: legacyAnchor.id,
      chain: "solana",
      network: "devnet",
      digest: {
        alg: HASH_ALGORITHM_ID.SHA3_512,
        hash: uppercaseDigest.toLowerCase(),
      },
      memo: legacyAnchor.memo,
      txSignature: legacyAnchor.txSignature,
      slot: legacyAnchor.slot,
      blockTime: legacyAnchor.blockTime,
      confirmedAt: legacyAnchor.confirmedAt,
      status: legacyAnchor.status,
    });

    expect(migrated.memo).toBe(legacyAnchor.memo);
    expect(migrated.txSignature).toBe(legacyAnchor.txSignature);
  });

  it("is idempotent for the current V2 representation", () => {
    const first = normalizeAnchor(legacyAnchor);
    const second = normalizeAnchor(first);

    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it("normalizes mixed-version arrays to V2", () => {
    const current = normalizeAnchor(legacyAnchor);
    const normalized = normalizeAnchors([legacyAnchor, current]);

    expect(normalized).toHaveLength(2);
    expect(normalized.every((anchor) => anchor.version === 2)).toBe(true);
    expect(normalized[0]).toEqual(current);
    expect(normalized[1]).toEqual(current);
  });

  it("rejects a legacy receipt whose memo does not match its digest", () => {
    expect(() =>
      normalizeAnchor({
        ...legacyAnchor,
        memo: MAJIK_NOTARY_MEMO_DOMAIN + "00".repeat(64),
      }),
    ).toThrow(/memo does not match/i);
  });

  it("rejects unsupported versions rather than guessing a migration", () => {
    expect(() => getNotaryAnchorVersion({ version: 3 })).toThrow(
      /unsupported Notary anchor version/i,
    );
    expect(() => normalizeAnchor({ version: 3 })).toThrow(
      /unsupported Notary anchor version/i,
    );
  });

  it("keeps V2 normalization algorithm-agile", () => {
    const futureDigestAnchor: ChainAnchorV2 = {
      version: 2,
      id: "future-digest-anchor",
      chain: "future-chain",
      network: "test",
      digest: {
        alg: HASH_ALGORITHM_ID.SHA_256,
        hash: "ab".repeat(32),
      },
      memo: "future-memo-protocol-v2:sha-256:example",
      txSignature: "future-transaction-id",
      slot: null,
      blockTime: null,
      confirmedAt: null,
      status: "confirmed",
    };

    expect(normalizeAnchor(futureDigestAnchor)).toEqual(futureDigestAnchor);
  });
});
