import type {
  ChainAdapter,
  ChainNetworkSupport,
} from "./types.js";

function isNonEmptyString(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 128 &&
    value.trim() === value
  );
}

/**
 * Registry for pluggable chain adapters.
 *
 * Duplicate chain identifiers are rejected by default. Applications should
 * register an adapter once during startup and keep the registry stable for the
 * lifetime of the process.
 */
export class ChainAdapterRegistry {
  readonly #adapters = new Map<string, ChainAdapter<unknown>>();

  /**
   * Register an adapter for a unique chain identifier.
   *
   * @throws TypeError for malformed adapter metadata.
   * @throws Error when an adapter for the same chain is already registered.
   */
  register<TContext>(adapter: ChainAdapter<TContext>): this {
    if (
      adapter === null ||
      typeof adapter !== "object" ||
      !isNonEmptyString(adapter.chain) ||
      !/^[a-z0-9][a-z0-9._-]*$/.test(adapter.chain) ||
      !Array.isArray(adapter.networks) ||
      adapter.networks.length === 0 ||
      typeof adapter.submitAnchor !== "function" ||
      typeof adapter.verifyAnchor !== "function"
    ) {
      throw new TypeError("Chain adapter is missing valid metadata or methods");
    }

    const networks = [...adapter.networks];
    if (
      networks.some((network) => !isNonEmptyString(network)) ||
      new Set(networks).size !== networks.length
    ) {
      throw new TypeError(
        "Chain adapter networks must be non-empty, unique strings",
      );
    }

    if (this.#adapters.has(adapter.chain)) {
      throw new Error("A chain adapter is already registered for " + adapter.chain);
    }

    const registered = Object.freeze({
      ...adapter,
      networks: Object.freeze(networks),
    }) as unknown as ChainAdapter<unknown>;

    this.#adapters.set(adapter.chain, registered);
    return this;
  }

  /** Return whether a chain adapter is registered. */
  has(chain: string): boolean {
    return this.#adapters.has(chain);
  }

  /**
   * Resolve an adapter by chain identifier.
   *
   * @throws Error if no adapter is registered for the chain.
   */
  get<TContext = unknown>(chain: string): ChainAdapter<TContext> {
    const adapter = this.#adapters.get(chain);
    if (!adapter) {
      throw new Error("No chain adapter is registered for " + chain);
    }
    return adapter as ChainAdapter<TContext>;
  }

  /**
   * Resolve an adapter and ensure it supports the requested network.
   *
   * @throws Error for unknown chains or unsupported networks.
   */
  resolve<TContext = unknown>(
    chain: string,
    network: string,
  ): ChainAdapter<TContext> {
    const adapter = this.get<TContext>(chain);
    if (!adapter.networks.includes(network)) {
      throw new Error(
        "Chain adapter '" +
          chain +
          "' does not support network '" +
          network +
          "'",
      );
    }
    return adapter;
  }

  /** Return a frozen snapshot of registered chain/network support. */
  list(): readonly ChainNetworkSupport[] {
    return Object.freeze(
      [...this.#adapters.values()].map((adapter) =>
        Object.freeze({
          chain: adapter.chain,
          networks: adapter.networks,
        }),
      ),
    );
  }
}

/** Default registry used by the MajikNotary facade. */
export const chainAdapterRegistry = new ChainAdapterRegistry();

/** Convenience registration helper for the default process-wide registry. */
export function registerChainAdapter<TContext>(
  adapter: ChainAdapter<TContext>,
): ChainAdapter<TContext> {
  chainAdapterRegistry.register(adapter);
  return adapter;
}

/** Convenience support discovery helper for the default registry. */
export function listChainAdapters(): readonly ChainNetworkSupport[] {
  return chainAdapterRegistry.list();
}
