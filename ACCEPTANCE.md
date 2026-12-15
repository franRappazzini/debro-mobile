# Android 1.5 acceptance

| Area | Result | Evidence |
|---|---|---|
| Signed APK | PASS (install/cold start) | ARM64 1.5.0 code 7 from `3e3eaa9`, v2/v3 signatures, certificate matches 1.4.0, SHA-256 `aa5b8115b7247429ec35ca52c3d2b023ab0b0d23302e887f1eb1eb87b6f30513`; upgraded on emulator-5554 and cold-started in 1236 ms to sign-in; audit only known jose PKCS8 literal. See [PROGRESS.md](PROGRESS.md#15-release) |
| Static and regression checks | PASS | Mobile typecheck, lint, formatting and 21 tests; 14 guest API tests; 880 integration tests passed, 39 skipped |
| Authenticated chart history | CONTRACT VERIFIED | Exact asset/mint/range validation and bounded positive points covered by mobile and integration tests. Preview returns JSON 401 without credentials |
| Company Research | CONTRACT VERIFIED | Complete compact SEC schema including derived metric keys and `not_meaningful`; all 12 integration normalization fixtures parsed. Preview returns JSON 401 without credentials |
| Native bottom sheet | COMPILED / STATIC REVIEW | Reanimated/Gesture Handler sheet wraps the existing unchanged review, sign and status flow; live wallet review not run |
| Preview access | PASS | Isolated Preview internet reachable with Deployment Protection disabled per approved runbook; readiness `ledger-compatible`; auth/history/fundamentals return JSON 401 |
| Portfolio | OFFLINE VERIFIED | Exact mint and on-chain supply/FDV checks, scaled valuation and incompatible evidence rejection. Physical checks apply to prior releases |
| Live authenticated history and research | BLOCKED | Requires the Owner's existing Privy session on a device; no OTP requested and no owner credential used |
| Mainnet transactions | NOT RUN | Trading flag remains false; funded Owner acceptance only |

[Activation and release evidence](PROGRESS.md#15-release)
