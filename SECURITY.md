# Security Policy

This document describes the security boundaries of `@majikah/majik-notary` and how to report a vulnerability.

## Supported versions

Majik Notary is pre-1.0. Only the latest published version is supported with security fixes. Review release notes before upgrading because pre-1.0 releases may include breaking changes.

## What this package does

Majik Notary creates public blockchain evidence that a particular Majik Signature seal digest was anchored in a Solana transaction. It:

- verifies the stored seal commitment through Majik Signature before creating a new anchor;
- delegates canonical digest and memo construction to Majik Signature;
- submits a Memo Program instruction through the caller-supplied Solana RPC;
- verifies the program ID, memo bytes, transaction signature status, and anchor digest when checking an existing receipt.

Majik Notary does **not** implement file signing, signer identity verification, encryption, key derivation, or private-key storage. Those responsibilities belong to the relevant Majik Signature, Majik Key, or application layers.

## Trust boundaries and limitations

- **Seal verification is not signer trust.** A valid seal establishes consistency of the envelope's seal commitment. Applications must separately verify file signatures and decide which signer identities they trust.
- **The RPC endpoint is an input trust boundary.** Verification depends on the RPC response. For stronger assurance, use a trusted provider or independently operated Solana infrastructure and compare results where appropriate.
- **Historical availability depends on the RPC.** Signature-status lookup requests historical transaction search, but the provider must retain the transaction history.
- **Network selection is caller-controlled.** The caller must ensure the RPC endpoint matches the network recorded in the anchor. The library cannot infer a cluster from an arbitrary RPC object.
- **The current memo protocol supports SHA3-512 only.** Other algorithm-tagged seal digests are rejected. Do not change or reinterpret historical `majik-notary-v-1:` memo contents; a future digest algorithm requires a separately versioned memo protocol.
- **Public disclosure is inherent.** The seal digest, memo, transaction signature, and associated Solana metadata are public on-chain. Do not anchor sensitive low-entropy values or data whose existence itself must remain confidential.
- **The fee payer is supplied by the caller.** The caller is responsible for protecting the signer's private key, controlling transaction fees, and selecting the intended network.
- **No file contents are submitted.** Notary sends the memo transaction, not the original file. The caller remains responsible for secure file handling and transport.

## Reporting a vulnerability

Please do not publish exploitable security details in a public issue.

Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/Majikah/majik-notary/security) or email [business@majikah.solutions](mailto:business@majikah.solutions) with `SECURITY` in the subject.

Include the affected version, impact, reproduction steps or proof of concept, and whether the issue concerns memo construction, Solana transaction handling, anchor verification, or an integration boundary.

Acknowledgment and remediation are best-effort for this independently maintained project.

## Scope

In scope:

- seal-verification gates before creating an anchor;
- canonical digest and memo validation;
- Solana Memo Program identification and memo decoding;
- transaction submission and confirmation handling;
- V1 compatibility and V2 anchor construction/verification;
- unsafe assumptions about RPC results or caller-supplied network configuration.

Issues in cryptographic primitives or key management should also be reported to the respective upstream Majik Signature or Majik Key project.

## License

Security work is provided under the project's [Apache-2.0 license](LICENSE), subject to the terms of that license.
