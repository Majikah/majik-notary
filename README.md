# Majik Notary



[![Developed by Zelijah](https://img.shields.io/badge/Developed%20by-Zelijah-red?logo=github&logoColor=white&style=for-the-badge)](https://thezelijah.world) ![GitHub Sponsors](https://img.shields.io/github/sponsors/jedlsf?style=for-the-badge&label=Sponsors&link=https%3A%2F%2Fgithub.com%2Fsponsors%2Fjedlsf)

![npm](https://img.shields.io/npm/v/@majikah/majik-notary) ![npm downloads](https://img.shields.io/npm/dm/@majikah/majik-notary) [![Socket Badge](https://badge.socket.dev/npm/package/@majikah/majik-notary)](https://badge.socket.dev/npm/package/@majikah/majik-notary) [![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0) ![TypeScript](https://img.shields.io/badge/TypeScript-Ready-blue)

[![IANA MJKMSG](https://img.shields.io/badge/IANA-vnd.majikah.mjksig-green?style=for-the-badge)](https://www.iana.org/assignments/media-types/application/vnd.majikah.mjksig)

> Versioned blockchain notarization and proof-of-existence for sealed Majik Signature files.

---

> [!IMPORTANT]
> **Early Access**
>
> Majik Notary is under active development. Its public APIs and end-user workflows have not yet been officially released.

Majik Notary anchors algorithm-tagged seal digests from files sealed with [@majikah/majik-signature](https://www.npmjs.com/package/@majikah/majik-signature). Its core is chain-neutral and uses registered adapters for chain submission and verification. Solana is the first built-in adapter. New transactions use the algorithm-agile Notary Memo V2 format; historical V1 memo transactions remain verifiable.

Majik Signature remains responsible for signing, sealing, and verifying files. Majik Notary submits a digest memo to the selected chain and embeds a confirmed V2 chain-anchor receipt. It never uploads file contents.

## Design principles

- **Version every protocol boundary.** Anchor receipt schemas, on-chain memo formats, and chain adapters are versioned independently. A receipt version must not be mistaken for a memo version or a chain SDK version.
- **Read old data; write the newest data.** Historical Notary V1 receipts are accepted and normalized to the current V2 ChainAnchorV2 shape. New notarizations always produce V2 receipts.
- **Never rewrite committed evidence.** A migrated receipt preserves the exact memo bytes and transaction signature already committed on-chain. Normalization changes the metadata representation only.
- **Delegate cryptographic agility.** V2 digest parsing uses MajikHash and the algorithms registered by Majik Signature. A chain memo protocol may support a narrower algorithm set until that protocol is explicitly upgraded.
- **Keep chain implementations isolated.** The core depends on the ChainAdapter contract and registry. Solana RPC, transaction, and Memo Program logic lives only under src/chains/solana.

## Features

- Majik Signature V2 chain-anchor integration
- Algorithm-tagged digest normalization through Majik Signature's hash registry
- Versioned receipt schemas with V1-to-V2 migration
- Independent on-chain memo and transaction-status verification
- Compatibility with historical Notary V1 SHA3-512 memo transactions and V1 anchor records
- Pluggable chain-adapter contract and runtime registry
- Built-in Solana Devnet and Mainnet Beta adapter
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
          memo.ts                  Immutable historical on-chain memo protocol V1
        v2/
          anchor.ts                Current algorithm-agile receipt validation
          memo.ts                  Current algorithm-tagged on-chain memo protocol V2
        verify-memo.ts              Version-aware receipt-to-memo validation
      chains/
        index.ts                   Chain contracts, registry, and built-in adapter registration
        types.ts                   Chain-neutral submit/verify adapter contracts
        registry.ts                Adapter registration and network resolution
        solana/
          adapter.ts               Solana implementation of the chain adapter contract
          constants.ts             Solana-specific chain and program constants
          index.ts                 Solana RPC, transaction, and confirmation primitives
      core/
        constants.ts               Compatibility re-export
        memo.ts                    Compatibility re-export
        solana.ts                  Compatibility re-export

Anchor receipt schemas, memo formats, and chain adapters are independently versioned. The V2 memo is chain-neutral: an adapter decides how that commitment is represented and confirmed on its ledger. The current V2 receipt schema retains its legacy numeric slot field as the adapter's inclusion height (a Solana slot, EVM block number, or equivalent); a future receipt revision can give that value a more descriptive field name. The V1 memo parser remains immutable so historical transactions can still be verified without rewriting their committed bytes.

## How notarization works

1. The application supplies an already-signed and sealed file.
2. Notary recomputes and verifies the seal before spending a transaction fee.
3. Notary obtains the algorithm-tagged digest from Signature V2.
4. The V2 memo protocol builds a canonical algorithm-tagged commitment.
5. The registered chain adapter submits that commitment using its chain-native transaction format and waits for confirmation.
6. The confirmed transaction metadata is normalized into the current V2 anchor receipt and embedded in the file.

Only the algorithm-tagged seal digest and Notary memo are written on-chain. File bytes are not sent to the blockchain RPC.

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

### Memo protocol V2 and historical V1 compatibility

New notarizations emit this algorithm-tagged wire format:

    majik-notary-v-2:{namespaced-algorithm-id}:{lowercase-hex-digest}

For example, a SHA-256 commitment is encoded as:

    majik-notary-v-2:hash:sha-256:{64 lowercase hexadecimal characters}

The algorithm identifier is part of the memo. V2 parsing delegates validation and digest-length enforcement to MajikHash, so algorithms registered by Majik Signature can be represented without guessing from the digest length. The V2 parser rejects unknown algorithms, malformed digest sizes, and non-canonical uppercase encodings.

The root `buildMemo()` and `MajikNotary.buildMemo()` helpers now emit V2. Prefer passing an algorithm-tagged HashEntry or MajikHash. For source compatibility, a bare 128-character hexadecimal string is still interpreted as the historical SHA3-512 input, but new integrations should pass the algorithm explicitly.

V1 remains a read-and-verify compatibility protocol:

    majik-notary-v-1:{128-character SHA3-512 digest}

Use `buildMemoV1()` or `MajikNotary.buildMemoV1()` only when an integration explicitly needs to create a legacy V1 memo. Existing V1 receipts retain their exact original memo bytes and transaction signature; verification does not rewrite or re-submit historical evidence.

Receipt versions and memo versions are independent. A V2 receipt may legitimately contain a V1 memo when it represents a historical transaction. Unknown future receipt or memo versions fail closed until an explicit parser and migration/verification path is added.

### Version-specific imports

The package exposes explicit subpaths for integrations that need to work at a protocol boundary:

    import { buildMemoV1, parseMemoV1 } from "@majikah/majik-notary/protocol/v1";
    import { buildMemoV2, parseMemoV2 } from "@majikah/majik-notary/protocol/v2";
    import { buildMemo } from "@majikah/majik-notary";
    import { normalizeV2Anchor } from "@majikah/majik-notary/protocol/v2";
    import { createRpcClient } from "@majikah/majik-notary/chains/solana";

The root package entry point emits the latest memo and receipt formats.


## Chain adapters

The Notary core is not tied to a particular blockchain. It owns seal verification, V2 memo construction, receipt normalization, and envelope registration. A chain adapter owns only the chain-specific operations: submitting a memo commitment, waiting for inclusion/finality, retrieving the committed value, and verifying the transaction.

The built-in Solana adapter is registered automatically. Other adapters can be implemented in the application or in separate packages and registered during startup. Register each chain identifier once; duplicate registrations are rejected, and every adapter declares the networks it supports.

A custom adapter implements the exported ChainAdapter contract:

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

      async submitAnchor({ memo, network, context }) {
        // Submit memo using the chain's native transaction/data mechanism.
        // Wait for confirmation/finality before returning.
        return {
          txSignature: "chain-native-transaction-id",
          inclusionHeight: 123,
          blockTime: 1_797_000_000,
          status: "confirmed",
        };
      },

      async verifyAnchor({ anchor, expectedMemo, context }) {
        // Retrieve the transaction from the selected network.
        // Verify its chain-native memo/data field equals expectedMemo exactly.
        // Reject failed execution, malformed receipts, and non-final transactions.
        throw new Error("Implement chain-specific transaction verification");
      },
    };

    MajikNotary.registerChainAdapter(myChainAdapter);

    const result = await MajikNotary.notarize(sealedFile, {
      chain: "my-chain",
      network: "testnet",
      context: myChainContext,
    });

    const verification = await MajikNotary.verifyOnChain(
      result.anchor,
      myChainContext,
    );

The snippet shows the adapter contract only; the verification method must implement transaction retrieval, exact memo matching, and finality checks before returning valid. It does not imply that an additional chain is already implemented or audited. A production adapter must validate the chain/network context, verify the exact committed memo bytes, handle reorgs and finality appropriately, and reject malformed transaction identifiers. For new adapters, prefer a dedicated package or isolated module so chain SDK dependencies do not leak into the Notary core.

The existing Solana-specific transaction helpers remain available under the Solana subpath. Existing calls to the four-argument Solana notarize overload continue to work, but new integrations should use the chain-neutral options object.

## Verify an anchor

Verification accepts either historical V1 or current V2 receipts. It normalizes the input, validates the memo-to-digest relationship, and delegates transaction retrieval, exact memo comparison, and live finality checks to the adapter registered for the receipt's chain. The embedded status is never trusted.

    const anchors = await MajikSignature.getChainAnchors(notarizedFile);
    const result = await MajikNotary.verifyOnChain(anchors[0], rpc);

    if (!result.valid) {
      throw new Error(result.reason ?? "Anchor verification failed");
    }

The supplied adapter context must point to the network recorded in the anchor. For long-term independent verification, use a provider that retains historical transaction data.

## Security model

Majik Notary does not sign or verify the file's signer records; those operations belong to Majik Signature. Notary verifies the file seal commitment before anchoring, but applications must still verify the file's signatures and signer trust independently.

Notary does not persist files, file contents, or private keys. The fee-payer signer is supplied by the caller and signs the Solana transaction through the Solana SDK. The caller is responsible for securing that signer and selecting the correct RPC network.

See [SECURITY.md](SECURITY.md) for the package-specific security policy.

## Relationship with Majik Signature

| Component | Responsibility |
| --- | --- |
| @majikah/majik-signature | Signs, seals, verifies, and stores V2 anchor receipts in the file envelope |
| @majikah/majik-notary | Normalizes receipt versions and submits/verifies external chain transactions |
| Chain adapter | Submits and verifies the chain-native transaction carrying the Notary memo commitment |
| Application | Supplies adapter-specific client/signer context, network selection, and signer-trust decisions |

## Development

    npm ci
    npm run typecheck
    npm test
    npm run build

The deterministic unit tests run without an RPC credential. Solana Devnet integration tests are enabled when VITE_HELIUS_API_KEY is set; otherwise that integration suite is skipped.

## Contributing

If you want to contribute or help extend support to more platforms or file formats, reach out via email. All contributions are welcome!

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

