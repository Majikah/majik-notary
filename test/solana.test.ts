import { describe, expect, it, vi } from "vitest";
import {
  getBase58Encoder,
  type Rpc,
  type Signature,
  type SolanaRpcApi,
} from "@solana/kit";

import { fetchOnChainMemo } from "../src/core/solana.js";
import { MEMO_PROGRAM_ADDRESS } from "../src/core/constants.js";

function mockRpc(transaction: unknown): Rpc<SolanaRpcApi> {
  return {
    getTransaction: vi.fn(() => ({
      send: vi.fn().mockResolvedValue(transaction),
    })),
  } as unknown as Rpc<SolanaRpcApi>;
}

function instructionData(memo: string): string {
  return getBase58Encoder().decode(new TextEncoder().encode(memo));
}

describe("fetchOnChainMemo", () => {
  const txSignature = "1111111111111111111111111111111111111111111111111111111111111111" as Signature;

  it("resolves the SPL Memo Program through programIdIndex in raw JSON transactions", async () => {
    const memo = "majik-notary-v-1:" + "a".repeat(128);
    const rpc = mockRpc({
      transaction: {
        message: {
          accountKeys: [MEMO_PROGRAM_ADDRESS],
          instructions: [{ programIdIndex: 0, data: instructionData(memo) }],
        },
      },
    });

    await expect(fetchOnChainMemo(txSignature, rpc)).resolves.toBe(memo);
  });

  it("accepts an explicit Memo Program ID when present", async () => {
    const memo = "memo payload";
    const rpc = mockRpc({
      transaction: {
        message: {
          accountKeys: [],
          instructions: [{ programId: MEMO_PROGRAM_ADDRESS, data: instructionData(memo) }],
        },
      },
    });

    await expect(fetchOnChainMemo(txSignature, rpc)).resolves.toBe(memo);
  });

  it("does not mistake another program's matching data for a memo", async () => {
    const memo = "not an SPL Memo instruction";
    const rpc = mockRpc({
      transaction: {
        message: {
          accountKeys: ["11111111111111111111111111111111"],
          instructions: [{ programIdIndex: 0, data: instructionData(memo) }],
        },
      },
    });

    await expect(fetchOnChainMemo(txSignature, rpc)).resolves.toBeNull();
  });

  it("rejects ambiguous transactions containing multiple Memo Program instructions", async () => {
    const data = instructionData("memo");
    const rpc = mockRpc({
      transaction: {
        message: {
          accountKeys: [MEMO_PROGRAM_ADDRESS],
          instructions: [
            { programIdIndex: 0, data },
            { programIdIndex: 0, data },
          ],
        },
      },
    });

    await expect(fetchOnChainMemo(txSignature, rpc)).resolves.toBeNull();
  });

  it("returns null when the transaction is not found", async () => {
    await expect(fetchOnChainMemo(txSignature, mockRpc(null))).resolves.toBeNull();
  });
});
