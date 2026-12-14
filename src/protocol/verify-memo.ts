/**
 * Version-aware validation of the memo embedded in a canonical V2 receipt.
 *
 * The returned memo is the original string, not a reconstructed value, so the
 * caller can compare the exact bytes committed by the historical transaction.
 */

import { HASH_ALGORITHM_ID } from "@majikah/majik-signature";
import type { ChainAnchorV2 } from "@majikah/majik-signature";

import { parseMemoV1 } from "./v1/memo.js";
import {
  MAJIK_NOTARY_MEMO_V2_DOMAIN,
  parseMemoV2,
} from "./v2/memo.js";

/**
 * Result of validating a receipt memo against its digest.
 *
 * Exactly one property is present: `memo` on success or `reason` on failure.
 *
 * @property memo - Original memo string when it is valid and matches the digest.
 * @property reason - Explanation when the memo is malformed or mismatches the digest.
 */
export type AnchorMemoResolution =
  | { readonly memo: string }
  | { readonly reason: string };

/**
 * Validate that an anchor's memo commits to its algorithm-tagged digest.
 *
 * V1 is accepted only for SHA3-512. V2 is resolved through MajikHash and
 * supports every hash algorithm registered by Majik Signature. Unknown or
 * malformed memo protocols fail closed.
 */
export function resolveAnchorMemo(
  anchor: Pick<ChainAnchorV2, "digest" | "memo">,
): AnchorMemoResolution {
  const parsedV2 = parseMemoV2(anchor.memo);

  if (parsedV2) {
    if (
      parsedV2.digest.alg !== anchor.digest.alg ||
      parsedV2.digest.hash !== anchor.digest.hash
    ) {
      return {
        reason: "Embedded V2 memo does not match its algorithm-tagged seal digest",
      };
    }

    return { memo: anchor.memo };
  }

  if (anchor.memo.startsWith(MAJIK_NOTARY_MEMO_V2_DOMAIN)) {
    return {
      reason: "Embedded V2 memo is malformed or uses an unsupported hash algorithm",
    };
  }

  const parsedV1 = parseMemoV1(anchor.memo);
  if (parsedV1) {
    if (
      anchor.digest.alg !== HASH_ALGORITHM_ID.SHA3_512 ||
      parsedV1.digest !== anchor.digest.hash
    ) {
      return {
        reason: "Embedded V1 memo does not match its SHA3-512 seal digest",
      };
    }

    return { memo: anchor.memo };
  }

  return {
    reason: "Embedded Notary memo uses an unsupported or malformed protocol",
  };
}
