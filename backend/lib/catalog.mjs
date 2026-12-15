// Public mint identities rechecked with xStocks on 2026-12-14.
// https://api.xstocks.fi/api/v2/public/assets/{symbol}
// Keep the first five entries stable for the original signed APK.
const token2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
export const equities = [
  ['AAPLx', 'Apple', 'apple-xstock', 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp'],
  ['NVDAx', 'NVIDIA', 'nvidia-xstock', 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'],
  ['TSLAx', 'Tesla', 'tesla-xstock', 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'],
  ['SPYx', 'SPDR S&P 500 ETF', 'sp500-xstock', 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', 'etf'],
  ['QQQx', 'Invesco QQQ ETF', 'nasdaq-xstock', 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ', 'etf'],
  ['GLDx', 'SPDR Gold Shares', 'gold-xstock', 'Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re', 'etf'],
  ['MSFTx', 'Microsoft', 'microsoft-xstock', 'XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX'],
  ['GOOGLx', 'Alphabet', 'alphabet-xstock', 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN'],
  ['AMZNx', 'Amazon', 'amazon-xstock', 'Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg'],
  ['METAx', 'Meta Platforms', 'meta-xstock', 'Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu'],
  ['MSTRx', 'Strategy', 'microstrategy-xstock', 'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ'],
  ['COINx', 'Coinbase', 'coinbase-xstock', 'Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu'],
  ['PLTRx', 'Palantir', 'palantir-xstock', 'XsoBhf2ufR8fTyNSjqfU71DYGaE6Z3SUGAidpzriAA4'],
  ['AMDx', 'AMD', 'amd-xstock', 'XsXcJ6GZ9kVnjqGsjBnktRcuwMBmvKWh8S93RefZ1rF'],
  ['NFLXx', 'Netflix', 'netflix-xstock', 'XsEH7wWfJJu2ZT3UCFeVfALnVA6CP5ur7Ee11KmzVpL']
].map(([symbol, name, id, mint, kind = 'stock']) => ({symbol, name, id, mint, kind, decimals: 8, program: token2022}))

export const legacyEquities = equities.slice(0, 5)
export const assets = [...equities, {
  symbol: 'USDC', name: 'USD Coin', id: 'usd-coin', decimals: 6,
  mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
}]
