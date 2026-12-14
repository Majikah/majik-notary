/** Chain-neutral adapter contracts and registry. */
export * from "./types.js";
export * from "./registry.js";

import { chainAdapterRegistry } from "./registry.js";
import { solanaChainAdapter } from "./solana/adapter.js";

/** Register the built-in Solana adapter for root and chains-subpath imports. */
if (!chainAdapterRegistry.has(solanaChainAdapter.chain)) {
  chainAdapterRegistry.register(solanaChainAdapter);
}
