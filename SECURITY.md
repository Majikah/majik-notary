# Security Policy

This document describes the security boundaries of @majikah/majik-notary and how to report a vulnerability.

## Supported versions

Majik Notary is under active development. Only the latest published package version is supported with security fixes. Review release notes before upgrading.

## What this package does

Majik Notary creates public blockchain evidence that a particular Majik Signature seal digest was anchored in a Solana transaction. It:

- verifies the stored seal commitment through Majik Signature before creating a new anchor;
- normalizes historical Notary V1 receipts to the current V2 anchor-record schema;
- delegates algorithm-tagged digest parsing to Majik Signature's registered hash implementations;
- submits the algorithm-tagged V2 memo format for new notarizations while retaining V1 compatibility;
- verifies the actual SPL Memo Program instruction, memo bytes, transaction signature status, and claimed digest.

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
- **The RPC endpoint is an input trust boundary.** Verification depends on the RPC response. For stronger assurance, use a trusted provider or independently operated Solana infrastructure and compare results where appropriate.
- **Historical availability depends on the RPC.** Signature-status lookup requests historical transaction search, but the provider must retain the transaction history.
- **Network selection is caller-controlled.** The caller must ensure the RPC endpoint matches the network recorded in the anchor. The library cannot infer a cluster from an arbitrary RPC object.
- **Public disclosure is inherent.** The seal digest, memo, transaction signature, and associated Solana metadata are public on-chain. Do not anchor sensitive low-entropy values or data whose existence itself must remain confidential.
- **The fee payer is supplied by the caller.** The caller is responsible for protecting the signer's private key, controlling transaction fees, and selecting the intended network.
- **No file contents are submitted.** Notary sends the memo transaction, not the original file. The caller remains responsible for secure file handling and transport.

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
- Solana Memo Program identification and memo decoding;
- transaction submission and confirmation handling;
- compatibility with historical V1 evidence and current V2 receipts;
- unsafe assumptions about RPC results or caller-supplied network configuration.

Issues in cryptographic primitives or key management should also be reported to the respective upstream Majik Signature or Majik Key project.

## License

Security work is provided under the project's [Apache-2.0 license](LICENSE), subject to the terms of that license.
