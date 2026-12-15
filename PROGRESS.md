# Mobile implementation handoff

The rollback APK remains at artifacts/DeBro-arm64.apk, SHA-256 bf335ca08feed56b39921c2467b7e01300b4cf30debc4bec6ab9865e5971ecf4. Tested source 3d65d859379fa11f86c78d6bb4da548129a7bf84. Prior devnet message check at 0e68ea9966a34a7ce9c49eedb3e3e5af8fa26fbe. Template CLI 0.7.0, solana-mobile/templates 44efac78c339 (Apache-2.0).

Dec 14 sprint. Checkpoint 9e1d6f4786b5909bd35d201914102a4b9fe37f8f preserves inherited API v2 work. Its expanded snapshot contract is absent from production. Keep the deployed v1 service and corresponding client decoder together. No deployment changes. Reference debro-app gecko-mainnet ecb7b2b1c6845f0c9da30373e42d90e6d7b63ed6. Projected symbol, display name, classification and mint from lib/market-data/verified-assets.mts. All 108 identities are packaged, five have isolated guest coverage. The shared catalog answered 401 without authentication.

Local verification with Node 24 and JDK 17. Mobile typecheck, lint and seven tests passed. Backend 14 tests passed. node backend/scripts/check-deployment.mjs returned 200 for health, markets, history, portfolio and both estimates, 400 insufficient funds on both empty-wallet order requests. No signing or submission. Standalone build in progress.

Fallback 1761c2f995898369c606e8e9886ec27e0006329e pushed. artifacts/DeBro-1.1-arm64.apk code 2 SHA-256 9c705836e7be5c84320cec028a01c55d5efb9361f12bd540d66bfaa32a480898. Installed over code 1 and observed cold startup in 505 ms and live markets on DeBro35. Existing AAPLx favorite survived.

The gated Privy implementation uses the same DeBro app identity, existing-user email OTP, SDK storage and logout, bearer session validation, mainnet association, selected-wallet portfolio, P&L and individual price references. See README for dashboard and verification steps. No Android client identifiers were configured. Guest GETs returned 401 on /api/auth/session, /api/portfolio?view=association, /api/portfolio, /api/assets/catalog and /api/assets/market-data?asset=aaplx. The history route passes only a web cookie to its protected handler. No token forwarding workaround. No shared order changes, secondary ledger or database access.

## Final Android evidence

Source 05e616641e55ccff893bb498933fc0c246f2f625. Build with Node 24, JDK 17, SDK 37, Expo prebuild Android and ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=4, then scripts/release.sh --sign-only. Build succeeded in 3m08. Signed artifacts/DeBro-1.1.1-arm64.apk, SHA-256 ffa5ce5eb904e119934da51f1cc5d2565351427b12504c5b2fde97b925d1ac8e. Compared apksigner verify --print-certs against code 1. adb install --no-incremental -r upgraded code 2 to 3. Two cold launches via adb shell am start -W -n finance.debro.mobile/.MainActivity took 556 and 524 ms on emulator-5554. No fatal or React Native JS errors seen in the first process log.

See evidence/checks.txt, markets.png, catalog.png, detail.png, portfolio.png and estimate.png. Used the separately installed Fake Wallet on DeBro35. Switched accounts and observed changed public wallet and fresh data, verified an informational message only and disconnected. The 10 USDC estimate had no signing action. No owner wallet, payment or submission.

Checks ran in mobile with npx tsc --noEmit, npm run lint:check and npm test, and backend with npm test and node scripts/check-deployment.mjs. python3 scripts/audit.py artifacts/DeBro-1.1.1-arm64.apk .local/second .local/sig-final checked 1279 APK entries. Its one header pattern hit is reproducible. Recursing through the packager map sections identified only jose/dist/browser/key/import.js line 19 comparing the PKCS8 input prefix. The Hermes bundle contains one marker and zero PEM bodies. No scan exclusions added. Separate Git and runtime/build log scan had no matches.

Owner action for authenticated acceptance is in README under Existing DeBro users. Use the same app, a dedicated Android client and a disposable linked account. Rebuild via ./scripts/release.sh and install with adb install -r artifacts/DeBro-1.1.1-arm64.apk. Verify the web deployment accepts the issued session before enabling any additional account features. No web backend modifications made.

## 1.2 integration

Owner observed production email authentication, association and six positions on physical Android with the configured 1.1.1 build. Preserved artifacts/DeBro-1.1.1-arm64.apk and ignored mobile/.env.local. The submitted web project and existing database were untouched.

Isolated backend branch [codex/mobile-integration](https://github.com/franRappazzini/debro-app/tree/codex/mobile-integration) at 47467f30facf62df1bb7b13fe24028404fc772b1, based on gecko-mainnet 9c00edecb0191202871fd1efb1f39c942ab1b637. Separate clone in .local/integration. Ran npx next typegen, npx tsc --noEmit and node --test tests/{mobile-auth,wallet-pnl-api,investment-history,portfolio,canary-signing,jupiter-managed-execute}.test.mts (37 passed). Native requests use explicit Bearer credentials. Mutation handlers require a verified session scope, reject ambient browser credentials on the native path and recheck server wallet association. The native review adapter uses existing exact mint helpers and managed order journal. No new ledger. P&L already accepted Bearer in lib/portfolio/pnl-api.mts. It required X-DeBro-Session-Scope, now supplied by the app.

Mobile checks passed with npx tsc --noEmit, npm run lint:check and npm test (16 tests). Guest backend npm test passed 14 tests. node backend/scripts/check-deployment.mjs confirmed five read/estimate paths and insufficient-balance refusals for both sides. Offline signing regression used a synthetic message and ephemeral key only.
