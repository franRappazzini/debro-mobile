type AssetRef = { symbol: string; mint: string }
type Price = AssetRef & { price: number | null; updatedAt: number | null }
export type Balance = {
  symbol: string
  mint?: string
  program?: string
  decimals: number
  atoms: string | null
  amount: string | null
  multiplier: string | null
  spendableAtoms: string
  canReceive?: boolean
}

export type Snapshot = {
  wallet: string
  slot: number
  balances: Balance[]
  updatedAt: number
  validUntil: number
}

const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const token = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const token2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const isRaw = (v: unknown): v is string =>
  typeof v === 'string' && /^(0|[1-9]\d{0,19})$/.test(v) && BigInt(v) <= 18446744073709551615n

// Decode the mint's binary64 scale once. Never use floating-point arithmetic
// on raw balances, scaled quantities, cents or portfolio totals.
type Ratio = { n: bigint; d: bigint }
function quantity(balance: Balance): Ratio | null {
  const { atoms, multiplier } = balance
  if (
    !isRaw(atoms) ||
    typeof multiplier !== 'string' ||
    multiplier.length > 40 ||
    !/^\d+(\.\d+)?(e[+-]?\d+)?$/i.test(multiplier)
  )
    return null
  const bytes = new DataView(new ArrayBuffer(8))
  bytes.setFloat64(0, Number(multiplier))
  const high = BigInt(bytes.getUint32(0))
  const exponent = high >> 20n
  if (exponent === 0n || exponent >= 2047n) return null
  const n = BigInt(atoms) * ((1n << 52n) + ((high & 0xfffffn) << 32n) + BigInt(bytes.getUint32(4)))
  return exponent > 1075n ? { n: n << (exponent - 1075n), d: 1n } : { n, d: 1n << (1075n - exponent) }
}

function validBalance(b: Balance, catalog: AssetRef[]) {
  if (!b || !isRaw(b.spendableAtoms)) return false
  if (b.symbol === 'SOL') {
    if (b.decimals !== 9 || b.multiplier !== '1') return false
  } else if (b.symbol === 'USDC') {
    if (b.mint !== usdc || b.decimals !== 6 || b.program !== token || (b.amount !== null && b.multiplier !== '1'))
      return false
  } else if (
    b.decimals !== 8 ||
    b.program !== token2022 ||
    !catalog.some((a) => a.symbol === b.symbol && a.mint === b.mint)
  )
    return false
  if (b.amount === null)
    return b.multiplier === null && b.spendableAtoms === '0' && (b.atoms === null || isRaw(b.atoms))
  const amount = quantity(b)
  if (!amount || !isRaw(b.atoms) || BigInt(b.spendableAtoms) > BigInt(b.atoms)) return false
  const value = String(amount.n / amount.d).padStart(b.decimals + 1, '0')
  const expected = (value.slice(0, -b.decimals) + '.' + value.slice(-b.decimals)).replace(/\.?0+$/, '')
  return b.amount === expected
}

export function verifiedSnapshot(raw: unknown, wallet: string, catalog: AssetRef[], now: number): Snapshot {
  const snapshot = raw as Snapshot
  if (
    snapshot?.wallet !== wallet ||
    !Number.isSafeInteger(snapshot.slot) ||
    snapshot.slot <= 0 ||
    !Number.isSafeInteger(snapshot.updatedAt) ||
    !Number.isSafeInteger(snapshot.validUntil) ||
    snapshot.validUntil <= snapshot.updatedAt ||
    snapshot.validUntil - snapshot.updatedAt > 30000 ||
    snapshot.updatedAt > now + 5000 ||
    !Array.isArray(snapshot.balances) ||
    snapshot.balances.length !== catalog.length + 2 ||
    !snapshot.balances.every((b) => validBalance(b, catalog)) ||
    new Set(snapshot.balances.map((b) => b.symbol)).size !== catalog.length + 2
  )
    throw Error('Unverified wallet data')
  return snapshot
}

export function valuation(balance: Balance, asset: Price | undefined, now: number): Ratio | null {
  const price = asset?.price
  const stamp = asset?.updatedAt
  const amount = quantity(balance)
  if (
    !amount ||
    balance.amount === null ||
    balance.decimals !== 8 ||
    !asset ||
    asset.symbol !== balance.symbol ||
    balance.mint !== asset.mint ||
    !price ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !stamp ||
    now - stamp > 600000 ||
    stamp > now + 60000
  )
    return null
  const text = String(price)
  if (!/^\d{1,24}(\.\d{1,20})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  return { n: amount.n * BigInt(whole + fraction), d: amount.d * BigInt('1' + '0'.repeat(8 + fraction.length)) }
}

export function subtotal(values: (Ratio | null)[]) {
  let total = { n: 0n, d: 1n }
  // All denominators consist solely of factors of two and ten. Reduce as
  // each row is added so the catalog size does not inflate intermediates.
  for (const value of values) {
    if (!value) return null
    let a = total.d,
      b = value.d
    while (b) [a, b] = [b, a % b]
    total = { n: total.n * (value.d / a) + value.n * (total.d / a), d: total.d * (value.d / a) }
  }
  return total
}

export function usd({ n, d }: Ratio) {
  const cents = (n * 200n + d) / (2n * d)
  if (n > 0n && cents === 0n) return '<$0.01'
  const whole = String(cents / 100n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return '$' + whole + '.' + String(cents % 100n).padStart(2, '0')
}
