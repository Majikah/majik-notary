# Majik Notary


[![Developed by Zelijah](https://img.shields.io/badge/Developed%20by-Zelijah-red?logo=github&logoColor=white&style=for-the-badge)](https://thezelijah.world) ![GitHub Sponsors](https://img.shields.io/github/sponsors/jedlsf?style=for-the-badge&label=Sponsors&link=https%3A%2F%2Fgithub.com%2Fsponsors%2Fjedlsf)

![npm](https://img.shields.io/npm/v/@majikah/majik-notary) ![npm downloads](https://img.shields.io/npm/dm/@majikah/majik-notary) [![Socket Badge](https://badge.socket.dev/npm/package/@majikah/majik-notary)](https://badge.socket.dev/npm/package/@majikah/majik-notary) [![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0) ![TypeScript](https://img.shields.io/badge/TypeScript-Ready-blue)

[![IANA MJKMSG](https://img.shields.io/badge/IANA-vnd.majikah.mjksig-green?style=for-the-badge)](https://www.iana.org/assignments/media-types/application/vnd.majikah.mjksig)

> Chain-neutral blockchain notarization for sealed Majik Signature files, with versioned memo protocols and pluggable chain adapters.




[![Majik Notary](https://github.com/user-attachments/assets/e7583028-4aa3-4bf6-a3d5-8ac3bbfe8a9f)](https://majikah.solutions/articles/majik-notary-explained)


Majik Notary anchors algorithm-tagged seal digests from files sealed with [@majikah/majik-signature](https://www.npmjs.com/package/@majikah/majik-signature). Its core is chain-neutral: registered adapters submit commitments to a ledger and independently retrieve and verify them. Solana is the first built-in adapter.

Majik Signature remains responsible for file signing, seal creation, and cryptographic verification. Notary verifies the seal before anchoring, creates a canonical memo, delegates the transaction to the selected adapter, and embeds the resulting chain receipt in the file envelope. **File contents are never uploaded or sent to a chain RPC by this library.**

[![Click here for the full API reference](https://img.shields.io/badge/Click_here_for_the_full_API_reference-EA7F05?style=for-the-badge)](./API_REFERENCE.md)

---

## Capabilities

- Chain-neutral notarization and verification through a typed adapter contract.
- Built-in Solana Devnet and Mainnet Beta support.
- Algorithm-tagged memo V2, with explicit V1 compatibility for historical evidence.
- Versioned anchor receipts with one-way V1-to-V2 normalization.
- Adapter registry with chain/network validation and duplicate-registration protection.
- External Solana transaction co-signing utilities.
- No Notary-hosted file storage, file-content upload, or private-key custody.

## Installation

```bash
npm install @majikah/majik-notary
```

Use Node.js 22.12 or newer. The package is designed for TypeScript and ESM consumers.

## Quick start

The file must already be signed and sealed by Majik Signature. Supply the chain, network, and adapter context explicitly:

```ts
import {
  MajikNotary,
  createRpcClientByNetwork,
} from "@majikah/majik-notary";

// The caller owns and supplies the fee-payer signer.
const rpc = createRpcClientByNetwork("devnet");

const { blob: notarizedFile, anchor } = await MajikNotary.notarize(
  sealedFile,
  {
    chain: "solana",
    network: "devnet",
    context: {
      rpc,
      feePayerSigner,
    },
    pollIntervalMs: 1_000,
    timeoutMs: 30_000,
  },
);
```

The returned `notarizedFile` contains the canonical V2 anchor receipt. The receipt records the chain, network, algorithm-tagged digest, exact memo, transaction identifier, inclusion metadata, and confirmation state.

### Verify an anchor

Retrieve the receipt from the notarized file through Majik Signature, then verify it against the selected chain adapter:

```ts
import { MajikSignature } from "@majikah/majik-signature";

const anchors = await MajikSignature.getChainAnchors(notarizedFile);

const result = await MajikNotary.verifyOnChain(
  anchors[0],
  { rpc },
);

if (!result.valid) {
  throw new Error(result.reason ?? "Anchor verification failed");
}
```

For Solana, verification accepts either `{ rpc }` or the historical raw RPC client form. For custom adapters, pass the context expected by that adapter. The context must connect to the same network recorded in the receipt.

### Configure Mainnet Beta

Mainnet RPC endpoints are intentionally not hard-coded. Choose a trusted provider and configure it explicitly:

```ts
import { createRpcClient } from "@majikah/majik-notary";

const mainnetRpc = createRpcClient(process.env.SOLANA_MAINNET_RPC_URL!);

const result = await MajikNotary.notarize(sealedFile, {
  chain: "solana",
  network: "mainnet-beta",
  context: {
    rpc: mainnetRpc,
    feePayerSigner,
  },
});
```

Do not use the example environment variable as a substitute for validating the endpoint and its network.

## Chain adapters

The Notary core owns seal verification, memo/digest validation, receipt normalization, and Majik Signature envelope registration. A chain adapter owns chain-native transaction submission, retrieval, exact commitment comparison, and finality checks.

The built-in Solana adapter is registered automatically when the package root or `@majikah/majik-notary/chains` entry point is imported. Additional adapters can be implemented by an application or a separate package and registered during startup:

```ts
import {
  MajikNotary,
  type ChainAdapter,
} from "@majikah/majik-notary";

interface MyChainContext {
  client: MyChainClient;
  signer: MyChainSigner;
}

const myChainAdapter: ChainAdapter<MyChainContext> = {
  chain: "my-chain",
  networks: ["testnet", "mainnet"],

  async submitAnchor({ memo, network, context, timeoutMs }) {
    // Use the chain SDK to submit the exact memo and await confirmation.
    const transaction = await submitMyChainMemo({
      client: context.client,
      signer: context.signer,
      network,
      memo,
      timeoutMs,
    });

    return {
      txSignature: transaction.id,
      inclusionHeight: transaction.height,
      blockTime: transaction.blockTime,
      status: transaction.finalized ? "finalized" : "confirmed",
    };
  },

  async verifyAnchor({ anchor, expectedMemo, context }) {
    // Retrieve the transaction from the selected network.
    const transaction = await getMyChainTransaction(
      context.client,
      anchor.txSignature,
    );

    if (!transaction || transaction.memo !== expectedMemo) {
      return { valid: false, reason: "Committed memo does not match" };
    }

    // Also validate execution success and the chain's finality/reorg policy.
    return { valid: await isMyChainTransactionFinal(transaction) };
  },
};

MajikNotary.registerChainAdapter(myChainAdapter);
```

The chain SDK functions in this example are application-defined placeholders, not exports from Majik Notary. A production adapter must validate the selected network, retrieve data from the canonical transaction, compare the exact committed memo value, and fail closed for failed execution, malformed identifiers, unavailable history, or insufficient finality. Registering an adapter does not audit or endorse its implementation.

See [API_REFERENCE.md](API_REFERENCE.md#chain-adapters) for the complete contract and [SECURITY.md](SECURITY.md) for the adapter trust requirements.

## Protocol and receipt versions

Receipt schemas and memo wire formats are versioned independently.

| Surface | Current behavior |
| --- | --- |
| Anchor receipt | V2 is emitted for new notarizations; historical V1 is normalized on read |
| Memo protocol | V2 is emitted for new transactions; V1 remains readable and verifiable |
| Chain adapters | Independently registered by chain identifier and supported network |

### Memo V2

New transactions use an algorithm-tagged memo:

```text
majik-notary-v-2:{namespaced-algorithm-id}:{lowercase-hex-digest}
```

For SHA-256, the memo contains the algorithm identifier `hash:sha-256` followed by a 64-character lowercase hexadecimal digest. The algorithm is explicit; it is never inferred from digest length. Parsing delegates algorithm and digest-size checks to Majik Signature's `MajikHash` registry.

The current `buildMemo()` helper emits V2. Prefer an algorithm-tagged `HashEntry` or `MajikHash`. A bare 128-character hexadecimal string is retained only as a compatibility input and is interpreted as SHA3-512.

### Historical Memo V1

V1 uses the immutable SHA3-512-only format:

```text
majik-notary-v-1:{128-character SHA3-512 digest}
```

V1 transactions remain verifiable. Their exact committed memo bytes and transaction identifiers are preserved during receipt normalization; migration does not submit a new transaction or rewrite historical evidence. Use `buildMemoV1()` only when an integration explicitly needs to create a legacy memo.

Unknown future receipt or memo versions fail closed until an explicit parser and validation path is implemented.

## Solana transaction co-signing

The Solana utilities can prepare an unsigned memo transaction for external required signers. Each additional signer signs the exact compiled transaction message; Majik Notary verifies those Ed25519 signatures before the fee payer signs last.

The core flow is:

1. Build a draft with `buildRegisterTransaction(..., { additionalRequiredSigners })`.
2. Distribute `messageBytes` and collect a signature from each declared signer.
3. Call `completeRegisterTransaction()` with the unchanged draft, signatures, and fee payer.
4. Submit the returned `BuiltTransaction` using `submitTransaction()`.

The draft's blockhash, fee payer, message bytes, instructions, and signer set must remain unchanged. See the [Solana API reference](API_REFERENCE.md#solana-transaction-utilities).

## Architecture

```text
src/
  index.ts
  majik-notary.ts
  protocol/
    v1/                 Historical memo reader and receipt migration
    v2/                 Current memo writer and receipt normalizer
    verify-memo.ts      Version-aware memo-to-digest validation
  chains/
    types.ts            ChainAdapter and request/result contracts
    registry.ts         Adapter registration and network lookup
    solana/
      adapter.ts        Built-in Solana ChainAdapter
      index.ts          Solana RPC and transaction utilities
```

Protocol versions, receipt versions, and chain adapters are separate extension points. The current Majik Signature V2 receipt still uses its historical `slot` property to store the adapter's generic `inclusionHeight` for compatibility. Treat it as an inclusion height, not as a field exclusive to Solana.

## Documentation

- [API Reference](API_REFERENCE.md) — public exports, types, classes, methods, protocol helpers, and Solana utilities.
- [Security Policy](SECURITY.md) — trust boundaries, adapter requirements, disclosure model, and reporting.
- [License](LICENSE) — Apache-2.0.

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
```

The deterministic test suite does not require RPC credentials. Solana Devnet integration tests are enabled when `VITE_HELIUS_API_KEY` is set; otherwise that integration suite is skipped.

## Contributing

Contributions to protocol compatibility, chain adapters, documentation, and tests are welcome. Before proposing a new adapter, document its chain/network identifiers, transaction lookup strategy, exact memo extraction, finality policy, and trust assumptions.

---

## License

[Apache-2.0](LICENSE) — free for personal and commercial use.

---

## Author

Developed by **Josef Elijah Fabian (Zelijah)** | [Majikah Solutions OPC](https://majikah.solutions/about)

**Developer**: [Josef Elijah Fabian](https://github.com/jedlsf)
**GitHub**: [https://github.com/Majikah](https://github.com/Majikah)
**Project Repository**: [https://github.com/Majikah/majik-notary](https://github.com/Majikah/majik-notary)

---

## Contact

- **Business Email**: [business@majikah.solutions](mailto:business@majikah.solutions)
- **Official Website**: [https://www.thezelijah.world](https://www.thezelijah.world)
- **Majikah Ecosystem**: [https://majikah.solutions](https://majikah.solutions)


