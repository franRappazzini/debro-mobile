# Acceptance checklist

Mark each item PASS / FAIL / BLOCKED / NOT RUN with exact command, SHA, evidence path and reason in PROGRESS.md or final report. PASS requires observed result, not intended code. Use separate rows for devnet and mainnet evidence.

## Mandatory
- [ ] Official solana-mobile CLI scaffold command and template provenance documented; native Android app, no web wrapper.
- [ ] Fresh release APK builds, installs and launches without Metro; correct package/branding; artifact SHA256 and tested commit recorded.
- [ ] MWA real native connect and sign verified on emulator/Android (Fake Wallet test permitted); disconnect/reconnect, cancel and wallet switching exercised; release not bundled with fake wallet.
- [ ] Live HTTPS backend and real CoinGecko market list, asset detail and history; attribution at every data surface according to guide, stale/error states, no fabricated production data.
- [ ] CoinGecko/Jupiter/server secrets absent from repository/history, client bundle, APK and logs. Inspect artifact including JS bundle/resources; check env handling, ignore rules and bounded proxy.
- [ ] Correct supported mainnet mint/program/decimals/scaled multiplier from authoritative evidence; exact atom conversion tested including rounding/invalid input/large values; unavailable multiplier blocks trade.
- [ ] Real mainnet unsigned buy/sell quotes when route available; review includes amounts, fee/slippage, expiry and wallet; wallet signing is explicit and quote invalidation/cancellation works.
- [ ] Safe signing and submission/confirmation lifecycle verified on test network if supported, or with targeted test harness for provider contract plus actual MWA signing. Never claim mainnet settlement unless owner/test evidence actually exists.
- [ ] Quote rate limit/no route, expiry, wallet switch, duplicate tap, uncertain confirmation and cancellation tested; no false success or auto-retry that could duplicate trade.
- [ ] Portfolio read of actual public wallet balances, scaled values, stale and unknown states, refresh; exact spendable balance independently verified before trading.
- [ ] At least one real mobile-native differentiation (background push + deep link or camera QR scan + verified asset detail); no mocked or mislabeled feature.
- [ ] Native UI smoke test on compact Android screen, safe areas, keyboard, chart, loading/errors, visual comparison with DeBro.
- [ ] Typecheck, lint and targeted tests pass, or documented explicit failure with impact; release smoke test exact head.
- [ ] README, setup, APK installation, backend status, screenshots, demo outline, new vs reused functionality and license/provenance review.
- [ ] Owner-only: external production config if required; real device/funded mainnet acceptance if desired; organizer eligibility clarification; public repo/release publication and submission.

## Minimum test cases
Pure math and catalog tests; API response validation and auth/replay if applicable; quote lifecycle state-machine tests; provider errors and stale data; MWA integration smoke on Android; native release build + adb install. Avoid building extensive CI machinery before first APK. Capture sanitized evidence, not secrets or owner wallet data. No mandatory acceptance item may silently be dropped; report partial completion honestly.
