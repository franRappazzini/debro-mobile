# Mobile implementation handoff

The rollback APK remains at artifacts/DeBro-arm64.apk, SHA-256 bf335ca08feed56b39921c2467b7e01300b4cf30debc4bec6ab9865e5971ecf4. Tested source 3d65d859379fa11f86c78d6bb4da548129a7bf84. Prior devnet message check at 0e68ea9966a34a7ce9c49eedb3e3e5af8fa26fbe. Template CLI 0.7.0, solana-mobile/templates 44efac78c339 (Apache-2.0).

Dec 14 sprint. Checkpoint 9e1d6f4786b5909bd35d201914102a4b9fe37f8f preserves inherited API v2 work. Its expanded snapshot contract is absent from production. Keep the deployed v1 service and corresponding client decoder together. No deployment changes. Reference debro-app gecko-mainnet ecb7b2b1c6845f0c9da30373e42d90e6d7b63ed6. Projected symbol, display name, classification and mint from lib/market-data/verified-assets.mts. All 108 identities are packaged, five have isolated guest coverage. The shared catalog answered 401 without authentication.

Local verification with Node 24 and JDK 17. Mobile typecheck, lint and seven tests passed. Backend 14 tests passed. node backend/scripts/check-deployment.mjs returned 200 for health, markets, history, portfolio and both estimates, 400 insufficient funds on both empty-wallet order requests. No signing or submission. Standalone build in progress.

Fallback 1761c2f995898369c606e8e9886ec27e0006329e pushed. artifacts/DeBro-1.1-arm64.apk code 2 SHA-256 9c705836e7be5c84320cec028a01c55d5efb9361f12bd540d66bfaa32a480898. Installed over code 1 and observed cold startup in 505 ms and live markets on DeBro35. Existing AAPLx favorite survived.

The gated Privy implementation uses the same DeBro app identity, existing-user email OTP, SDK storage and logout, bearer session validation, mainnet association, selected-wallet portfolio, P&L and individual price references. See README for dashboard and verification steps. No Android client identifiers were configured. Guest GETs returned 401 on /api/auth/session, /api/portfolio?view=association, /api/portfolio, /api/assets/catalog and /api/assets/market-data?asset=aaplx. The history route passes only a web cookie to its protected handler. No token forwarding workaround. No shared order changes, secondary ledger or database access.
