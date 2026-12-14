# Security Policy

This document defines the security responsibilities, trust boundaries, and vulnerability-reporting process for `@majikah/majik-notary`.

Majik Notary is under active development. Review this policy and the API reference before integrating the package. Do not assume an adapter, dependency, network provider, or deployment is audited merely because it is compatible with the public interfaces.

## Supported versions

Only the latest published package version is supported with security fixes. Review the release notes and compatibility guidance before upgrading. Security fixes may require a major or minor update while the package remains in early access.

## Security responsibilities

Majik Notary is responsible for:

- verifying a Majik Signature seal before it creates a new anchor;
- validating the relationship between a receipt's algorithm-tagged digest and its memo;
- parsing supported memo and receipt versions without guessing unknown formats;
- routing submission and verification through the adapter registered for the requested chain and network;
- validating adapter submission metadata before embedding a new receipt.

Majik Notary does **not** sign files, establish signer identity, decide whether a signer is trusted, encrypt file contents, derive or store private keys, or guarantee the availability or correctness of a blockchain provider. Those responsibilities belong to Majik Signature, Majik Key, the selected chain adapter, the application, or the infrastructure operator.

A valid seal proves consistency with the sealed envelope's commitment. It does not by itself prove that a signer is a particular person, that a signature is authorized, or that the underlying document is truthful.

## Data and privacy

Notary does not persist the source file, upload file contents, or take custody of private keys. For a new anchor, it passes the algorithm-tagged seal digest and canonical memo to the selected adapter. The chain adapter submits the memo using the chain's native transaction format.

The resulting transaction data is public according to the selected ledger's rules. Depending on the chain, public data may include:

- the memo and algorithm-tagged digest;
- transaction identifier and inclusion metadata;
- chain/network identifiers and confirmation information;
- fee-payer or other transaction account addresses.

Do not anchor secrets, personal information, sensitive low-entropy values, or data whose existence must remain confidential. Hashing does not make a low-entropy value private: an observer may be able to guess candidate values and compare their digests.

The caller is responsible for secure file handling, signer protection, RPC credentials, transaction fees, and disclosure decisions.

## Protocol-version boundaries

- **Receipt and memo versions are independent.** A V2 receipt may contain a historical V1 memo if it represents an older transaction. Never infer the memo version from the receipt version.
- **V1 is a fixed historical contract.** It represents SHA3-512 only. Its committed memo bytes and transaction identifier must be preserved exactly during migration and verification.
- **V2 is algorithm-tagged.** The algorithm identifier is part of the memo. Digest validation delegates to Majik Signature's registered `MajikHash` algorithms; unsupported algorithms fail closed.
- **Migration is metadata-only.** V1-to-V2 normalization does not rewrite a committed transaction, change its memo bytes, or claim that the original transaction used V2.
- **Unknown versions fail closed.** Do not parse, normalize, or accept an unknown future receipt or memo version by guessing its structure.
- **Receipt normalization is not transaction verification.** Always retrieve and verify the transaction through the appropriate adapter when chain evidence must be checked.

## Trust boundaries and limitations

### Chain adapter and provider trust

An application-provided adapter executes in the application's process and is part of the verification trust boundary. The registry validates chain identifiers, declared network names, and the presence of adapter methods. It does not audit adapter code, prove that an RPC client is connected to the declared network, or independently establish ledger consensus.

Verification therefore depends on the adapter implementation and the providers or nodes it consults. For higher assurance, use independently operated infrastructure or compare results from multiple trusted providers where the chain supports it.

Historical verification also depends on transaction-history availability. A provider that has pruned old transactions may be unable to verify an otherwise valid historical anchor.

### Adapter requirements

A production adapter must:

1. Declare only chain and network identifiers it genuinely supports.
2. Validate that its client context is connected to the network requested by the caller or recorded in the receipt.
3. Submit the exact memo supplied by the Notary core and return only after the chain's required confirmation policy has been met.
4. Retrieve the canonical transaction by its chain-native identifier; do not trust memo or execution data copied from the receipt.
5. Validate transaction identity, execution success, inclusion metadata, and chain-specific finality/reorganization rules.
6. Compare the committed memo/data value exactly with `expectedMemo`; do not trim, reconstruct, case-fold, or otherwise normalize it.
7. Fail closed for missing transactions, malformed identifiers, failed/reverted execution, unsupported transaction formats, incomplete history, and insufficient finality.
8. Avoid leaking private keys, signing material, provider credentials, or sensitive transaction context through logs and error messages.

The Notary core accepts a new adapter submission only when its returned status is `confirmed` or `finalized`. The adapter is responsible for deciding what those terms mean on its chain. Applications with stricter requirements should select adapters that wait for the appropriate finality guarantee.

### Solana-specific considerations

The built-in adapter supports Solana Devnet and Mainnet Beta. The application supplies the RPC client and fee-payer signer. The signer must be protected by the application; Majik Notary does not export, back up, or manage its secret key.

The registry checks that the Solana adapter declares the selected cluster, but the library cannot prove that an arbitrary RPC endpoint is actually connected to that cluster. The caller must configure and validate the endpoint. For verification, prefer providers that retain historical transaction data.

### Receipt compatibility field

The current Majik Signature V2 receipt schema retains a legacy numeric `slot` property. Majik Notary stores the adapter's generic `inclusionHeight` in that property for compatibility. On non-Solana chains, the value may be a block number or equivalent ledger height. Do not interpret it as a Solana slot unless `chain` is `solana`.

## Reporting a vulnerability

Please do not publish exploitable security details in a public issue.

Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/Majikah/majik-notary/security) or email [business@majikah.solutions](mailto:business@majikah.solutions) with **SECURITY** in the subject.

Include, when possible:

- the affected package version and environment;
- the affected API, protocol version, adapter, or trust boundary;
- impact and realistic attack conditions;
- minimal reproduction steps or a proof of concept;
- whether the issue involves receipt parsing, memo construction, adapter registration, transaction submission, transaction verification, or signer handling.

Acknowledgment, investigation, and remediation are best-effort for this independently maintained project. Please allow reasonable time for a fix before public disclosure.

## Scope

The following areas are in scope:

- seal-verification gates before new notarizations;
- strict receipt-version detection and V1-to-V2 normalization;
- canonical digest parsing and memo-to-digest binding;
- V1/V2 memo compatibility and preservation of historical committed bytes;
- chain-adapter registration, chain/network selection, and adapter isolation;
- chain-native commitment retrieval, transaction identity, execution, and finality verification;
- Solana Memo Program identification and memo decoding;
- unsafe assumptions about RPC responses, provider history, or caller-supplied network configuration;
- accidental disclosure or mishandling of signer material or provider credentials by package code.

Issues in cryptographic primitives, hashing, signing, or key management should also be reported to the respective upstream Majik Signature or Majik Key project.

## License

Security work is provided under the project's [Apache-2.0 license](LICENSE), subject to the terms of that license.
