# Majik Notary

> Blockchain notarization and proof-of-existence for sealed Majik Signature files.

[![Developed by Zelijah](https://img.shields.io/badge/Developed%20by-Zelijah-red?logo=github&logoColor=white)](https://thezelijah.world) ![npm](https://img.shields.io/npm/v/@majikah/majik-notary) ![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)

---

> [!IMPORTANT]
> **Early Access**
>
> Majik Notary is under active development. Its public APIs and end-user workflows have not yet been officially released.

Majik Notary anchors the algorithm-tagged seal digest of a file sealed with [@majikah/majik-signature](https://www.npmjs.com/package/@majikah/majik-signature). The current blockchain adapter uses Solana and the SPL Memo Program.

Majik Signature remains responsible for signing, sealing, and verifying files. Majik Notary submits a deterministic digest memo to Solana and embeds the resulting V2 anchor receipt after confirmation. It does not upload file contents.

## Features

- Majik Signature V2 chain-anchor integration
- Algorithm-tagged seal digest handling
- Independent on-chain memo and transaction-status verification
- Compatibility with historical Notary V1 SHA3-512 memo transactions and V1 anchor records
- Solana Devnet and Mainnet Beta support
- Private fee-payer and optional external transaction co-signing workflows
- No file-content upload

## Installation

```bash
npm install @majikah/majik-notary
```

## Architecture

```mermaid
flowchart TD
    A[File] --> B["Majik Signature V2"]
    B -->|Verified seal digest| C[Majik Notary]
    C --> D["Canonical Memo"]
    D --> E["Solana Memo Program"]
    E --> F["Confirmed transaction"]
    F --> G["V2 chain anchor embedded in file"]
```

Majik Notary currently implements Solana. The package boundary is designed to accommodate other chain adapters, but additional networks are not implied by the current implementation.

## How notarization works

1. The application supplies an already-signed and sealed file.
2. Notary recomputes and verifies the seal before spending a transaction fee.
3. Notary obtains the algorithm-tagged digest from Signature V2.
4. The Signature SDK builds the canonical Notary memo.
5. Notary submits the memo transaction and waits for confirmation.
6. The confirmed transaction receipt is embedded as a V2 chain anchor.

Only the seal digest and memo-domain prefix are written on-chain. File bytes are not sent to the blockchain RPC.

## Notarize a file

The network must be stated explicitly and must match the supplied RPC endpoint.

```ts
import {
  MajikNotary,
  createRpcClientByNetwork,
} from "@majikah/majik-notary";

const rpc = createRpcClientByNetwork("devnet");

const { blob: notarizedFile, anchor } = await MajikNotary.notarize(
  sealedFile,
  feePayerSigner,
  rpc,
  {
    network: "devnet",
    pollIntervalMs: 1_000,
    timeoutMs: 30_000,
  },
);

// anchor is a ChainAnchorV2 record.
// notarizedFile contains the embedded chain-anchor receipt.
```

Mainnet requires an explicitly configured RPC endpoint:

```ts
import { createRpcClient } from "@majikah/majik-notary";

const mainnetRpc = createRpcClient("https://your-mainnet-rpc.example");
```

Use `network: "mainnet-beta"` when notarizing through that endpoint.

## V2 seal digests and the memo compatibility contract

Majik Signature V2 exposes seal metadata as an algorithm-tagged hash:

```ts
import { MajikSignature } from "@majikah/majik-signature";

const sealInfo = await MajikSignature.getSealInfo(sealedFile);
if (!sealInfo) throw new Error("File is not sealed");

const memo = MajikNotary.buildMemo(sealInfo.hash);
```

The currently deployed on-chain memo remains the historical V1 format:

```text
majik-notary-v-1:{128-character SHA3-512 digest}
```

This is intentional: existing Solana transactions remain verifiable. The current memo contract accepts SHA3-512 only. A V2 envelope using another seal-digest algorithm is rejected rather than silently reinterpreted or anchored under an ambiguous memo. Supporting other algorithms on-chain requires a separately versioned Notary memo protocol.

## Verify an anchor

Verification does not trust the embedded status or memo by themselves. Notary:

- checks that the anchor targets Solana;
- validates the recorded digest against the expected canonical memo;
- fetches the transaction from the supplied RPC;
- requires an instruction owned by the SPL Memo Program and compares its decoded memo bytes;
- queries transaction status with historical lookup enabled and requires a confirmed or finalized result.

```ts
const anchors = await MajikSignature.getChainAnchors(notarizedFile);
const result = await MajikNotary.verifyOnChain(anchors[0], rpc);

if (!result.valid) {
  throw new Error(result.reason ?? "Anchor verification failed");
}
```

The supplied RPC must point to the network recorded in the anchor. For long-term independent verification, use an RPC provider that retains historical transaction data.

Historical V1 anchor objects remain accepted by `verifyOnChain()`. New notarizations create V2 anchors.

## Building a memo

The canonical memo implementation belongs to Majik Signature:

```ts
const memo = MajikNotary.buildMemo(sealInfo.hash);
```

Pass the algorithm-tagged digest whenever available. The Signature SDK validates the algorithm and digest format and preserves the canonical lowercase hexadecimal representation.

## Security model

Majik Notary does not sign or verify the file's signer records; those operations belong to Majik Signature. Notary verifies the file seal commitment before anchoring, but applications must still verify the file's signatures and signer trust independently.

Notary does not persist files, file contents, or private keys. The fee-payer signer is supplied by the caller and signs the Solana transaction through the Solana SDK. The caller is responsible for securing that signer and selecting the correct RPC network.

See [SECURITY.md](SECURITY.md) for the package-specific security policy.

## Relationship with Majik Signature

| Component | Responsibility |
| --- | --- |
| `@majikah/majik-signature` | Signs, seals, verifies, and stores V2 anchor receipts in the file envelope |
| `@majikah/majik-notary` | Submits and verifies external blockchain transactions |
| Solana | Current chain used for public anchoring |
| Application | Supplies signer, RPC endpoint, network, and signer-trust decisions |

## Development

```bash
npm ci
npm run typecheck
npm test
npm run build
```

The deterministic unit tests run without an RPC credential. Solana Devnet integration tests are enabled when `VITE_HELIUS_API_KEY` is set; otherwise that integration suite is skipped.

## License

[Apache-2.0](LICENSE) — free for personal and commercial use.

## Author

Developed by **Josef Elijah Fabian (Zelijah)** | [Majikah Solutions OPC](https://majikah.solutions/about)

- GitHub: [Majikah](https://github.com/Majikah)
- Repository: [Majikah/majik-notary](https://github.com/Majikah/majik-notary)
- Business email: [business@majikah.solutions](mailto:business@majikah.solutions)
