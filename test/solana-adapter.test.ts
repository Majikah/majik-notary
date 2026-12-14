import { describe, expect, it } from "vitest";

import { solanaChainAdapter, isSolanaNetwork } from "../src/chains/solana/adapter.js";

describe("Solana chain adapter", () => {
  it("implements the chain-neutral adapter contract", () => {
    expect(solanaChainAdapter.chain).toBe("solana");
    expect(solanaChainAdapter.networks).toEqual(["devnet", "mainnet-beta"]);
    expect(typeof solanaChainAdapter.submitAnchor).toBe("function");
    expect(typeof solanaChainAdapter.verifyAnchor).toBe("function");
  });

  it("recognizes only networks supported by the Solana adapter", () => {
    expect(isSolanaNetwork("devnet")).toBe(true);
    expect(isSolanaNetwork("mainnet-beta")).toBe(true);
    expect(isSolanaNetwork("testnet")).toBe(false);
    expect(isSolanaNetwork("eip155:1")).toBe(false);
  });
});
