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
 * Process-local registry for chain adapter implementations.
 *
 * Each chain identifier may be registered once. Every adapter must declare at
 * least one unique network identifier. Applications should register adapters
 * during startup and keep the registry stable for the lifetime of the process.
 *
 * @remarks
 * The registry freezes a shallow copy of each adapter and a copied network
 * array. It does not freeze adapter-owned state, clients, signers, or method
 * closures.
 */
export class ChainAdapterRegistry {
  readonly #adapters = new Map<string, ChainAdapter<unknown>>();

  /**
   * Register an adapter under its stable chain identifier.
   *
   * @typeParam TContext - Adapter-specific context type.
   * @param adapter - Implementation satisfying the chain adapter contract.
   * @returns This registry, allowing chained registrations.
   * @throws {TypeError} If metadata, network declarations, or methods are invalid.
   * @throws {Error} If an adapter for the chain is already registered.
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

  /**
   * Check whether a chain identifier has an adapter in this registry.
   *
   * @param chain - Stable chain identifier to look up.
   * @returns `true` when an adapter is registered; otherwise `false`.
   */
  has(chain: string): boolean {
    return this.#adapters.has(chain);
  }

  /**
   * Retrieve a registered adapter by chain identifier.
   *
   * @typeParam TContext - Expected context type at the call site.
   * @param chain - Stable chain identifier.
   * @returns The registered adapter.
   * @throws {Error} If the chain has not been registered.
   *
   * @remarks
   * The registry stores adapters behind a type-erased map. Supplying
   * `TContext` is a caller-side assertion; use the context type associated
   * with the adapter registered for this chain.
   */
  get<TContext = unknown>(chain: string): ChainAdapter<TContext> {
    const adapter = this.#adapters.get(chain);
    if (!adapter) {
      throw new Error("No chain adapter is registered for " + chain);
    }
    return adapter as ChainAdapter<TContext>;
  }

  /**
   * Retrieve an adapter only when it declares support for the requested network.
   *
   * @typeParam TContext - Expected adapter context type.
   * @param chain - Stable chain identifier.
   * @param network - Network identifier to validate.
   * @returns The adapter registered for the chain.
   * @throws {Error} If the chain is unknown or the network is unsupported.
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

  /**
   * Return a frozen snapshot of registered chain/network support.
   *
   * @returns An immutable array containing each chain and its supported networks.
   */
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

/**
 * Default process-wide adapter registry used by the root package and facade.
 *
 * Importing the root package or `@majikah/majik-notary/chains` registers the
 * built-in Solana adapter in this registry.
 */
export const chainAdapterRegistry = new ChainAdapterRegistry();

/**
 * Register an adapter in the default process-wide registry.
 *
 * @typeParam TContext - Adapter-specific context type.
 * @param adapter - Adapter implementation to register.
 * @returns The same adapter for convenient composition.
 * @throws {TypeError} For invalid adapter metadata.
 * @throws {Error} If its chain identifier is already registered.
 */
export function registerChainAdapter<TContext>(
  adapter: ChainAdapter<TContext>,
): ChainAdapter<TContext> {
  chainAdapterRegistry.register(adapter);
  return adapter;
}

/**
 * List the chain/network support declared by the default registry.
 *
 * @returns A frozen snapshot of the registered adapter metadata.
 */
export function listChainAdapters(): readonly ChainNetworkSupport[] {
  return chainAdapterRegistry.list();
}
