# DeBro Mobile

Native Android client for Solana xStocks. Private hackathon build. See [progress and verification](PROGRESS.md) before using. This project has no permission to sign on behalf of a wallet.

## Android 1.1.1

[Standalone ARM64 APK](artifacts/DeBro-1.1.1-arm64.apk) · [Service health](https://debro-mobile-api.vercel.app/api/health) · [Verification](ACCEPTANCE.md)

Local artifacts are excluded from Git. Install over finance.debro.mobile with the same signing identity. The original release and the 1.1 fallback remain in artifacts.

Markets opens five live xStocks. Discover searches 108 verified identities projected from DeBro's gecko-mainnet snapshot. Tap a listing for its mint and star it to save it on this device. The guest service covers only AAPLx, NVDAx, TSLAx, SPYx and QQQx for prices, charts, wallet balances and unsigned estimates. Watchlists and public prices and history use MMKV. Saved observations expire from startup cache after 24 hours and refresh on load. Portfolio results are memory-only. Wallet authorization lasts for this process.

Buy and Sell show non-executable estimates. Open DeBro Web to sign in and start a separate order. No quote or wallet credentials are passed to the browser. Native submission is unavailable pending funded validation and shared lifecycle integration. Never clear an unresolved signature from an earlier build to place another order.

## Existing DeBro users

The supplied build has guest and external wallet access. To enable the optional account section in Settings, register an Android client for finance.debro.mobile in the **existing** DeBro Privy app under App settings → Clients. Confirm email code login is enabled. Set the public identifiers EXPO_PUBLIC_PRIVY_APP_ID and EXPO_PUBLIC_PRIVY_CLIENT_ID in an ignored mobile/.env.local and rebuild. Keep all secrets server-side. Do not reuse the browser client ID.

Test with a dedicated existing linked email and mainnet wallet. Confirm Settings shows only the associated addresses, compare holdings and P&L with DeBro, switch wallets, restart, then sign out and verify private data disappears. Check asset detail for the separate indicative reference. The SDK handles session storage. Account reads require the production bearer contract. They do not enroll MWA accounts or initiate embedded wallet signing. External wallet disconnect and account logout are independent.

## How Solana Mobile is used

The [Expo Kit Wallet template](https://github.com/solana-mobile/templates/tree/44efac78c3391a896c84e4521917995bc7f057cf/mobile/expo-kit-wallet) was generated on December 14, 2026 with solana-mobile 0.7.0.

```sh
NO_DNA=1 npx --yes solana-mobile@latest create mobile --template gh:solana-mobile/templates/mobile/expo-kit-wallet --pm npm --skip-git
```

Use the existing lockfile in this checkout. The scaffold command is provenance only. Expo Router, React Native, Wallet UI and Solana Kit use Android Mobile Wallet Adapter (MWA). The external wallet holds the keys. The verification message contains the time and authorizes no transaction. The app verifies its Ed25519 signature locally. Expo Go cannot host this native integration.

## How Coingecko API is used

[Powered by CoinGecko API](https://www.coingecko.com/en/api). The [isolated API](https://debro-mobile-api.vercel.app/api/health) maps five allowlisted issuer mints to CoinGecko IDs. It fetches USD token prices, images, 24-hour changes and provider timestamps from coins/markets, and 1, 7 or 30 days of chart points from coins/{id}/market_chart. These are token prices, separate from an executable swap. The server bounds upstream responses, caches and coalesces market requests per instance and limits request rates. Health checks liveness only. The deployment check below also exercises upstream data.

## Install and verify

Use an arm64 Android device with an MWA-compatible wallet. Use [Fake Wallet](https://docs.solanamobile.com/) only on an isolated test emulator with disposable accounts. Never import an existing seed. Build with Node 24, npm, JDK 17, Android SDK platform 37, build tools 37.0.0, NDK 27.1.12297006 and CMake 3.22.1. Set ANDROID_HOME and JAVA_HOME and add platform-tools to PATH.

```sh
(cd backend && npm ci && npm test && node scripts/check-reads.mjs && node test/trade-live.mjs)
node backend/scripts/check-deployment.mjs
(cd mobile && npm ci && npx tsc --noEmit && npm run lint:check && npm test)
./scripts/release.sh
python3 scripts/audit.py artifacts/DeBro-1.1.1-arm64.apk
adb install -r artifacts/DeBro-1.1.1-arm64.apk
adb shell am start -n finance.debro.mobile/.MainActivity
```

To deploy from a dedicated project, run `cd backend`, `vercel link --project debro-mobile-api` and `vercel deploy --prod` with the intended team. For a new signing key, replace the public fingerprint in backend/lib/assetlinks.json with the SHA-256 from `apksigner verify --print-certs artifacts/DeBro-1.1.1-arm64.apk` run at repository root. The deployed /.well-known/assetlinks.json must return HTTP 200 and exactly application/json for Android verification.

The build signs the standalone ARM64 APK with a dedicated local hackathon key under ignored .local/signing. Protect this directory and retain it for upgrades. A new key cannot upgrade an existing installation. Use a separate owner-managed key and distribution review before public release. The audit script checks patterns in Git objects and decompressed APK entries. It cannot guarantee absence of every secret.

## Backend

The client pins the HTTPS origin in mobile/src/market.ts and the MWA identity in mobile/src/app/_layout.tsx. Deploy only backend/ as its own Vercel project. No shared database or web login is needed. Use [the server environment example](backend/.env.example). Set ORDER_TICKET_SECRET as a sensitive server variable generated from at least 32 random bytes. Optional COINGECKO_DEMO_API_KEY or COINGECKO_API_KEY (Pro), JUPITER_API_KEY and SOLANA_RPC_URL can replace public limits. No client credentials. Public wallet addresses sent for balances and orders are identifiers, never authorization. Treat RPC and hosting providers as able to observe public addresses and request metadata.

The portfolio uses confirmed Solana mainnet RPC, the chain clock, mint owner and decimals, and associated token accounts only. Non-associated holdings are excluded. Token-2022 scales use the exact binary multiplier ratio with integer arithmetic and floor rounding. The server checks spendability separately from displayed balances. Missing evidence blocks trading.

The isolated server retains the prior order code for rollback. Direct USDC swaps use Jupiter Swap V2 Metis ExactIn. An estimate has no transaction. A funded review requires a fresh balance, supported route, taker, ATA, simulation and fee checks. The server authenticates short-lived terms and the message digest. Execution requires the wallet signature on unchanged bytes and rechecks funds and validity. Confirmation requires confirmed or finalized RPC status. Never retry an ambiguous submission. Check the signature on Solana Explorer. No settlement is claimed by these read-only smoke tests.

## Provenance and eligibility

New mobile work began December 14, 2026. The original DeBro product predates this sprint. Its visual identity, verified catalog, amount semantics and safety checks informed the new native client and standalone API. No web production service was changed. Reference revisions are in PROGRESS.md. The [template license](mobile/LICENSE) is Apache-2.0. DeBro marks and the original app icon from debro-finance/debro-web are owner assets. Provider images remain with their respective owners. Dependency licenses and proprietary material require review before publication.

The [listing](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data) closes December 15 at 20:59:59 ART. Ask the organizers about the single-track rule given the prior entry. Only the owner may publish this repository, release the APK and submit the public demo.
