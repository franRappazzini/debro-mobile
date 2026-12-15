// Display-only projection of debro-app lib/portfolio/view.mts.
export type Position = {
  asset: { id: string; mint: string; verification: string }
  rawAmount: string
  baseAmount: string
  uiAmount: string
  multiplier: number
  decimals: number
}
export type MarketAsset = {
  network: string
  assetId: string
  mint: string
  priceScope: string
  priceFreshness: string
  statisticsFreshness: string
  indicativePriceUsd: string | null
  priceRetrievedAt?: number
  statisticsRetrievedAt?: number
  onchainValuation?: { rawSupply: string; normalizedSupply: string; priceUsd: string; fdvUsd: string }
}
function decimalAmount(atoms: bigint, decimals: number) {
  if (!decimals) return String(atoms)
  const digits = String(atoms).padStart(decimals + 1, '0')
  return (digits.slice(0, -decimals) + '.' + digits.slice(-decimals)).replace(/\.?0+$/, '')
}
export type MarketValuation = {
  price: number
  value: number
  /** The observation is past its freshness TTL but still inside display retention. */
  stale: boolean
  /** Retrieval time of the dataset that actually produced this valuation. */
  observedAt: number | null
  basis: 'market_price' | 'onchain'
}
/**
 * Indicative display valuation. A compatible observation that merely aged is
 * kept and marked stale instead of being blanked; it never becomes fresh, and
 * every identity, unit, multiplier and supply/FDV check still applies. Fresh
 * evidence wins over stale evidence, and the returned timestamp identifies
 * the dataset actually used.
 */
export function compatibleMarketValuation(position: Position, market: MarketAsset | undefined): MarketValuation | null {
  const matched =
    market?.network === 'solana-mainnet' &&
    market.assetId === position.asset.id &&
    position.asset.verification === 'verified' &&
    market.mint === position.asset.mint
      ? market
      : undefined
  if (
    !matched ||
    typeof position.rawAmount !== 'string' ||
    typeof position.baseAmount !== 'string' ||
    !/^(0|[1-9]\d*)$/u.test(position.rawAmount) ||
    BigInt(position.rawAmount) > BigInt(Number.MAX_SAFE_INTEGER)
  )
    return null
  const number = (value: string) => (/^(?:\d+)(?:\.\d+)?(?:e[+-]?\d+)?$/iu.test(value) ? Number(value) : NaN)
  const quantity = number(position.baseAmount),
    ui = number(position.uiAmount)
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(ui) || ui <= 0) return null
  const candidates: MarketValuation[] = []
  if (
    position.multiplier === 1 &&
    position.uiAmount === position.baseAmount &&
    matched.priceScope === 'individual_xstock' &&
    ['fresh', 'stale'].includes(matched.priceFreshness) &&
    matched.indicativePriceUsd !== null
  ) {
    const price = number(matched.indicativePriceUsd),
      value = quantity * price
    if (Number.isFinite(price) && price >= 0 && Number.isFinite(value))
      candidates.push({
        price,
        value,
        stale: matched.priceFreshness === 'stale',
        observedAt: matched.priceRetrievedAt ?? null,
        basis: 'market_price',
      })
  }
  const quote = matched.onchainValuation
  if (
    quote &&
    ['fresh', 'stale'].includes(matched.statisticsFreshness) &&
    Number.isInteger(position.decimals) &&
    position.decimals >= 0 &&
    position.decimals <= 255 &&
    /^(0|[1-9]\d{0,19})(?:\.0+)?$/u.test(quote.rawSupply) &&
    /^\d+(?:\.\d+)?$/u.test(quote.normalizedSupply)
  ) {
    const rawSupply = String(quote.rawSupply).split('.')[0]
    const canonical = (value: string) =>
      value
        .replace(/^0+(?=\d)/u, '')
        .replace(/(\.\d*?)0+$/u, '$1')
        .replace(/\.$/u, '')
    const basePrice = number(quote.priceUsd),
      supply = number(quote.normalizedSupply),
      fdv = number(quote.fdvUsd)
    const expected = basePrice * supply
    const value = quantity * basePrice,
      price = value / ui
    if (
      BigInt(rawSupply) !== BigInt(0) &&
      BigInt(rawSupply) <= BigInt('18446744073709551615') &&
      canonical(String(quote.normalizedSupply)) === decimalAmount(BigInt(rawSupply), position.decimals) &&
      canonical(position.baseAmount) === decimalAmount(BigInt(position.rawAmount), position.decimals) &&
      Number.isFinite(expected) &&
      expected > 0 &&
      Number.isFinite(fdv) &&
      fdv > 0 &&
      Math.abs(expected - fdv) <= Math.max(expected, fdv) * 0.000001 &&
      Number.isFinite(value) &&
      Number.isFinite(price)
    ) {
      candidates.push({
        price,
        value,
        stale: matched.statisticsFreshness === 'stale',
        observedAt: matched.statisticsRetrievedAt ?? null,
        basis: 'onchain',
      })
    }
  }
  // Prefer fresh evidence. Between equally aged observations, prefer the newer.
  candidates.sort(
    (left, right) => Number(left.stale) - Number(right.stale) || (right.observedAt ?? 0) - (left.observedAt ?? 0),
  )
  return candidates[0] ?? null
}
