# DeBro Mobile

Native Android client for Solana xStocks. Private hackathon build. See [progress and verification](PROGRESS.md) before using. This project has no permission to sign on behalf of a wallet.

## Release candidate · December 14, 2026

[Standalone ARM64 APK](artifacts/DeBro-arm64.apk) · [52-second Android recording](artifacts/DeBro-demo.mp4) · [Live health](https://debro-mobile-api.vercel.app/api/health) · [Check results](evidence/checks.txt)

Artifact links are local to the build workspace. The binaries are excluded from Git. Replace those two links with owner-approved public links for submission. The app and API source revision is `3d65d859379fa11f86c78d6bb4da548129a7bf84`. Android package `finance.debro.mobile` version 1.0.0 requires Android 7 or newer and arm64-v8a. APK SHA-256 is `bf335ca08feed56b39921c2467b7e01300b4cf30debc4bec6ab9865e5971ecf4`.

| Markets | QR match | Portfolio | Unsigned buy |
|---|---|---|---|
| ![Market list](evidence/markets.png) | ![Apple xStock detail](evidence/qr-detail.png) | ![Empty test portfolio](evidence/portfolio.png) | ![Unsigned quote](evidence/estimate.png) |

### Demo walkthrough

1. Browse as a guest. Search for an asset, star it, and show the saved watchlist. All prices and changes are for Solana tokens.
2. In Settings, connect through MWA and approve the verification message. Show the verified result and the disposable wallet’s actual empty portfolio. Pull to refresh.
3. Scan [this AAPLx test QR](evidence/AAPLx-qr.png) with the rear camera. The app compares the raw address to a local mint allowlist and opens the matching detail screen. Touch the price chart and switch time ranges.
4. Select Buy and enter 10 USDC. Get estimate displays the scaled output, minimum, fee, slippage and countdown. Stop there. The demo never sends a trade.

The video uses an Android 15 emulator, a camera image input and a separately installed Fake Wallet. The backend provides live mainnet reads. The five assets are AAPLx, NVDAx, TSLAx, SPYx and QQQx. The app keeps an in-process wallet session and a persistent local watchlist. It uses camera verification as its mobile feature. There are no push alerts or background trades.

### Limits before use

The build passed native connection, local message verification, account switching, portfolio refresh, chart interaction, camera lookup and unsigned quotes. Live tests used empty disposable accounts. Funded simulation, transaction signing and settlement on mainnet remain unverified. Quotes can fail because of provider limits, issuer restrictions or an unsupported route. If an execution response is lost, the app persists the public signature for that wallet and blocks another swap until the status check resolves. A dropped transaction with no RPC status may stay blocked. Do not clear app data to retry it.

The live deployment uses public upstream limits and an isolated ticket secret. npm audit reports moderate transitive advisories in both dependency trees. Review these and the limitations in [the acceptance matrix](PROGRESS.md#acceptance-matrix) before distributing.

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
(cd mobile && npm ci && npx tsc --noEmit && npm run lint:check)
./scripts/release.sh
python3 scripts/audit.py artifacts/DeBro-arm64.apk
adb install -r artifacts/DeBro-arm64.apk
adb shell am start -n finance.debro.mobile/.MainActivity
```

To deploy from a dedicated project, run `cd backend`, `vercel link --project debro-mobile-api` and `vercel deploy --prod` with the intended team. For a new signing key, replace the public fingerprint in backend/lib/assetlinks.json with the SHA-256 from `apksigner verify --print-certs artifacts/DeBro-arm64.apk` run at repository root. The deployed /.well-known/assetlinks.json must return HTTP 200 and exactly application/json for Android verification.

The build signs the standalone ARM64 APK with a dedicated local hackathon key under ignored .local/signing. Protect this directory and retain it for upgrades. A new key cannot upgrade an existing installation. Use a separate owner-managed key and distribution review before public release. The audit script checks patterns in Git objects and decompressed APK entries. It cannot guarantee absence of every secret.

## Backend

The client pins the HTTPS origin in mobile/src/market.ts and the MWA identity in mobile/src/app/_layout.tsx. Deploy only backend/ as its own Vercel project. No shared database or web login is needed. Use [the server environment example](backend/.env.example). Set ORDER_TICKET_SECRET as a sensitive server variable generated from at least 32 random bytes. Optional COINGECKO_DEMO_API_KEY or COINGECKO_API_KEY (Pro), JUPITER_API_KEY and SOLANA_RPC_URL can replace public limits. No client credentials. Public wallet addresses sent for balances and orders are identifiers, never authorization. Treat RPC and hosting providers as able to observe public addresses and request metadata.

The portfolio uses confirmed Solana mainnet RPC, the chain clock, mint owner and decimals, and associated token accounts only. Non-associated holdings are excluded. Token-2022 scales use the exact binary multiplier ratio with integer arithmetic and floor rounding. The server checks spendability separately from displayed balances. Missing evidence blocks trading.

Direct USDC swaps use Jupiter Swap V2 Metis ExactIn. An estimate has no transaction. A funded review requires a fresh balance, supported route, taker, ATA, simulation and fee checks. The server authenticates short-lived terms and the message digest. Execution requires the wallet signature on unchanged bytes and rechecks funds and validity. Confirmation requires confirmed or finalized RPC status. Never retry an ambiguous submission. Check the signature on Solana Explorer. No settlement is claimed by these read-only smoke tests.

## Provenance and eligibility

New mobile work began December 14, 2026. The original DeBro product predates this sprint. Its visual identity, verified catalog, amount semantics and safety checks informed the new native client and standalone API. No web production service was changed. Reference revisions are in PROGRESS.md. The [template license](mobile/LICENSE) is Apache-2.0. DeBro marks and the original app icon from debro-finance/debro-web are owner assets. Provider images remain with their respective owners. Dependency licenses and proprietary material require review before publication.

The [listing](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data) closes December 15 at 20:59:59 ART. Ask the organizers about the single-track rule given the prior entry. Only the owner may publish this repository, release the APK and submit the public demo.
