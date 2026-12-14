import { describe, expect, it } from "vitest";
import { HASH_ALGORITHM_ID } from "@majikah/majik-signature";
import type { ChainAnchorV2 } from "@majikah/majik-signature";

import { resolveAnchorMemo } from "../src/protocol/verify-memo.js";
import { buildMemoV1 } from "../src/protocol/v1/memo.js";
import { buildMemoV2 } from "../src/protocol/v2/memo.js";

function anchor(
  digest: ChainAnchorV2["digest"],
  memo: string,
): Pick<ChainAnchorV2, "digest" | "memo"> {
  return { digest, memo };
}

describe("Version-aware anchor memo validation", () => {
  it("accepts a V2 memo when both algorithm and digest match", () => {
    const digest = {
      alg: HASH_ALGORITHM_ID.SHA_256,
      hash: "ab".repeat(32),
    };
    const memo = buildMemoV2(digest);

    expect(resolveAnchorMemo(anchor(digest, memo))).toEqual({ memo });
  });

  it("rejects V2 memos when the algorithm or digest differs from the receipt", () => {
    const memoDigest = {
      alg: HASH_ALGORITHM_ID.SHA_256,
      hash: "ab".repeat(32),
    };
    const memo = buildMemoV2(memoDigest);

    expect(
      resolveAnchorMemo(
        anchor(
          {
            alg: HASH_ALGORITHM_ID.SHA_384,
            hash: "cd".repeat(48),
          },
          memo,
        ),
      ),
    ).toHaveProperty("reason");

    expect(
      resolveAnchorMemo(
        anchor(
          { ...memoDigest, hash: "ef".repeat(32) },
          memo,
        ),
      ),
    ).toHaveProperty("reason");
  });

  it("accepts historical V1 only when the receipt digest is SHA3-512", () => {
    const digest = {
      alg: HASH_ALGORITHM_ID.SHA3_512,
      hash: "ab".repeat(64),
    };
    const memo = buildMemoV1(digest);

    expect(resolveAnchorMemo(anchor(digest, memo))).toEqual({ memo });
  });

  it("preserves exact historical V1 memo bytes, including uppercase digest text", () => {
    const digest = {
      alg: HASH_ALGORITHM_ID.SHA3_512,
      hash: "ab".repeat(64),
    };
    const lowercaseMemo = buildMemoV1("ab".repeat(64));
    const memo = lowercaseMemo.replace("ab".repeat(64), "AB".repeat(64));

    expect(resolveAnchorMemo(anchor(digest, memo))).toEqual({ memo });
  });

  it("rejects V1 memo claims attached to a non-SHA3-512 receipt digest", () => {
    const memo = buildMemoV1("ab".repeat(64));
    const otherDigest = {
      alg: HASH_ALGORITHM_ID.SHA_256,
      hash: "ab".repeat(32),
    };

    expect(resolveAnchorMemo(anchor(otherDigest, memo))).toHaveProperty("reason");
  });

  it("fails closed for malformed V2 and unknown memo protocols", () => {
    const digest = {
      alg: HASH_ALGORITHM_ID.SHA_256,
      hash: "ab".repeat(32),
    };

    expect(
      resolveAnchorMemo(
        anchor(digest, "majik-notary-v-2:hash:unknown:" + "ab".repeat(32)),
      ),
    ).toHaveProperty("reason");
    expect(resolveAnchorMemo(anchor(digest, "future-notary-memo:abc"))).toHaveProperty("reason");
  });
});
