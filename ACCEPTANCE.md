# Android 1.5.1 acceptance

| Area | Result | Evidence |
|---|---|---|
| Signed APK | PASS (install/cold start) | ARM64 1.5.1 code 8 from updated mobile main, v2/v3 signatures, certificate matches 1.5.0/1.4.0/1.3.0, SHA-256 `46c3a09729e4a65440e8d314aaf72a176fd167ffdc153c002593f2ba30e5b33b`; upgraded on emulator-5554; audit only known jose PKCS8 literal. See [PROGRESS.md](PROGRESS.md#151-polish-release) |
| Static and regression checks | PASS | Mobile typecheck, lint, formatting and 21 tests; 14 guest API tests; 880 integration tests passed, 39 skipped |
| Authenticated chart history | CONTRACT VERIFIED | Exact asset/mint/range validation and bounded positive points covered by mobile and integration tests. Preview returns JSON 401 without credentials |
| Company Research | CONTRACT VERIFIED | Complete compact SEC schema including derived metric keys and `not_meaningful`; all 12 integration normalization fixtures parsed. Preview returns JSON 401 without credentials |
| Native bottom sheet | COMPILED / STATIC REVIEW | Reanimated/Gesture Handler sheet wraps the existing unchanged review, sign and status flow; live wallet review not run |
| Preview access | PASS | Isolated Preview internet reachable with Deployment Protection disabled per approved runbook; readiness `ledger-compatible`; auth/history/fundamentals return JSON 401 |
| Portfolio UI | PASS | Holdings/History tabs, xStocks value separate from wallet value, improved holding rows with valuations/P&L, redesigned history list with logos, Buy/Sell labels, quantities, USD amounts, dates, dividers, expandable details with signature/explorer link |
| Asset Detail UI | PASS | Company Research in key-metrics grid and expandable Income Statement/Balance Sheet/Cash Flow/SEC Filings, B/M notation, verified mint in collapsed Token Information, improved spacing/hierarchy/readability |
| Live authenticated history and research | BLOCKED | Requires the Owner's existing Privy session on a device; no OTP requested and no owner credential used |
| Mainnet transactions | NOT RUN | Trading flag remains false; funded Owner acceptance only |

[Activation and release evidence](PROGRESS.md#151-polish-release)
