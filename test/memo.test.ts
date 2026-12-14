import { describe, expect, it } from "vitest";
import {
  HASH_ALGORITHM_ID,
  MAJIK_NOTARY_MEMO_DOMAIN,
} from "@majikah/majik-signature";
import { buildMemo, extractSealHash } from "../src/core/memo.js";

describe("Notary memo compatibility", () => {
  const sealHash = "A".repeat(128);
  const canonicalSealHash = sealHash.toLowerCase();

  it("builds the existing V1 on-chain memo using canonical lowercase hex", () => {
    expect(buildMemo(sealHash)).toBe(
      `${MAJIK_NOTARY_MEMO_DOMAIN}${sealHash.toLowerCase()}`,
    );
  });

  it("accepts the algorithm-tagged SHA3-512 V2 seal digest", () => {
    expect(
      buildMemo({ alg: HASH_ALGORITHM_ID.SHA3_512, hash: canonicalSealHash }),
    ).toBe(`${MAJIK_NOTARY_MEMO_DOMAIN}${sealHash.toLowerCase()}`);
  });

  it("rejects a V2 seal digest that does not use SHA3-512", () => {
    expect(() =>
      buildMemo({
        alg: HASH_ALGORITHM_ID.SHA_256,
        hash: "ab".repeat(32),
      }),
    ).toThrow(/SHA3-512/);
  });

  it("round-trips a memo to its normalized digest", () => {
    const memo = buildMemo(sealHash);
    expect(extractSealHash(memo)).toBe(sealHash.toLowerCase());
  });

  it("returns an empty digest when the valid domain prefix has no digest", () => {
    expect(extractSealHash(MAJIK_NOTARY_MEMO_DOMAIN)).toBe("");
  });

  it("rejects a memo with the wrong domain prefix", () => {
    expect(extractSealHash("some-other-memo:" + sealHash)).toBeNull();
  });

  it("rejects malformed or wrong-length digest values", () => {
    expect(extractSealHash(`${MAJIK_NOTARY_MEMO_DOMAIN}abcd`)).toBeNull();
    expect(extractSealHash(`${MAJIK_NOTARY_MEMO_DOMAIN}${"z".repeat(128)}`)).toBeNull();
    expect(extractSealHash(sealHash)).toBeNull();
  });
});
