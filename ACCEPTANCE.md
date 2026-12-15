# Android 1.2.0 acceptance

See [release details and owner steps](PROGRESS.md#12-integration). Previous release evidence is historical.

| Area | Result | Scope |
|---|---|---|
| Signed upgrade | PASS | Matching signing certificate, ARM64 code 4, in-place emulator install, cold start 767 ms |
| Guest mode | PASS | Live markets, saved watchlist, configured login form, MWA connection and switch, refreshed empty balances |
| Automated | PASS | Mobile 16, isolated guest backend 14, integration branch 37. Type checks and mobile lint passed |
| Privy | OWNER VERIFIED ON 1.1.1 | Existing account and associated wallet with six positions. Signed-in 1.2.0 UI needs physical acceptance |
| Shared data | CONTRACT TESTS | Bearer plus session scope, holdings, P&L, history, full market and quote adapters. No new live authenticated results |
| Orders | BLOCKED | Isolated preview needs approved configuration and native access. Managed signing and review checks tested offline. No live submission |
| Security | REVIEWED | Only parser prefix hit in APK. No PEM body. No changes to submitted web deployment |
