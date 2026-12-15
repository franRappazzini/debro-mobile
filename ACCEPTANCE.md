# Android 1.5.2 acceptance

| Area | Result | Evidence |
|---|---|---|
| Signed APK | PASS (install/cold start) | ARM64 1.5.2 code 9, v2/v3 signatures, certificate matches 1.5.1/1.5.0/1.4.0/1.3.0 (`CN=DeBro Mobile Hackathon`), SHA-256 `e653b131a2fce2a0610bbf8d218d2fd18160ebce56348cc0d34743b971ba66b4`; upgraded on emulator-5554, cold start 572 ms. See [PROGRESS.md](PROGRESS.md#152-corrective-release) |
| Static and regression checks | PASS | Mobile typecheck, lint and 33 tests; integration typegen, typecheck and 4 targeted tests |
| Portfolio render path | PASS (Android fixture runtime) | Loading, populated, empty, error, History, pagination and expanded details rendered with authenticated-shaped fixtures; no React Native error or fatal exception |
| Wallet authentication | PARTIAL | MWA authorize, SIWS message, wallet signature and local Ed25519 verification pass on the signed APK; Privy answered `user_does_not_exist` for the unlinked Fake Wallet. Successful session needs the Owner's linked wallet/account |
| Native trading | PARTIAL | Actual bottom sheet, review binding, embedded signing, packet/message verification, submit contract and finalized status verified on emulator with authenticated fixtures; external MWA transaction signing verified. Live mainnet order NOT RUN (trading disabled) |
| Integration backend | PASS | `codex/mobile-integration` at `6dd6dc2` deployed at `https://debro-mobile-integration-8s7jgc2qz.vercel.app`; readiness `ledger-compatible`; JSON 401 without credentials |
| Email login | PRESERVED | Code unchanged, form renders; no OTP requested |
| Live authenticated history and research | BLOCKED | Requires the Owner's existing Privy session on a device |
| Mainnet transactions | NOT RUN | Trading flag false; funded Owner acceptance only |

[Activation and release evidence](PROGRESS.md#152-corrective-release)
