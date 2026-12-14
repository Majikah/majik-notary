import { describe, expect, it } from "vitest";
import { HASH_ALGORITHM_ID } from "@majikah/majik-signature";

import {
  buildMemo,
  buildMemoV1,
  extractSealHash,
  MajikNotary,
  parseMemo,
  MAJIK_NOTARY_MEMO_V2_DOMAIN,
  parseMemoV2,
} from "../src/index.js";

describe("MajikNotary memo public API", () => {
  const legacySha3Digest = "ab".repeat(64);

  it("uses V2 for the default package and facade memo builders", () => {
    const memo = buildMemo(legacySha3Digest);

    expect(memo).toBe(MajikNotary.buildMemo(legacySha3Digest));
    expect(parseMemoV2(memo)?.version).toBe(2);
    expect(memo.startsWith(MAJIK_NOTARY_MEMO_V2_DOMAIN)).toBe(true);
  });

  it("keeps V1 available through explicit compatibility helpers", () => {
    const memo = buildMemoV1(legacySha3Digest);

    expect(memo).toBe(MajikNotary.buildMemoV1(legacySha3Digest));
    expect(memo).not.toBe(buildMemo(legacySha3Digest));
  });

  it("allows algorithm-agile HashEntry input through the public facade", () => {
    const digest = {
      alg: HASH_ALGORITHM_ID.SHA_256,
      hash: "ab".repeat(32),
    };
    const memo = MajikNotary.buildMemo(digest);

    expect(parseMemoV2(memo)?.digest).toEqual(digest);
    expect(parseMemo(memo)).toMatchObject({ version: 2, digest });
    expect(extractSealHash(memo)).toBe(digest.hash);
  });
});
