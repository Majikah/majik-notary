# Majik Notary

> Versioned blockchain notarization and proof-of-existence for sealed Majik Signature files.

[![Developed by Zelijah](https://img.shields.io/badge/Developed%20by-Zelijah-red?logo=github&logoColor=white)](https://thezelijah.world) ![npm](https://img.shields.io/npm/v/@majikah/majik-notary) ![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)

---

> [!IMPORTANT]
> **Early Access**
>
> Majik Notary is under active development. Its public APIs and end-user workflows have not yet been officially released.

Majik Notary anchors algorithm-tagged seal digests from files sealed with [@majikah/majik-signature](https://www.npmjs.com/package/@majikah/majik-signature). The current chain adapter is Solana and the deployed memo wire format is Notary Protocol V1.

Majik Signature remains responsible for signing, sealing, and verifying files. Majik Notary submits a digest memo to the selected chain and embeds a confirmed V2 chain-anchor receipt. It never uploads file contents.

## Design principles

- **Version every protocol boundary.** Anchor receipt schemas, on-chain memo formats, and chain adapters are versioned independently. A receipt version must not be mistaken for a memo version or a chain SDK version.
- **Read old data; write the newest data.** Historical Notary V1 receipts are accepted and normalized to the current V2 ChainAnchorV2 shape. New notarizations always produce V2 receipts.
- **Never rewrite committed evidence.** A migrated receipt preserves the exact memo bytes and transaction signature already committed on-chain. Normalization changes the metadata representation only.
- **Delegate cryptographic agility.** V2 digest parsing uses MajikHash and the algorithms registered by Majik Signature. A chain memo protocol may support a narrower algorithm set until that protocol is explicitly upgraded.
- **Keep chain implementations isolated.** Solana-specific RPC, transaction, and program logic lives under src/chains/solana.

## Features

- Majik Signature V2 chain-anchor integration
- Algorithm-tagged digest normalization through Majik Signature's hash registry
- Versioned receipt schemas with V1-to-V2 migration
- Independent on-chain memo and transaction-status verification
- Compatibility with historical Notary V1 SHA3-512 memo transactions and V1 anchor records
- Solana Devnet and Mainnet Beta support
- Private fee-payer and optional external transaction co-signing workflows
- No file-content upload

## Installation

    npm install @majikah/majik-notary

## Architecture

    src/
      index.ts                    Stable package entry point
      majik-notary.ts              Public facade; always emits current receipts
      protocol/
        index.ts                   Version detection and normalization facade
        v1/
          anchor.ts                Historical receipt reader and V1 -> V2 migration
          memo.ts                  Immutable on-chain memo protocol V1
        v2/
          anchor.ts                Current algorithm-agile receipt validation
      chains/
        solana/
          constants.ts             Solana-specific chain and program constants
          index.ts                 RPC, transaction, and confirmation adapter
      core/
        constants.ts               Compatibility re-export
        memo.ts                    Compatibility re-export
        solana.ts                  Compatibility re-export

Anchor receipt schemas and on-chain memo formats are deliberately independent. The current receipt schema is V2, while the memo written by the current Solana adapter remains the deployed V1 memo contract. A future memo format can be introduced under a new protocol folder without changing the V1 parser or rewriting historical transactions.

## How notarization works

1. The application supplies an already-signed and sealed file.
2. Notary recomputes and verifies the seal before spending a transaction fee.
3. Notary obtains the algorithm-tagged digest from Signature V2.
4. The V1 memo adapter builds the canonical memo supported by the deployed Solana contract.
5. Notary submits the memo transaction and waits for confirmation.
6. The confirmed transaction receipt is embedded using the current V2 anchor schema.

Only the seal digest and memo-domain prefix are written on-chain. File bytes are not sent to the blockchain RPC.

## Notarize a file

The network must be stated explicitly and must match the supplied RPC endpoint.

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

    // anchor is always the current ChainAnchorV2 representation.
    // notarizedFile contains the embedded V2 chain-anchor receipt.

Mainnet requires an explicitly configured RPC endpoint:

    import { createRpcClient } from "@majikah/majik-notary";

    const mainnetRpc = createRpcClient("https://your-mainnet-rpc.example");

Use network: "mainnet-beta" when notarizing through that endpoint.

## Protocol versions and migration

### Receipt schema migration

The public normalizer accepts historical V1 and current V2 anchor records. It always returns the current V2 ChainAnchorV2 shape:

    import {
      MajikNotary,
      normalizeAnchor,
      normalizeAnchors,
    } from "@majikah/majik-notary";

    const latestReceipt = normalizeAnchor(historicalReceipt);
    const latestReceipts = normalizeAnchors(mixedVersionReceipts);

    // The facade exposes the same normalization contract.
    const normalized = MajikNotary.normalizeAnchor(historicalReceipt);

A V1 receipt stores chain, network, and an SHA3-512 digest inside payload. V2 stores those fields at the top level and represents its digest as an algorithm-tagged HashEntry.

Migration validates the legacy memo against the recorded digest, lowercases the normalized digest, and preserves the original memo bytes, transaction signature, slot, block time, confirmation timestamp, and status. It does not submit a new transaction and does not rewrite the memo. Unknown future receipt versions are rejected rather than guessed; add an explicit migration adapter when a new version is introduced.

### Memo protocol compatibility

The currently deployed on-chain memo remains:

    majik-notary-v-1:{128-character SHA3-512 digest}

This wire format is intentionally unchanged so existing Solana transactions remain independently verifiable. The V1 memo builder accepts SHA3-512 only. A V2 anchor can carry an algorithm-tagged digest, but the current Solana memo adapter rejects digest algorithms that the deployed memo protocol cannot represent. Adding support for another digest algorithm requires a separately versioned memo protocol and new transaction format, not reinterpretation of V1.

### Version-specific imports

The package exposes explicit subpaths for integrations that need to work at a protocol boundary:

    import { buildMemoV1, parseMemoV1 } from "@majikah/majik-notary/protocol/v1";
    import { normalizeV2Anchor } from "@majikah/majik-notary/protocol/v2";
    import { createRpcClient } from "@majikah/majik-notary/chains/solana";

The root package entry point remains the recommended stable API for most applications.

## Verify an anchor

Verification accepts either historical V1 or current V2 receipts. It normalizes the input first, then independently checks the embedded memo against the actual SPL Memo Program instruction and fetches the live transaction status. The embedded status is never trusted.

    const anchors = await MajikSignature.getChainAnchors(notarizedFile);
    const result = await MajikNotary.verifyOnChain(anchors[0], rpc);

    if (!result.valid) {
      throw new Error(result.reason ?? "Anchor verification failed");
    }

The supplied RPC must point to the network recorded in the anchor. For long-term independent verification, use an RPC provider that retains historical transaction data.

## Security model

Majik Notary does not sign or verify the file's signer records; those operations belong to Majik Signature. Notary verifies the file seal commitment before anchoring, but applications must still verify the file's signatures and signer trust independently.

Notary does not persist files, file contents, or private keys. The fee-payer signer is supplied by the caller and signs the Solana transaction through the Solana SDK. The caller is responsible for securing that signer and selecting the correct RPC network.

See [SECURITY.md](SECURITY.md) for the package-specific security policy.

## Relationship with Majik Signature

| Component | Responsibility |
| --- | --- |
| @majikah/majik-signature | Signs, seals, verifies, and stores V2 anchor receipts in the file envelope |
| @majikah/majik-notary | Normalizes receipt versions and submits/verifies external chain transactions |
| Solana adapter | Builds and verifies the deployed SPL Memo Program transaction |
| Application | Supplies signer, RPC endpoint, network, and signer-trust decisions |

## Development

    npm ci
    npm run typecheck
    npm test
    npm run build

The deterministic unit tests run without an RPC credential. Solana Devnet integration tests are enabled when VITE_HELIUS_API_KEY is set; otherwise that integration suite is skipped.

## License

[Apache-2.0](LICENSE) — free for personal and commercial use.

## Author

Developed by **Josef Elijah Fabian (Zelijah)** | [Majikah Solutions OPC](https://majikah.solutions/about)

- GitHub: [Majikah](https://github.com/Majikah)
- Repository: [Majikah/majik-notary](https://github.com/Majikah/majik-notary)
- Business email: [business@majikah.solutions](mailto:business@majikah.solutions)
