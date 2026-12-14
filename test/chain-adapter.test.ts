import { describe, expect, it } from "vitest";
import { HASH_ALGORITHM_ID } from "@majikah/majik-signature";

import {
  ChainAdapterRegistry,
  chainAdapterRegistry,
  type ChainAdapter,
} from "../src/chains/index.js";

interface TestContext {
  readonly marker: string;
}

function createAdapter(
  chain = "test-ledger",
): ChainAdapter<TestContext> {
  return {
    chain,
    networks: ["local", "testnet"],
    async submitAnchor({ memo, network, context }) {
      expect(memo).toBe("memo-v2");
      expect(network).toBe("testnet");
      expect(context.marker).toBe("adapter-context");

      return {
        txSignature: "test-transaction-id",
        inclusionHeight: 17,
        blockTime: 1_797_000_000,
        status: "confirmed",
      };
    },
    async verifyAnchor({ anchor, expectedMemo, context }) {
      expect(anchor.chain).toBe(chain);
      expect(expectedMemo).toBe(anchor.memo);
      expect(context.marker).toBe("adapter-context");
      return { valid: true };
    },
  };
}

describe("ChainAdapterRegistry", () => {
  it("registers and resolves an adapter by chain and network", () => {
    const registry = new ChainAdapterRegistry();
    const adapter = createAdapter();

    expect(registry.register(adapter)).toBe(registry);
    expect(registry.has("test-ledger")).toBe(true);
    expect(registry.get<TestContext>("test-ledger").chain).toBe("test-ledger");
    expect(registry.resolve<TestContext>("test-ledger", "testnet")).toBeDefined();
    expect(registry.list()).toEqual([
      { chain: "test-ledger", networks: ["local", "testnet"] },
    ]);
  });

  it("freezes registered adapter metadata without freezing caller-owned arrays", () => {
    const registry = new ChainAdapterRegistry();
    const networks = ["local"];
    const adapter: ChainAdapter<TestContext> = {
      ...createAdapter(),
      networks,
    };

    registry.register(adapter);

    expect(Object.isFrozen(registry.get("test-ledger").networks)).toBe(true);
    expect(Object.isFrozen(networks)).toBe(false);
  });

  it("rejects duplicate chain registrations instead of silently replacing adapters", () => {
    const registry = new ChainAdapterRegistry();
    registry.register(createAdapter());

    expect(() => registry.register(createAdapter())).toThrow(
      /already registered/i,
    );
  });

  it("rejects unsupported networks and unknown chain identifiers", () => {
    const registry = new ChainAdapterRegistry();
    registry.register(createAdapter());

    expect(() => registry.resolve("test-ledger", "mainnet")).toThrow(
      /does not support network/i,
    );
    expect(() => registry.get("unknown-ledger")).toThrow(
      /no chain adapter is registered/i,
    );
  });

  it("rejects malformed identifiers and duplicate network declarations", () => {
    const registry = new ChainAdapterRegistry();

    expect(() =>
      registry.register({
        ...createAdapter(),
        chain: "Test Ledger",
      }),
    ).toThrow(/missing valid metadata/i);

    expect(() =>
      registry.register({
        ...createAdapter(),
        networks: ["testnet", "testnet"],
      }),
    ).toThrow(/networks must be non-empty, unique strings/i);
  });

  it("provides the built-in Solana adapter from the public chain registry", () => {
    expect(chainAdapterRegistry.has("solana")).toBe(true);
    expect(
      chainAdapterRegistry.resolve("solana", "devnet").chain,
    ).toBe("solana");
    expect(() =>
      chainAdapterRegistry.resolve("solana", "unknown-network"),
    ).toThrow(/does not support network/i);
  });

  it("can invoke an adapter using the chain-neutral contract", async () => {
    const registry = new ChainAdapterRegistry();
    const adapter = createAdapter();
    registry.register(adapter);
    const resolved = registry.resolve<TestContext>("test-ledger", "testnet");

    const submission = await resolved.submitAnchor({
      chain: "test-ledger",
      network: "testnet",
      digest: {
        alg: HASH_ALGORITHM_ID.SHA_256,
        hash: "ab".repeat(32),
      },
      memo: "memo-v2",
      context: { marker: "adapter-context" },
      pollIntervalMs: 1,
      timeoutMs: 100,
    });

    expect(submission).toEqual({
      txSignature: "test-transaction-id",
      inclusionHeight: 17,
      blockTime: 1_797_000_000,
      status: "confirmed",
    });

    const verification = await resolved.verifyAnchor({
      anchor: {
        version: 2,
        id: "test-anchor",
        chain: "test-ledger",
        network: "testnet",
        digest: {
          alg: HASH_ALGORITHM_ID.SHA_256,
          hash: "ab".repeat(32),
        },
        memo: "memo-v2",
        txSignature: submission.txSignature,
        slot: submission.inclusionHeight,
        blockTime: submission.blockTime,
        confirmedAt: null,
        status: submission.status,
      },
      expectedMemo: "memo-v2",
      context: { marker: "adapter-context" },
    });

    expect(verification).toEqual({ valid: true });
  });
});
