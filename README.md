# DeBro Mobile

Native Android client for Solana xStocks. Private hackathon build. See [progress and verification](PROGRESS.md) before using. This project has no permission to sign on behalf of a wallet.

## Android 1.5.2

[Standalone ARM64 APK](artifacts/DeBro-1.5.2-arm64.apk) · [Service health](https://debro-mobile-api.vercel.app/api/health) · [Verification](ACCEPTANCE.md)

Local artifacts are excluded from Git. Install over finance.debro.mobile with the same signing identity. The 1.4.0 and 1.3.0 releases and the original fallback remain in artifacts.

Sign in from Settings with an existing linked email and choose an associated wallet. Portfolio reads the selected mainnet wallet, including holdings, USDC, SOL and separate P&L. Private results are memory-only and partitioned by identity, session scope, network and wallet. Signing authority is checked separately. The SDK manages session storage. Use Settings to sign out.

Authenticated markets and quotes use app.debro.finance and 108 verified identities. Missing or stale prices may be unavailable. Guest mode retains the isolated five-market API, MWA portfolio, historical charts and estimates. Only guest prices, charts and the device watchlist persist locally, along with recovery IDs from prior builds. Prices from Discover are indicative and never authorize trades.

Signed-in asset detail also requests 1D/7D/30D history and SEC EDGAR Company Research from the pinned isolated integration Preview. History preserves the verified asset, mint and bounded positive points. Research shows annual, quarterly and TTM metrics and SEC filings only after validating the response for that asset; unsupported funds and unavailable evidence are labelled without fabricated statements. Guest detail keeps historical charts for the five covered symbols and a 7-day preview from the shared feed where available.

Signed-in wallet sign-in uses Sign-In With Solana over Mobile Wallet Adapter: the wallet is authorized, the SIWS message is generated for the pinned account, and the returned signed payload is verified locally before Privy login. The same adapter verifies external wallet transaction signatures byte for byte. Wallet failures show an actionable sanitized message per stage (connect, message, sign, verify, Privy).

For a signed-in wallet, Buy and Sell open a draggable native bottom sheet around the existing review, sign and status flow. The previous screen remains underneath, the sheet closes on backdrop press, drag down, hardware back or Close, and all exact amount, fee, expiry and signer checks remain in the existing managed trading code. Live order submission remains disabled on the isolated Preview (`DEBRO_MAINNET_TRADING_ENABLED=false`) until [Owner activation and funded acceptance](PROGRESS.md#152-corrective-release).

## Existing DeBro users

Keep EXPO_PUBLIC_PRIVY_APP_ID and EXPO_PUBLIC_PRIVY_CLIENT_ID for the existing Android client in ignored mobile/.env.local. The verified integration Preview host is pinned in mobile/src/platform.ts and configured in mobile/.env.local as:

```sh
EXPO_PUBLIC_DEBRO_INTEGRATION_ORIGIN=https://debro-mobile-integration-8s7jgc2qz.vercel.app
```

Private history and managed order requests send the Privy bearer token and verified session scope and omit ambient cookies. No Deployment Protection bypass secret is embedded. If the Preview is redeployed, replace both the exact host pin and the env value, then rebuild via scripts/release.sh after verifying `/api/mobile/readiness`, JSON 401 responses without credentials and a dedicated authorized session. Without an integration origin, guest reads and native quotes remain available, detailed native history and research stay unavailable, and orders start separately on DeBro Web.

## How Solana Mobile is used

The [Expo Kit Wallet template](https://github.com/solana-mobile/templates/tree/44efac78c3391a896c84e4521917995bc7f057cf/mobile/expo-kit-wallet) was generated on December 14, 2026 with solana-mobile 0.7.0.

```sh
NO_DNA=1 npx --yes solana-mobile@latest create mobile --template gh:solana-mobile/templates/mobile/expo-kit-wallet --pm npm --skip-git
```

Use the existing lockfile in this checkout. The scaffold command is provenance only. Expo Router, React Native, Wallet UI and Solana Kit use Android Mobile Wallet Adapter (MWA). The external wallet holds the keys. The verification message contains the time and authorizes no transaction. The app verifies its Ed25519 signature locally. Expo Go cannot host this native integration.

`scripts/release.sh --fixtures` builds a test-only APK from `mobile/tests/fixtures-entry.tsx` (via `tests/fixtures.gradle`) that renders Portfolio, the managed trade sheet and wallet probes against authenticated-shaped fixtures. It is never part of a release; `scripts/check-entry.py` fails the build if the fixture marker is missing or if a release bundle contains it.

## How Coingecko API is used

[Powered by CoinGecko API](https://www.coingecko.com/en/api). The [isolated API](https://debro-mobile-api.vercel.app/api/health) maps five allowlisted issuer mints to CoinGecko IDs. It fetches USD token prices, images, 24-hour changes and provider timestamps from coins/markets, and 1, 7 or 30 days of chart points from coins/{id}/market_chart. These are token prices, separate from an executable swap. The server bounds upstream responses, caches and coalesces market requests per instance and limits request rates. Health checks liveness only. The deployment check below also exercises upstream data. The isolated integration Preview serves authenticated chart history through the same bounded CoinGecko provider contract and serves SEC EDGAR research snapshots separately.

## Install and verify

Use an arm64 Android device with an MWA-compatible wallet. Use [Fake Wallet](https://docs.solanamobile.com/) only on an isolated test emulator with disposable accounts. Never import an existing seed. Build with Node 24, npm, JDK 17, Android SDK platform 37, build tools 37.0.0, NDK 27.1.12297006 and CMake 3.22.1. Set ANDROID_HOME and JAVA_HOME and add platform-tools to PATH.

```sh
(cd backend && npm ci && npm test && node scripts/check-reads.mjs && node test/trade-live.mjs)
node backend/scripts/check-deployment.mjs
(cd mobile && npm ci && npx tsc --noEmit && npm run lint:check && npm test)
./scripts/release.sh
python3 scripts/audit.py artifacts/DeBro-1.5.2-arm64.apk
adb install -r artifacts/DeBro-1.5.2-arm64.apk
adb shell am start -n finance.debro.mobile/.MainActivity
```

To deploy from a dedicated project, run `cd backend`, `vercel link --project debro-mobile-api` and `vercel deploy --prod` with the intended team. For a new signing key, replace the public fingerprint in backend/lib/assetlinks.json with the SHA-256 from `apksigner verify --print-certs artifacts/DeBro-1.5.2-arm64.apk` run at repository root. The deployed /.well-known/assetlinks.json must return HTTP 200 and exactly application/json for Android verification.

The build signs the standalone ARM64 APK with a dedicated local hackathon key under ignored .local/signing. Protect this directory and retain it for upgrades. A new key cannot upgrade an existing installation. Use a separate owner-managed key and distribution review before public release. The audit script checks patterns in Git objects and decompressed APK entries. It cannot guarantee absence of every secret.

## Backend

The client pins the HTTPS origin in mobile/src/market.ts and the MWA identity in mobile/src/app/_layout.tsx. Deploy only backend/ as its own Vercel project. No shared database or web login is needed. Use [the server environment example](backend/.env.example). Set ORDER_TICKET_SECRET as a sensitive server variable generated from at least 32 random bytes. Optional COINGECKO_DEMO_API_KEY or COINGECKO_API_KEY (Pro), JUPITER_API_KEY and SOLANA_RPC_URL can replace public limits. No client credentials. Public wallet addresses sent for balances and orders are identifiers, never authorization. Treat RPC and hosting providers as able to observe public addresses and request metadata.

The guest portfolio uses confirmed Solana mainnet RPC, the chain clock, mint owner and decimals, and associated token accounts only. Non-associated holdings are excluded. Token-2022 scales use the exact binary multiplier ratio with integer arithmetic and floor rounding. The server checks spendability separately from displayed balances. Missing evidence blocks trading.

The isolated server retains the prior order code for rollback. Direct USDC swaps use Jupiter Swap V2 Metis ExactIn. An estimate has no transaction. A funded review requires a fresh balance, supported route, taker, ATA, simulation and fee checks. The server authenticates short-lived terms and the message digest. Execution requires the wallet signature on unchanged bytes and rechecks funds and validity. Confirmation requires confirmed or finalized RPC status. Never retry an ambiguous submission. Check the signature on Solana Explorer. No settlement is claimed by these read-only smoke tests.

The isolated integration branch `codex/mobile-integration` adds authenticated `GET /api/assets/history?asset=<assetId>&days=<1|7|30>` for the mobile chart and keeps existing managed order endpoints. Requests require a Privy bearer session, exact verified asset parameters, rate limits and bounded provider data. The Preview remains an independent Vercel project; no production web deployment, shared database or submitted app was changed.

## Provenance and eligibility

New mobile work began December 14, 2026. The original DeBro product predates this sprint. Its visual identity, verified catalog, amount semantics and safety checks informed the new native client and standalone API. No web production service was changed. Reference revisions are in PROGRESS.md. The [template license](mobile/LICENSE) is Apache-2.0. DeBro marks and the original app icon from debro-finance/debro-web are owner assets. Provider images remain with their respective owners. Dependency licenses and proprietary material require review before publication.

The [listing](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data) closes December 15 at 20:59:59 ART. Ask the organizers about the single-track rule given the prior entry. Only the owner may publish this repository, release the APK and submit the public demo.

## Android 1.4

The 1.4 release supports authenticated estimates while native execution is disabled. Portfolio values use the shared CoinGecko observations and verified mint quantities. When compatible evidence is missing or a multiplier changes, the affected value is unavailable. Holding rows show P&L and average buy price where supplied.

[Owner activation and funded acceptance](PROGRESS.md#14-release)
