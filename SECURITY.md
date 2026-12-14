# Security Policy

This document describes the security boundaries of @majikah/majik-notary and how to report a vulnerability.

## Supported versions

Majik Notary is under active development. Only the latest published package version is supported with security fixes. Review release notes before upgrading.

## What this package does

Majik Notary creates public blockchain evidence that a particular Majik Signature seal digest was anchored through a registered blockchain adapter. Solana is the first built-in adapter. It:

- verifies the stored seal commitment through Majik Signature before creating a new anchor;
- normalizes historical Notary V1 receipts to the current V2 anchor-record schema;
- delegates algorithm-tagged digest parsing to Majik Signature's registered hash implementations;
- constructs the algorithm-tagged V2 memo in the chain-neutral core and delegates submission to a registered chain adapter;
- retains historical V1 memo compatibility;
- delegates transaction retrieval and chain-native commitment verification to the selected adapter, while requiring exact memo-to-digest binding in the core.

Majik Notary does **not** implement file signing, signer identity verification, encryption, key derivation, or private-key storage. Those responsibilities belong to the relevant Majik Signature, Majik Key, or application layers.

## Protocol and migration boundaries

- **Receipt schema and memo wire format are separate versions.** Current receipts and new memo writes use V2, but a V2 receipt may contain a historical V1 memo. Do not infer one version from the other.
- **Historical V1 receipts are read-compatible.** The normalizer validates the legacy SHA3-512 digest and memo relationship, then creates a V2 representation.
- **Committed evidence is immutable.** Migration preserves the exact original memo and transaction signature. Never rebuild or lowercase a memo when verifying a historical transaction.
- **Normalization is not a new chain transaction.** It changes the in-memory receipt representation only. It does not rewrite a transaction, re-anchor a file, or claim a stronger historical algorithm.
- **Unknown versions fail closed.** A future receipt or memo version must have an explicit parser, validator, and migration adapter before it is accepted.
- **V2 memo agility is registry-bound.** Memo V2 includes the namespaced algorithm ID and canonical digest. Parsing delegates algorithm and digest-size validation to MajikHash; unknown algorithms fail closed. V1 remains SHA3-512-only and must never be reinterpreted as V2.

## Trust boundaries and limitations

- **Seal verification is not signer trust.** A valid seal establishes consistency of the envelope's seal commitment. Applications must separately verify file signatures and decide which signer identities they trust.
- **The chain context is an input trust boundary.** Verification depends on the selected adapter and the RPC/client response it receives. Use trusted infrastructure or independently operated nodes and compare results where appropriate.
- **Historical availability depends on the provider.** The selected chain provider must retain the transaction history required to verify older anchors.
- **Network selection is caller-controlled.** The caller must ensure the adapter context points to the network recorded in the anchor. The core checks that the selected adapter declares support for that network, but cannot independently prove which network an arbitrary client is connected to.
- **Public disclosure is inherent.** The seal digest, memo, transaction identifier, and associated chain metadata are public on-chain. Do not anchor sensitive low-entropy values or data whose existence itself must remain confidential.
- **The fee payer is supplied by the caller.** The caller is responsible for protecting the signer's private key, controlling transaction fees, and selecting the intended network.
- **No file contents are submitted.** Notary sends the memo transaction, not the original file. The caller remains responsible for secure file handling and transport.


## Chain-adapter security requirements

A third-party or application-provided adapter executes inside the caller's process and is part of the verification trust boundary. An adapter should:

- declare only networks it genuinely supports and validate its client context against the selected network;
- verify the canonical transaction identity, execution result, inclusion height, and chain-specific finality/reorganization rules;
- retrieve the committed memo/data value from the actual transaction rather than trusting a caller-provided receipt field;
- compare the chain-native value byte-for-byte with the expected memo supplied by the Notary core;
- fail closed for missing transactions, reverted/failed execution, unsupported transaction versions, malformed identifiers, or unavailable historical data.

Registering an adapter does not make its implementation audited or trustworthy. Applications are responsible for selecting and reviewing the adapters they register.

## Reporting a vulnerability

Please do not publish exploitable security details in a public issue.

Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/Majikah/majik-notary/security) or email [business@majikah.solutions](mailto:business@majikah.solutions) with SECURITY in the subject.

Include the affected version, impact, reproduction steps or proof of concept, and whether the issue concerns protocol parsing, memo construction, Solana transaction handling, anchor verification, or an integration boundary.

Acknowledgment and remediation are best-effort for this independently maintained project.

## Scope

In scope:

- seal-verification gates before creating an anchor;
- strict version detection and V1-to-V2 receipt normalization;
- canonical digest validation, V1/V2 memo compatibility, and memo-to-receipt binding;
- chain-adapter registration, chain/network selection, and adapter isolation;
- chain-native commitment retrieval and memo decoding (including Solana Memo Program identification);
- transaction submission and confirmation handling;
- compatibility with historical V1 evidence, current V2 receipts, and pluggable chain adapters;
- unsafe assumptions about RPC results or caller-supplied network configuration.

Issues in cryptographic primitives or key management should also be reported to the respective upstream Majik Signature or Majik Key project.

## License

Security work is provided under the project's [Apache-2.0 license](LICENSE), subject to the terms of that license.
