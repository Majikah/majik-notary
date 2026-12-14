/** Current Majik Notary V2 receipt and memo protocols. */
export { normalizeV2Anchor } from "./anchor.js";
export {
  buildMemo,
  buildMemoV2,
  MAJIK_NOTARY_MEMO_V2_DOMAIN,
  NOTARY_MEMO_PROTOCOL_VERSION,
  parseMemoV2,
} from "./memo.js";
export type {
  NotaryMemoDigestInput,
  ParsedNotaryMemoV2,
} from "./memo.js";
