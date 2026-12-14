import { describe, expect, it } from "vitest";
import {
  HASH_ALGORITHM_ID,
  MajikHash,
} from "@majikah/majik-signature";
import type { HashEntry } from "@majikah/majik-signature";

import {
  buildMemoV2,
  MAJIK_NOTARY_MEMO_V2_DOMAIN,
  NOTARY_MEMO_PROTOCOL_VERSION,
  parseMemoV2,
} from "../src/protocol/v2/memo.js";

const digestEntries: readonly HashEntry[] = [
  { alg: HASH_ALGORITHM_ID.SHA_256, hash: "ab".repeat(32) },
  { alg: HASH_ALGORITHM_ID.SHA_384, hash: "cd".repeat(48) },
  { alg: HASH_ALGORITHM_ID.SHA_512, hash: "ef".repeat(64) },
  { alg: HASH_ALGORITHM_ID.SHA3_256, hash: "12".repeat(32) },
  { alg: HASH_ALGORITHM_ID.SHA3_512, hash: "34".repeat(64) },
];

describe("Notary memo protocol V2", () => {
  it("declares V2 as the current memo protocol", () => {
    expect(NOTARY_MEMO_PROTOCOL_VERSION).toBe(2);
  });

  it.each(digestEntries)("builds and parses an algorithm-tagged digest: $alg", (digest) => {
    const memo = buildMemoV2(digest);

    expect(memo).toBe(
      MAJIK_NOTARY_MEMO_V2_DOMAIN + digest.alg + ":" + digest.hash,
    );
    expect(parseMemoV2(memo)).toEqual({ version: 2, digest });
  });

  it("accepts a MajikHash value and emits canonical JSON digest encoding", () => {
    const hash = MajikHash.fromHex(
      "AB".repeat(32),
      HASH_ALGORITHM_ID.SHA_256,
    );

    const memo = buildMemoV2(hash);
    expect(memo).toBe(
      MAJIK_NOTARY_MEMO_V2_DOMAIN +
        HASH_ALGORITHM_ID.SHA_256 +
        ":" +
        "ab".repeat(32),
    );
  });

  it("preserves the legacy bare-string input as SHA3-512", () => {
    const digest = "AB".repeat(64);
    const memo = buildMemoV2(digest);

    expect(parseMemoV2(memo)).toEqual({
      version: 2,
      digest: {
        alg: HASH_ALGORITHM_ID.SHA3_512,
        hash: digest.toLowerCase(),
      },
    });
  });

  it("rejects a bare string that cannot represent the historical SHA3-512 input", () => {
    expect(() => buildMemoV2("ab".repeat(32))).toThrow();
    expect(() => buildMemoV2("not-a-digest")).toThrow();
  });

  it("rejects an unknown or malformed algorithm identifier", () => {
    expect(
      parseMemoV2(
        MAJIK_NOTARY_MEMO_V2_DOMAIN + "hash:unknown:" + "ab".repeat(32),
      ),
    ).toBeNull();
    expect(
      parseMemoV2(MAJIK_NOTARY_MEMO_V2_DOMAIN + "hash-sha256:" + "ab".repeat(32)),
    ).toBeNull();
  });

  it("rejects an invalid digest length for a registered algorithm", () => {
    expect(
      parseMemoV2(
        MAJIK_NOTARY_MEMO_V2_DOMAIN +
          HASH_ALGORITHM_ID.SHA_256 +
          ":" +
          "ab".repeat(64),
      ),
    ).toBeNull();
  });

  it("rejects non-canonical uppercase digest encoding", () => {
    expect(
      parseMemoV2(
        MAJIK_NOTARY_MEMO_V2_DOMAIN +
          HASH_ALGORITHM_ID.SHA_256 +
          ":" +
          "AB".repeat(32),
      ),
    ).toBeNull();
  });

  it("rejects malformed delimiters, missing digests, and unrelated prefixes", () => {
    expect(parseMemoV2("notary-v2:hash:sha-256:" + "ab".repeat(32))).toBeNull();
    expect(parseMemoV2(MAJIK_NOTARY_MEMO_V2_DOMAIN + HASH_ALGORITHM_ID.SHA_256)).toBeNull();
    expect(parseMemoV2(MAJIK_NOTARY_MEMO_V2_DOMAIN + ":")).toBeNull();
    expect(parseMemoV2("")).toBeNull();
  });
});
