import { units } from './platform.ts'
type Intent = { wallet: string; assetId: string; mint: string; direction: 'buy' | 'sell'; amount: string; key: string }
const hash = /^[a-f0-9]{64}$/
export function bindReview(r: any, i: Intent, now: number) {
  const t = r?.terms,
    d = t?.display,
    e = r?.providerEconomics
  if (
    !r ||
    !Object.entries(i).every(([k, v]) => r[k] === v) ||
    !r.managed ||
    r.canConfirm !== true ||
    !hash.test(r.commitment) ||
    !/^([a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(r.operationId) ||
    !Number.isSafeInteger(t?.expiresAt) ||
    !Number.isSafeInteger(r.presentedAt) ||
    r.presentedAt > now + 5000 ||
    ![d?.input, d?.output, d?.minimum].every(
      (n) => typeof n === 'string' && /^\d+(\.\d+)?$/.test(n) && /[1-9]/.test(n),
    ) ||
    ![t.inputAtoms, t.outputAtoms, t.minimumOutputAtoms].every(
      (n) => typeof n === 'string' && /^[1-9]\d{0,19}$/.test(n),
    ) ||
    BigInt(t.minimumOutputAtoms) > BigInt(t.outputAtoms) ||
    r.requestInputAtoms !== t.inputAtoms ||
    !['external', 'embedded'].includes(r.walletKind) ||
    e?.executionMode !== (r.walletKind === 'embedded' ? 'managed' : 'build') ||
    r.requestedSlippageBps !== 50 ||
    !Number.isInteger(r.slippageBps) ||
    r.slippageBps < 0 ||
    r.slippageBps > 50
  )
    throw Error('Invalid review')
  const expires = Math.min(t.expiresAt, r.presentedAt + 60000)
  if (expires <= now) throw Error('Expired')
  const fees: string[] = []
  const fields =
    e.executionMode === 'build'
      ? ['networkFeeLamports', 'rentFeeLamports']
      : ['signatureFeeLamports', 'prioritizationFeeLamports', 'rentFeeLamports', 'feeBps']
  for (const field of fields) {
    const value = e[field]
    if (!/^\d{1,20}$/.test(String(value))) throw Error('Incomplete fee information')
    fees.push(
      field === 'feeBps'
        ? 'Swap fee ' + Number(value) / 100 + '%'
        : ({
            networkFeeLamports: 'Network fee',
            rentFeeLamports: 'Account rent',
            signatureFeeLamports: 'Signature fee',
            prioritizationFeeLamports: 'Priority fee',
          }[field] ?? 'Fee') +
            ' ' +
            units(String(value), 9) +
            ' SOL',
    )
  }
  return {
    operationId: String(r.operationId),
    commitment: String(r.commitment),
    mode: String(e.executionMode),
    expires,
    fees: fees.join(' · '),
    input: String(d.input),
    output: String(d.output),
    minimum: String(d.minimum),
    slippage: Number(r.slippageBps),
  }
}

const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export async function estimate(
  get: (path: string) => Promise<any>,
  asset: { symbol: string; mint: string },
  side: Intent['direction'],
  amount: string,
  now = Date.now,
) {
  const assetId = asset.symbol.toLowerCase(),
    buy = side === 'buy'
  if (!(buy ? /^\d{1,20}(\.\d{1,6})?$/ : /^\d{1,20}(\.\d{1,8})?$/).test(amount) || !/[1-9]/.test(amount)) throw Error()
  const [whole, fraction = ''] = amount.split('.')
  const atoms = String(BigInt(whole + fraction.padEnd(6, '0')))
  const q = await get(
    'trading/quote?assetId=' +
      encodeURIComponent(assetId) +
      '&direction=' +
      side +
      '&slippageBps=50&' +
      (buy ? 'inputAtoms=' + atoms : 'inputQuantity=' + amount),
  )
  const d = q.displayAmounts
  const expires = Math.min(Date.parse(q.displayFreshUntil), Date.parse(d?.scaledUiEvidence?.verifiedUntil))
  const value = (row: any, cash: boolean) => {
    const v = cash ? row?.unscaled : row?.scaledUi
    if (row?.unit !== (cash ? 'native-usdc' : 'xstock') || typeof v !== 'string' || !/^\d+(\.\d+)?$/.test(v))
      throw Error()
    return v
  }
  if (
    q.network !== 'solana-mainnet' ||
    q.assetId !== assetId ||
    q.direction !== side ||
    q.inputMint !== (buy ? usdc : asset.mint) ||
    q.outputMint !== (buy ? asset.mint : usdc) ||
    (buy ? q.inputAtoms !== atoms : q.requestedInputQuantity !== amount) ||
    !(expires > now()) ||
    q.slippageBps !== 50
  )
    throw Error()
  return {
    input: value(d.input, buy),
    output: value(d.output, !buy),
    minimum: value(d.minimumOutput, !buy),
    expires,
    fee: typeof q.fees?.bps === 'number' ? q.fees.bps : null,
  }
}
