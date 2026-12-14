# Progress — persistent handoff

Initialized on 2026-12-14. Status: documentation/bootstrap only; no app code, Android build, backend deployment or runtime testing yet.

## Next action
Read AGENTS.md, MISSION.md and ACCEPTANCE.md; inspect source repositories and local environment; scaffold official template; prove native wallet and produce first APK. Continue autonomously through P0.

## Environment / decisions
- Repository: franRappazzini/debro-mobile, private, main.
- Existing web submission must remain untouched. Reference debro-app gecko-mainnet and debro-web read-only.
- Native Expo/RN + MWA, mainnet market/trade intent; devnet test signing where supported.
- Exact template, backend/auth contract, Android environment and artifact strategy: pending inspection.
- Eligibility: owner to ask organizers whether native separate project is permitted after prior DeBro entry; do not claim confirmed.

## Milestone log
Append date/time, commit SHA, changed files, commands/results, artifact paths/checksums, next action. Keep concise; never overwrite important evidence.

## External blockers
None investigated yet. For each blocker give exact required owner action, reason, safe configuration name/location (not secret values), verification command and remaining independent work.

## Acceptance evidence
All items NOT RUN. Update as work progresses.

### Dec 14 · M0 environment
Base 06f95a6 on main. Darwin arm64, Node 24.22.3, npm, JDK 17 selected over default 27, Android SDK via Homebrew, adb devices empty, kern.hv_support=1. Local SDK/AVD under ignored .local. Deadline verified at https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data Dec 15 20:59:59 ART, freeze 17:59. Owner must clarify one-project rule before submitting.
CLI solana-mobile 0.7.0, NO_DNA=1 npx --yes solana-mobile@latest create mobile --template gh:solana-mobile/templates/mobile/expo-kit-wallet --pm npm --skip-git. Upstream solana-mobile/templates HEAD observed 44efac78c3391a896c84e4521917995bc7f057cf, Apache-2.0 mobile/LICENSE. Installed solana-mobile/solana-mobile-skills and coingecko/skills project-only via npx skills add ... -a codex -y. Isolated Vercel project debro-mobile-api created and sensitive ORDER_TICKET_SECRET piped from openssl rand. No deployment yet.
Read-only references franRappazzini/debro-app gecko-mainnet 4f110bbbfa321c6c0282804b61cf86c34c7e416f (Privy protected, use separate API), franRappazzini/debro-web main b03ffbeb6a7a329a5832f2134fba6d664050a063, local debro-finance/debro-web origin/main 4c6d3b9cc2a60b51b16c8a9e001c1bd9a0d02b6f for branding. Next build wallet APK, test Android.

### Wallet baseline
5657d5919072c4fcbccd02365cdcb9f01ef1c69e scaffold pushed. Replaced sample actions with devnet MWA connect, disconnect and ed25519-verified message. cd mobile && npx tsc --noEmit && npm run lint:check passed, npx expo export --platform android --max-workers 3 emitted 4.5 MB Hermes bundle. Prebuild successful, Gradle and SDK downloads running. No Android pass yet.

### Isolated backend
Wallet baseline fe011d415319ca7f1685ff999509be8e81c90870 pushed. Added backend/api with catalog, CG prices/history, chain-verified ATA balances and managed Jupiter order/execute/status. Vercel nodejs26 failed portfolio on rpc-websockets CJS loading uuid 14. Pinned uuid 11.1.1, redeployed to https://debro-mobile-api.vercel.app. node backend/scripts/check-deployment.mjs passed 200 health, five markets, AAPLx 7d and disposable portfolio after fix. cd backend && npm test 14/14, node scripts/check-reads.mjs live mainnet slot 481480309, node test/trade-live.mjs both unsigned directions passed. No funded swap. Next Android verification, full UI and integration.

### Dec 14 · HTTPS integration
4ed0ee5f693a0deac621761a16f3c3b13773152c read and execution API pushed. Added /api/estimate for non-signable public Jupiter quotes with verified scales. Deployed dpl_8xY72GWAXpDtB491QR4iWWkG97fd to debro-mobile-api.vercel.app. node backend/scripts/check-deployment.mjs passed health, five prices, AAPLx week, empty disposable mainnet portfolio, buy and sell estimates (200) and insufficient balance rejection on both orders (400). No signature or broadcast. python3 scripts/audit.py mobile/dist/_expo/static/js/android/*.hbc found no credential patterns in 179 Git objects or initial Hermes bundle. Gradle and AVD still downloading, first APK pending.

### M0 PASS · 0e68ea9966a34a7ce9c49eedb3e3e5af8fa26fbe
Dec 14 13:59 ART. mobile/android ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=4 succeeded in 16m19s. scripts/release.sh --sign-only verified v2/v3, artifacts/DeBro-devnet.apk SHA256 35e234664a965167b85c51e937b9c84811607d0490c63b284a0cc0015de4437a. adb -s emulator-5554 install -r and shell am start -W -n finance.debro.mobile/.MainActivity cold 1138ms. Android 35 ARM64 AOSP, 720x1440 @320dpi. Fake Wallet v1 debug SHA256 fef985bb36a33b1952504b6be3c7c8b16acc61deeed6dcd151f9d72f5685d150 installed separately. Connect wallet → Authorize → Sign verification message → Authorize → Signature verified. Local evidence .local/devnet.png. No broadcast. Fake Wallet reported custom URI verification failed, switching to HTTPS and Digital Asset Links. Next mainnet market, portfolio, QR and review UI.

### Mainnet UI · 2c0d920fe87a4c9a52f6656a19d4e244c5bbcc58
Release scripts/release.sh built successfully in 5m21s, SHA256 670fe6349eadac7a98eb3aecbd68b4e8eaba2975eb96c4547cf685463630466f. adb install --no-incremental -r and cold startup 861ms. Observed live market rows, touch chart, saved star, camera permission. python3 scripts/audit.py artifacts/DeBro-arm64.apk found no patterns across 219 Git objects and 1266 APK entries. First compact-screen test showed attribution below fold. Moved to header and rebuilt. HTTPS identity file deployed, Vercel dpl_68vrcKEp8yVAjTmQR4puRgzKj2yH. Next verify QR scan, wallet, trade guards and final artifact.

### 3180e419864fe669b75b701675aaea747b6e45d5 · Android integration
Standalone d98ca0defcb9498de7abfd6584c8268245fc97bcc46e54761481778120dc8be1. Cold start 751ms after emulator boot. AAPLx test QR image supplied to Android emulator camera via -camera-back imagefile, native scanner matched raw mint and opened 7D chart. Real HTTPS mainnet read of disposable address, USD subtotal $0.00, refresh changed 19:26:10 to 19:26:23 UTC. Buy 10 USDC returned a real unsigned estimate, showed expiry and rejected live order with insufficient funds. Initial connection decline needed two dismissals (Wallet UI authorization fallback), subsequent connect, disconnect and reconnect observed. Header fix on static assetlinks.json still included charset. Switched to /api/association rewrite and Buffer response dpl_6pKGcYQtGJQYG3zZF273oYUosDAn. curl returned application/json and Fake Wallet displayed Verification successful. No mainnet swap signed or sent. Next test multiple authorized accounts and capture final release evidence.
