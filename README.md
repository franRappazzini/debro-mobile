# DeBro Mobile

**Invest in tokenized stocks and ETFs on Solana, directly from your mobile wallet.**

DeBro Mobile is the native Android client of [DeBro](https://debro.finance), built for the Solana Mobile Seeker ecosystem. It brings market discovery, company research, portfolio tracking and wallet-controlled xStocks trading into one investing experience on Solana Mainnet.

[Watch demo video](https://demo-mobile.debro.finance) · [Download Android APK](https://github.com/franRappazzini/debro-mobile/releases/latest) · [DeBro Web](https://app.debro.finance) · [Website](https://debro.finance) · [Learn](https://debro.finance/learn)

## Try the app

1. Download the APK from the [latest GitHub release](https://github.com/franRappazzini/debro-mobile/releases/latest).
2. Install it on an ARM64 Android device with an MWA-compatible Solana wallet, such as Phantom or Solflare. Allow installation from this source if Android prompts you.
3. Open DeBro, tap **Connect Wallet**, and approve the connection and sign-in requests in your wallet.
4. Explore Markets, open an xStock, view its chart and company research, or check Portfolio.
5. To trade, select Buy or Sell, enter an amount, review the order and approve the transaction in your wallet.

Trading runs on **Solana Mainnet** and uses real funds. A compatible wallet with sufficient USDC or xStocks and SOL for applicable fees is required to trade. Market discovery and research do not require a funded wallet. If an order is awaiting confirmation, check its status rather than submitting a duplicate.

No Expo Go, local server or API keys are required to use the published APK.

The public hackathon release is tagged `v1.0.0`; its APK contains mobile build **1.6.6 (versionCode 16)**. The published asset's SHA-256 matches the build recorded in [PROGRESS.md](PROGRESS.md#166-legacy-outstanding-order-loop). A checksum file is included in the release.

## Features

- Discover 108 catalogued xStocks, including tokenized equities and ETFs, with search and watchlists.
- Live indicative token prices, 24-hour changes and interactive 1D, 7D and 30D historical charts powered by CoinGecko.
- Company Research with annual, quarterly and TTM financial metrics and SEC EDGAR filings where available.
- Wallet-scoped holdings, USDC and SOL balances, valuations, average entry prices, P&L and transaction history.
- Native Buy/Sell bottom sheet with available balances, 25/50/75/100% amount shortcuts, order review and wallet signing.
- Mainnet execution through Jupiter, automatic confirmation polling, outstanding-order recovery and explorer links after verified settlement.

Unavailable data is labelled as such. Market prices are indicative, not executable swap quotes.

## Screenshots

Captured on an Android emulator during an earlier Fake Wallet test. These are not screenshots of the published APK and do not show a signed or submitted trade.

| Markets | xStock price chart | Test wallet portfolio |
| --- | --- | --- |
| <img src="evidence/markets.png" alt="Markets view with xStock prices and 24-hour changes" width="220"> | <img src="evidence/detail.png" alt="AAPLx detail with the seven-day price chart" width="220"> | <img src="evidence/portfolio.png" alt="Portfolio for an unfunded test wallet" width="220"> |

## How Solana Mobile is used

DeBro uses **Solana Mobile Wallet Adapter (MWA)** for both wallet authentication and transaction signing. The mobile app was scaffolded with the official [Solana Mobile Expo Kit Wallet template](https://github.com/solana-mobile/templates/tree/44efac78c3391a896c84e4521917995bc7f057cf/mobile/expo-kit-wallet) on December 14, 2026.

The dependency lockfile includes:

| Package | Locked version |
| --- | --- |
| `@solana-mobile/mobile-wallet-adapter-protocol` | 3.0.3 |
| `@solana-mobile/mobile-wallet-adapter-protocol-kit` | 3.0.3 |
| `@wallet-ui/react-native-kit` | 4.4.2 |

The main integration points are:

- [MobileWalletProvider](mobile/src/app/_layout.tsx): native MWA provider configured for Solana Mainnet.
- [Wallet authentication](mobile/src/Account.tsx): one-button connection, Sign-In With Solana (SIWS), local Ed25519 signature verification and Privy session authentication. No email login is required.
- [Transaction signing](mobile/src/ManagedTrade.tsx): reviewed transactions are signed through MWA using `signTransactions()`; the shared backend verifies the signed packet and handles submission and reconciliation.

Private keys remain in the user's wallet. DeBro does not sign external-wallet transactions on the user's behalf. Phantom sign-in and live Mainnet trading were verified on a physical Android device by the project owner. Physical Seeker / Seed Vault Wallet testing has not yet been performed.

## How CoinGecko is used

[Powered by CoinGecko API](https://www.coingecko.com/en/api).

CoinGecko supplies the core market-data experience: token prices, changes, images, historical price series and market observations used for portfolio valuations. The backend maps verified Solana mint addresses to CoinGecko asset IDs and validates, caches and rate-limits provider responses.

The interactive charts use CoinGecko historical prices for the selected xStock, not synthetic data. SEC EDGAR supplies separate company fundamentals; Jupiter supplies executable trading routes and quotes.

## Architecture

| Component | Responsibility |
| --- | --- |
| `mobile/` | React Native / Expo Android app, native wallet interaction, markets, research, portfolio and order UI |
| Shared DeBro backend | Privy-authenticated market and portfolio reads, verified balances, trading policy and the existing transaction ledger |
| Mobile integration backend | Isolated Vercel deployment of the `debro-app` integration branch, providing authenticated historical charts, research and mobile trading endpoints |
| `backend/` | Earlier standalone mobile API retained for limited market coverage, MWA app identity and compatibility/testing; not the active authenticated trading engine |

The mobile integration reuses the existing DeBro transaction lifecycle instead of creating a separate trading engine or ledger. Trading checks wallet ownership, exact token quantities, fees, expiry and transaction effects. Submitted orders are reconciled before being reported as finalized. An uncertain submission is never automatically resubmitted.

Provider API keys, database credentials and Privy server secrets stay on the backend.

## Development

### Requirements

- Node.js 24 and npm.
- JDK 17 and Android SDK platform 37.
- Android build tools 37.0.0, NDK 27.1.12297006 and CMake 3.22.1.
- `ANDROID_HOME` and `JAVA_HOME` configured, with Android platform-tools on PATH.
- ARM64 Android device or emulator. Use an isolated emulator and disposable accounts for Fake Wallet testing.

### Setup and tests

```bash
git clone https://github.com/franRappazzini/debro-mobile.git
cd debro-mobile

cd mobile
npm ci
npx tsc --noEmit
npm run lint:check
npm test
```

The tests and static checks above do not require a funded wallet. A native build is required for MWA; Expo Go is not supported.

For authenticated local development, copy the [Android environment template](mobile/.env.example) to the ignored `mobile/.env.local`. From the `mobile/` directory:

```bash
cp -n .env.example .env.local
```

Fill in the public app and Android client IDs from an authorized Privy configuration, and set the integration origin to the approved HTTPS host in [platform.ts](mobile/src/platform.ts). Full authenticated functionality requires access to the matching backend and Privy configuration. The published APK already has its client configuration and does not need this file.

Expo bundles `EXPO_PUBLIC_*` values into the app. Never put server secrets or provider API keys in this file. The [standalone backend template](backend/.env.example) is separate and is not needed to install the APK or run the mobile tests.

From the `mobile/` directory, launch a native development build on a connected Android device:

```bash
npm run android
```

### Build a standalone APK

From the repository root, with the Android build environment configured and mobile dependencies installed:

```bash
./scripts/release.sh
adb install -r artifacts/DeBro-1.6.6-arm64.apk
```

The release script builds and signs an ARM64 APK. A local signing key is generated if none exists; keep it private. Only APKs signed with the same certificate can upgrade an existing installation. Local artifacts and signing files are excluded from Git.

## Hackathon scope and verification

DeBro existed before the hackathon. The native Android application, Solana Mobile Wallet Adapter integration, native wallet-only sign-in, mobile investing experience, interactive mobile charts and research, and the dedicated mobile backend integration were developed during the mobile sprint beginning **December 14, 2026**. The project reuses DeBro's existing brand, catalog, backend and trading infrastructure.

The original scaffold command is recorded for provenance (do not rerun it over the existing checkout):

```bash
NO_DNA=1 npx --yes solana-mobile@latest create mobile --template gh:solana-mobile/templates/mobile/expo-kit-wallet --pm npm --skip-git
```

The release record for 1.6.6 reports 44 passing mobile tests, 7 passing targeted backend regression tests, successful typecheck and mobile lint, and a signed Android APK. See [PROGRESS.md](PROGRESS.md#166-legacy-outstanding-order-loop) for build checks, deployment revisions, limitations and verification history.

[Hackathon listing](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data)

## License and attribution

The original Solana Mobile scaffold is provided under its [Apache-2.0 template license](mobile/LICENSE). DeBro branding and provider assets retain their respective ownership. See the dependency licenses for third-party software terms.
