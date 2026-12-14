# API Reference

This document describes the public TypeScript API exposed by `@majikah/majik-notary`. It is maintained with the source code; the JSDoc comments in `src/` are the inline reference for editors and generated declaration consumers.

> [!IMPORTANT]
> **Early Access:** APIs remain subject to change before the first stable release. The API surface is TypeScript-first and uses ESM package exports.

## Contents

- [Requirements and installation](#requirements-and-installation)
- [Package entry points](#package-entry-points)
- [Core facade](#core-facade)
- [Chain adapters](#chain-adapters)
- [Adapter registry](#adapter-registry)
- [Protocol APIs](#protocol-apis)
- [Solana transaction utilities](#solana-transaction-utilities)
- [Receipt semantics and compatibility](#receipt-semantics-and-compatibility)
- [Error handling](#error-handling)

## Requirements and installation

Use Node.js 22.12 or newer.

```bash
npm install @majikah/majik-notary
```

The package depends on `@majikah/majik-signature` for seal verification, algorithm-tagged digests, receipt types, and envelope registration. It depends on `@solana/kit` and `@solana/spl-memo` for the built-in Solana implementation.

## Package entry points

| Import | Purpose |
| --- | --- |
| `@majikah/majik-notary` | Main package entry point, facade, protocol helpers, registry, and built-in Solana exports |
| `@majikah/majik-notary/protocol` | Version detection, memo parsing, and receipt normalization |
| `@majikah/majik-notary/protocol/v1` | Historical V1 memo construction/parsing and receipt migration |
| `@majikah/majik-notary/protocol/v2` | Current V2 memo construction/parsing and receipt validation |
| `@majikah/majik-notary/chains` | Chain contracts and default adapter registry; registers built-in Solana |
| `@majikah/majik-notary/chains/solana` | Solana RPC, transaction, confirmation, and memo utilities |
| `@majikah/majik-notary/chains/solana/adapter` | Built-in Solana `ChainAdapter` and context types |

The root import and the `/chains` subpath both register the built-in Solana adapter with the default registry. The Solana utility subpath is intentionally lower-level and does not itself serve as the chain registry entry point.

## Core facade

### `MajikNotary`

Static facade for anchoring and verifying already-signed, sealed Majik Signature files.

#### `MajikNotary.notarize(file, options)`

Preferred chain-neutral API:

```ts
static notarize<TContext>(
  file: Blob,
  options: ChainNotarizeOptions<TContext>,
): Promise<{ blob: Blob; anchor: ChainAnchorV2 }>;
```

The operation:

1. Resolves the adapter registered for `options.chain` and verifies that it declares `options.network`.
2. Verifies the file seal through Majik Signature.
3. Checks that the file is eligible for chain anchoring.
4. Obtains the algorithm-tagged seal digest and builds the current memo V2.
5. Calls the adapter's `submitAnchor()` method.
6. Validates the returned transaction metadata, normalizes a V2 receipt, and embeds it through Majik Signature.

**Options:**

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `chain` | `string` | Required | Registered chain identifier, such as `solana` |
| `network` | `string` | Required | Network declared by the selected adapter |
| `context` | `TContext` | Required | Adapter-specific client/signer configuration |
| `pollIntervalMs` | `number` | `1000` | Requested confirmation polling interval |
| `timeoutMs` | `number` | `30000` | Requested confirmation timeout |

**Returns:** An object containing the updated `blob` and canonical V2 `anchor`.

**Throws:** When the seal is invalid, the file is ineligible, the chain/network is not registered, adapter submission fails, or the adapter returns invalid/unconfirmed metadata.

Example using Solana:

```ts
import {
  MajikNotary,
  createRpcClientByNetwork,
} from "@majikah/majik-notary";

const rpc = createRpcClientByNetwork("devnet");

const { blob: notarizedFile, anchor } = await MajikNotary.notarize(
  sealedFile,
  {
    chain: "solana",
    network: "devnet",
    context: { rpc, feePayerSigner },
  },
);
```

#### `MajikNotary.notarize(file, feePayerSigner, rpc, options)`

Deprecated compatibility overload for earlier Solana-only integrations:

```ts
static notarize(
  file: Blob,
  feePayerSigner: KeyPairSigner,
  rpc: Rpc<SolanaRpcApi>,
  options: LegacySolanaNotarizeOptions,
): Promise<{ blob: Blob; anchor: ChainAnchorV2 }>;
```

Use the chain-neutral options-object overload for new code. The compatibility overload delegates to the Solana adapter.

#### `MajikNotary.notarizeWithChain(file, options)`

Explicitly named equivalent of the chain-neutral options-object overload. It accepts the same `ChainNotarizeOptions<TContext>` and returns the updated file plus a V2 receipt.

#### `MajikNotary.verifyOnChain(anchor, context)`

```ts
static verifyOnChain(
  anchor: NotaryAnchor,
  context: unknown,
): Promise<{ valid: boolean; reason?: string }>;
```

Normalizes a supported V1 or V2 receipt, verifies the embedded memo/digest relationship, resolves the adapter using the receipt's `chain` and `network`, and delegates transaction retrieval and finality verification to that adapter.

For Solana, pass either `{ rpc }` or the legacy raw `Rpc<SolanaRpcApi>` object. For another adapter, pass the context required by its implementation.

A `valid: false` result represents invalid receipt data, an unsupported adapter/network, a missing transaction, a memo mismatch, or an unconfirmed/failed transaction. Adapter/provider errors may reject the promise and should be handled by the caller. The embedded receipt status is not trusted as proof of live confirmation.

#### Memo helpers

| Method | Behavior |
| --- | --- |
| `MajikNotary.buildMemo(input)` | Builds the current V2 memo |
| `MajikNotary.buildMemoV2(input)` | Explicit V2 builder |
| `MajikNotary.buildMemoV1(input)` | Historical SHA3-512-only V1 builder |

The accepted input is `string | HashEntry | MajikHash`. Prefer an algorithm-tagged `HashEntry` or `MajikHash`. A bare 128-character hexadecimal string is retained for compatibility and interpreted as SHA3-512.

#### Receipt helpers

| Method | Signature | Behavior |
| --- | --- | --- |
| `getAnchorVersion` | `(anchor: unknown): 1 | 2` | Detects a supported schema version without normalization |
| `normalizeAnchor` | `(anchor: unknown): ChainAnchorV2` | Validates and converts one supported receipt to V2 |
| `normalizeAnchors` | `(anchors: readonly unknown[]): ChainAnchorV2[]` | Normalizes a collection in input order |
| `registerChainAdapter` | `(adapter: ChainAdapter<TContext>): ChainAdapter<TContext>` | Registers an adapter in the default registry |
| `listChainAdapters` | `() : readonly ChainNetworkSupport[]` | Lists registered chain/network metadata |

## Chain adapters

### `ChainAdapter<TContext>`

The extension contract for chain-specific implementations:

```ts
interface ChainAdapter<TContext = unknown> {
  readonly chain: string;
  readonly networks: readonly string[];

  submitAnchor(
    request: ChainAnchorRequest<TContext>,
  ): Promise<ChainAnchorSubmission>;

  verifyAnchor(
    request: ChainVerificationRequest<TContext>,
  ): Promise<ChainVerificationResult>;
}
```

A chain identifier must be lowercase and match:

```text
^[a-z0-9][a-z0-9._-]*$
```

The adapter must declare at least one unique, non-empty network identifier. The registry rejects duplicate chain registrations.

### Submission request and result

`ChainAnchorRequest<TContext>` includes:

- `chain` and `network`: the selected chain and network identifiers;
- `digest`: algorithm-tagged `HashEntry` from Majik Signature;
- `memo`: exact canonical Notary V2 memo string to submit;
- `context`: adapter-specific RPC/client/signer context;
- `pollIntervalMs` and `timeoutMs`: confirmation policy requested by the caller.

`ChainAnchorSubmission` returns:

| Property | Type | Description |
| --- | --- | --- |
| `txSignature` | `string` | Chain-native transaction identifier; stored in receipt `txSignature` |
| `inclusionHeight` | `number \| null` | Block, slot, or equivalent ledger inclusion height |
| `blockTime` | `number | null` | Unix timestamp in seconds, when available |
| `status` | `ChainConfirmationStatus` | `pending`, `confirmed`, `finalized`, or `failed` |
| `confirmedAt` | `string \| null` (optional) | ISO 8601 timestamp at which confirmation was observed |

The core embeds a receipt only when `status` is `confirmed` or `finalized`. A custom adapter should wait for its required confirmation policy before resolving `submitAnchor()`.

### Verification request and result

`ChainVerificationRequest<TContext>` includes the canonical V2 `anchor`, the exact `expectedMemo` validated by the core, and adapter-specific `context`.

`ChainVerificationResult` contains:

- `valid`: whether the canonical transaction and committed value satisfy adapter checks;
- `reason`: optional human-readable reason when verification fails.

Adapters must retrieve the canonical transaction, verify transaction identity and execution success, compare the committed memo/data byte-for-byte with `expectedMemo`, and apply the chain's finality and reorganization rules. Never return `valid: true` merely because the receipt is structurally valid.

### Solana context

`SolanaChainContext` is:

```ts
interface SolanaChainContext {
  readonly rpc: Rpc<SolanaRpcApi>;
  readonly feePayerSigner?: KeyPairSigner;
}
```

The signer is required for notarization and optional for verification.

`SolanaChainContextInput` additionally accepts a raw `Rpc<SolanaRpcApi>` object for compatibility. The built-in adapter advertises `devnet` and `mainnet-beta`.

## Adapter registry

### `ChainAdapterRegistry`

A registry instance supports:

| Method | Description |
| --- | --- |
| `register(adapter)` | Validates and registers an adapter; returns the registry |
| `has(chain)` | Checks whether a chain is registered |
| `get(chain)` | Retrieves an adapter by chain identifier |
| `resolve(chain, network)` | Retrieves an adapter only if it declares the network |
| `list()` | Returns a frozen snapshot of chain/network support |

`register()` freezes a shallow copy of the adapter and a copy of the network array. It does not freeze adapter-owned clients or internal state. Register adapters during application startup and avoid mutating them later.

The package-level default registry is exported as `chainAdapterRegistry`. Convenience functions `registerChainAdapter()` and `listChainAdapters()` operate on that instance.

**Type note:** The registry stores adapters in a type-erased map. The generic parameter on `get<TContext>()` and `resolve<TContext>()` is a caller-side assertion; the application must use the context type belonging to the registered adapter.

## Protocol APIs

Receipt and memo versions are independent. The current root helpers read both supported versions and write V2 by default.

### Current protocol facade

Import from `@majikah/majik-notary/protocol` or the package root.

| Export | Description |
| --- | --- |
| `LATEST_NOTARY_ANCHOR_VERSION` | Current receipt schema version (`2`) |
| `LATEST_NOTARY_MEMO_VERSION` | Current memo wire version (`2`) |
| `NOTARY_MEMO_V1_PROTOCOL_VERSION` | Explicit historical V1 version constant |
| `buildMemo`, `buildMemoV2` | Build current V2 memo |
| `parseMemoV2` | Parse a V2 memo |
| `parseMemo` | Parse V2 first, then historical V1 |
| `extractSealHash` | Extract the lowercase digest from either supported memo |
| `normalizeV2Anchor` | Validate a V2 receipt |
| `normalizeAnchor`, `normalizeAnchors` | Normalize V1/V2 receipts to V2 |
| `getNotaryAnchorVersion` | Detect V1 or V2 receipt schema |
| `migrateV1AnchorToV2` | One-way legacy receipt migration |

The public types include `NotaryAnchorInput`, `CanonicalNotaryAnchor`, `ParsedNotaryMemo`, `NotaryMemoDigestInput`, and `ParsedNotaryMemoV2`.

### Memo wire formats

V1 is the immutable historical SHA3-512 format:

```text
majik-notary-v-1:{128-character SHA3-512 digest}
```

V2 includes a namespaced algorithm identifier:

```text
majik-notary-v-2:{namespaced-algorithm-id}:{lowercase-hex-digest}
```

The V2 parser validates the algorithm and digest length through Majik Signature's `MajikHash` registry. Unknown algorithms and non-canonical hexadecimal values are rejected. Do not infer the algorithm from digest length.

### Version-specific subpaths

- `@majikah/majik-notary/protocol/v1` exposes `buildMemoV1`, `parseMemoV1`, `extractSealHash`, and `migrateV1AnchorToV2`. Its `buildMemo` and `NOTARY_MEMO_PROTOCOL_VERSION` names are explicitly V1.
- `@majikah/majik-notary/protocol/v2` exposes `buildMemoV2`, `parseMemoV2`, and `normalizeV2Anchor`. Its `buildMemo` and `NOTARY_MEMO_PROTOCOL_VERSION` names are explicitly V2.

A V2 receipt may legitimately contain a V1 memo. Migration preserves the original memo bytes and transaction identifier; it does not create a new on-chain transaction.

## Solana transaction utilities

Import these helpers from `@majikah/majik-notary/chains/solana` or the package root.

### RPC helpers

| Export | Signature | Description |
| --- | --- | --- |
| `DEFAULT_DEVNET_RPC_URL` | `string` | Default public Devnet RPC endpoint |
| `DEFAULT_RPC_URLS` | `RpcUrlMap` | Devnet default and intentionally empty Mainnet endpoint |
| `buildRpcUrlMap` | `(urls?: Partial<RpcUrlMap>): RpcUrlMap` | Creates a frozen endpoint map |
| `createRpcClientByNetwork` | `(network, rpcUrls?): Rpc<SolanaRpcApi>` | Creates a client for a configured supported cluster |
| `createRpcClient` | `(rpcUrl?): Rpc<SolanaRpcApi>` | Creates a client for an explicit URL; defaults to Devnet |
| `toKitSignature` | `(txSignature): Signature` | Converts a receipt signature to the branded Kit type |
| `isSolanaNetwork` | `(value: string): value is NotaryNetwork` | Type guard for supported cluster names |

`RpcUrlMap` maps `devnet` and `mainnet-beta` to endpoint URLs. Mainnet is deliberately unset by default. The caller must ensure that the RPC endpoint matches the network value stored in the receipt.

### Transaction creation and submission

- `buildRegisterTransaction(memo, feePayerSigner, rpc)` creates and signs a private one-signer memo transaction and returns `BuiltTransaction`.
- `buildRegisterTransaction(memo, feePayerSigner, rpc, { additionalRequiredSigners })` creates a `RegisterTransactionDraft` without signing with the fee payer.
- `completeRegisterTransaction(draft, externalSignatures, feePayerSigner)` validates every external Ed25519 signature over the exact draft message, attaches them, and signs the fee-payer slot last.
- `submitTransaction(built, rpc)` broadcasts a fully signed transaction and returns its precomputed signature.

Important associated types:

- `BuiltTransaction`: signed wire transaction and transaction signature.
- `BuildRegisterTransactionOptions`: additional required signer addresses.
- `RegisterTransactionDraft`: compiled unsigned transaction, exact message bytes, fee-payer address, signer list, blockhash, and last valid block height.
- `ExternalTransactionSignature`: signer address and 64-byte Ed25519 signature.
- `ConfirmationStatus`: current status and optional inclusion slot/block time.

### Confirmation and memo lookup

- `pollConfirmation(txSignature, rpc)` performs one status lookup; it does not poll or wait internally.
- `fetchOnChainMemo(txSignature, rpc)` retrieves the transaction using raw JSON encoding, identifies the canonical SPL Memo Program instruction, decodes its data as strict UTF-8, and returns the memo string or `null`.

## Receipt semantics and compatibility

The current receipt type is Majik Signature's `ChainAnchorV2`. Its relevant fields include:

- `version: 2`;
- `chain` and `network`;
- algorithm-tagged `digest`;
- exact `memo`;
- chain-native `txSignature`;
- legacy numeric `slot`;
- `blockTime`, `confirmedAt`, and `status`.

**Inclusion-height compatibility:** the adapter contract uses the neutral field `inclusionHeight`, but Majik Signature V2 still names its serialized number `slot`. Majik Notary maps the adapter value into `slot`. For EVM or another non-Solana network, that number represents the corresponding block/ledger height. This is a known receipt-schema compatibility compromise, not an indication that other chains have already been implemented.

Receipt migration is one-way at the public normalization layer. V1 anchor payload fields are flattened into V2, the SHA3-512 digest is canonicalized, and the original memo and transaction identifier are preserved.

## Error handling

- Validate user input and adapter configuration before beginning a transaction.
- Treat rejected adapter submissions as transaction failures; do not assume that a missing response means no transaction was broadcast.
- When a submission times out, independently inspect the chain before retrying to avoid duplicate anchors.
- Handle `valid: false` results and adapter/provider exceptions separately.
- Do not trust receipt metadata without retrieving the canonical transaction.
- Apply chain-appropriate finality rules; `confirmed` and `finalized` are adapter-defined states.

See [SECURITY.md](SECURITY.md) for the security model and adapter requirements.
