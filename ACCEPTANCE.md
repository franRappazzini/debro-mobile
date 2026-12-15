# Android acceptance

See [release evidence](PROGRESS.md) for tested commits and artifacts. Tests apply to guest mode unless stated.

| Area | Result | Scope |
|---|---|---|
| Mobile checks | PASS | TypeScript, Expo lint, 11 tests including mint, identity, expiry, association, exact position strings, P&L, estimates and transaction guards |
| API | PASS | 14 tests and deployed read checks including both unsigned directions and insufficient balance refusals |
| Shared service | BLOCKED | No authenticated production response. Session, association, holdings, indicative price and P&L contracts tested with fixtures only |
| Privy | BLOCKED | Requires existing Privy app and Android client configuration in README. Session persistence, email login, switching and logout require live acceptance |
| Execution | DISABLED | Guest estimates only. No funded order, signature or settlement tested. Use DeBro Web separately |
| Coverage | PARTIAL | 108 bundled verified listings, five live guest markets. No native ledger history, embedded signing, wallet linking, transfers, full allocation or research |
| Distribution | OWNER | Review licenses, dependencies, eligibility and signing before any public release |
| Release 1.1.1 | PASS | ARM64 code 3, matching certificate, v2 and v3 verified, in-place update and cold starts without Metro. No capture permission in packaged manifest |
| Android guest | PASS | Live markets, retained favorite, Discover search, detail chart, catalog-only MSFTx, external wallet connect, account switch, empty balances, signature check, disconnect, unsigned AAPLx buy |
| Credential review | REVIEWED | Git and selected logs clear. APK scanner exited 1 on a parser header literal. Source map confirms jose browser key import guard. No key body detected |
| Not run | OPEN | Offline restoration, physical device, funded balances, authenticated reads, end-to-end Privy, settlement |
