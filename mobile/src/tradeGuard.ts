export type Side = 'buy' | 'sell'
export type Intent = { side: Side; symbol: string; wallet: string; amount: string }
export type Estimate = Omit<Intent, 'amount'> & {
  inputSymbol: string
  outputSymbol: string
  inputAmount: string
  outputAmount: string
  minOutputAmount: string
  feeSymbol: string
  feeBps: number
  slippageBps: number
  expiresAt: number
}
export type Order = Estimate & {
  transaction: string
  ticket: string
  networkFeeLamports: string
  rentFeeLamports: string
  priceImpact: number
}

export function validAmount(amount: string, symbol: string) {
  return (
    typeof amount === 'string' &&
    /^(0|[1-9]\d{0,19})(\.\d{1,8})?$/.test(amount) &&
    (symbol !== 'USDC' || (amount.split('.')[1]?.length ?? 0) <= 6) &&
    /[1-9]/.test(amount)
  )
}

function units(amount: string) {
  const [whole, fraction = ''] = amount.split('.')
  return BigInt(whole + fraction.padEnd(8, '0'))
}

export function current(q: Estimate, wallet: string | undefined, chain: string, now: number) {
  return wallet === q.wallet && chain === 'solana:mainnet' && q.expiresAt > now && q.expiresAt <= now + 30000
}

export function validQuote(raw: unknown, intent: Intent, review: boolean, now: number): raw is Estimate | Order {
  if (!raw || typeof raw !== 'object') return false
  const q = raw as Order
  const input = intent.side === 'buy' ? 'USDC' : intent.symbol
  const output = intent.side === 'buy' ? intent.symbol : 'USDC'
  if (
    !Number.isSafeInteger(q.expiresAt) ||
    !current(q, intent.wallet, 'solana:mainnet', now) ||
    q.side !== intent.side ||
    q.symbol !== intent.symbol ||
    q.inputSymbol !== input ||
    q.outputSymbol !== output ||
    !validAmount(intent.amount, input) ||
    !validAmount(q.inputAmount, input) ||
    !validAmount(q.outputAmount, output) ||
    !validAmount(q.minOutputAmount, output) ||
    units(q.inputAmount) > units(intent.amount) ||
    (input === 'USDC' && units(q.inputAmount) !== units(intent.amount)) ||
    units(q.minOutputAmount) > units(q.outputAmount) ||
    !Number.isInteger(q.feeBps) ||
    q.feeBps < 0 ||
    q.feeBps > 50 ||
    q.feeSymbol !== 'USDC' ||
    q.slippageBps !== 50
  )
    return false
  if (!review) return !('ticket' in q) && !('transaction' in q)
  return (
    typeof q.ticket === 'string' &&
    q.ticket.length <= 3000 &&
    /^[\w-]+\.[\w-]{43}$/.test(q.ticket) &&
    typeof q.transaction === 'string' &&
    q.transaction.length <= 1644 &&
    /^[\w+/]+={0,2}$/.test(q.transaction) &&
    Number.isFinite(q.priceImpact) &&
    Math.abs(q.priceImpact) <= 3 &&
    typeof q.networkFeeLamports === 'string' &&
    /^\d{1,7}$/.test(q.networkFeeLamports) &&
    BigInt(q.networkFeeLamports) >= 5000n &&
    BigInt(q.networkFeeLamports) <= 1005000n &&
    typeof q.rentFeeLamports === 'string' &&
    /^\d{1,7}$/.test(q.rentFeeLamports) &&
    BigInt(q.rentFeeLamports) <= 5000000n
  )
}

export function settlement(raw: unknown, expected: string) {
  const result = raw as { signature?: string; status?: unknown } | null
  if (result?.signature === expected && (result.status === 'confirmed' || result.status === 'failed'))
    return result.status
  return 'unknown'
}

// Invalidating the view must prevent already-running requests from proceeding
// to a later step, even after a wallet switches away and back again.
export class TradeGate {
  private revision = 0
  private locked = false
  private review?: Order
  setReview(order: Order | undefined) {
    this.review = order
  }
  isReviewed(order: Order) {
    return this.review === order
  }
  begin() {
    if (this.locked) return undefined
    this.locked = true
    return this.revision
  }
  active(token: number) {
    return this.locked && token === this.revision
  }
  invalidate() {
    this.revision++
  }
  finish() {
    this.locked = false
    this.invalidate()
  }
}
