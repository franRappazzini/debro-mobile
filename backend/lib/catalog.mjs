// Mainnet identities reviewed against issuer records and DeBro's 2026-12-01 registry.
// https://api.xstocks.fi/api/v2/public/assets/{symbol}
const token2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
export const equities = [
  ['AAPLx', 'Apple', 'apple-xstock', 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp'],
  ['NVDAx', 'NVIDIA', 'nvidia-xstock', 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh'],
  ['TSLAx', 'Tesla', 'tesla-xstock', 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'],
  ['SPYx', 'SPDR S&P 500 ETF', 'sp500-xstock', 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W'],
  ['QQQx', 'Invesco QQQ ETF', 'nasdaq-xstock', 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ']
].map(([symbol, name, id, mint]) => ({symbol, name, id, mint, decimals: 8, program: token2022}))

export const assets = [...equities, {
  symbol: 'USDC', name: 'USD Coin', id: 'usd-coin', decimals: 6,
  mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
}]
