import { useQuery, useQueryClient } from '@tanstack/react-query'
import { integrationOrigin, positions, PlatformError } from './platform'
import { useCallback, useRef, useState, useEffect, useLayoutEffect } from 'react'
import { Keyboard, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { getBase64Decoder, getBase64Encoder } from '@solana/kit'
import { useSession } from './session'
import { s, red, navy } from './components'
import type { Asset } from './market'
import { validAmount, type Side } from './tradeGuard'
import { signManaged, signVerified, signedTransactionBytes, WalletNotice } from './tradeSigning'
import { bindReview, estimate } from './managed'
import { percentOfAmount, percentOfScaledQuantity } from './orderAmounts'
import { Wallet } from './wallet'

class TradeNotice extends Error {}

type OperationView = {
  id: string
  assetId?: string
  status: string
  stage?: string
  submittedAt?: number
  settlement?: {
    direction?: string
    input?: string
    output?: string
    nativeCosts?: string
    additional?: string | null
    sponsored?: boolean
  }
  summary?: { direction?: string; input?: string; output?: string }
  signature: string | null
  uncertain: boolean
  expiredUnsubmitted?: boolean
  providerMessage?: string
}
const settled = (status?: string) => !!status && ['finalized', 'failed', 'expired'].includes(status)

// Only sanitized server codes and the API's user-facing message are shown.
function describe(error: unknown, action: string) {
  if (error instanceof TradeNotice || error instanceof WalletNotice) return error.message
  if (error instanceof PlatformError) {
    if (error.status === 401) return 'Session expired. Sign in again.'
    if (error.status === 429) return 'Too many attempts. Wait a minute and try again.'
    if (error.detail) return error.detail
    if (error.code === 'order_unavailable' && (error.reason || error.diagnostic))
      return (
        'Order unavailable (' +
        (error.reason || error.diagnostic) +
        '). Review again for a current order.'
      )
    if (error.code === 'review_unavailable') {
      const why = error.diagnostic || error.reason
      return why
        ? 'Review unavailable (' + why + '). Check funds, amount and service availability.'
        : 'Review unavailable. Check funds, amount and service availability.'
    }
    return 'DeBro returned ' + (error.code || 'an error') + ' (' + error.status + '). Try again shortly.'
  }
  if (error instanceof TypeError) return 'No connection to DeBro. Check your network and try again.'
  return action === 'estimate'
    ? 'No current quote. Check the amount or try again later.'
    : action === 'review'
      ? 'Review unavailable. Check funds, amount and service availability.'
      : 'No confirmed outcome. Check order status before retrying.'
}

export default function ManagedTrade({
  asset,
  side,
  close,
  initialAmount = '',
}: {
  asset: Asset
  side: Side
  close: () => void
  initialAmount?: string
}) {
  const cache = useQueryClient()
  const { wallet, client, embedded, kind, id, scope } = useSession()!
  const mwa = useMobileWallet()
  const assetId = asset.symbol.toLowerCase()
  const [amount, edit] = useState(initialAmount)
  const [quote, setQuote] = useState<Awaited<ReturnType<typeof estimate>>>()
  const [review, show] = useState<ReturnType<typeof bindReview>>()
  const [busy, setBusy] = useState(false),
    [notice, tell] = useState(''),
    [pending, hold] = useState(''),
    [operation, setOperation] = useState<OperationView | null>(null),
    [confirming, setConfirming] = useState(false),
    [cooldown, setCooldown] = useState(0),
    [info, inform] = useState(''),
    [prepared, canDismiss] = useState(false)
  const [now, tick] = useState(Date.now)
  const flight = useRef<AbortController | null>(null)
  const attempt = useRef('')
  // Last legacy terminal operation already surfaced; never recover it twice.
  const recovered = useRef('')
  useLayoutEffect(
    () => () => {
      flight.current?.abort()
    },
    [],
  )
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])
  const input = side === 'buy' ? 'USDC' : asset.symbol,
    output = side === 'buy' ? asset.symbol : 'USDC'
  const balances = useQuery({
    queryKey: ['holdings', id, scope, wallet, 'mainnet'],
    enabled: !!wallet && !!scope,
    gcTime: 300000,
    staleTime: 30000,
    refetchOnMount: 'always',
    // Spendable evidence expires after 60s; keep it authoritative while open.
    refetchInterval: 45000,
    refetchIntervalInBackground: false,
    retry: 3,
    retryDelay: (attempt) => Math.min(15000, 1000 * 2 ** attempt),
    queryFn: async ({ signal }) => positions(await client(signal), wallet),
  })
  const fresh = !!balances.data && !balances.isError && now - balances.data.at < 60000
  const available = fresh ? balances.data!.availableUsdc : null
  const position = fresh
    ? balances.data!.rows.find(
        (row) => row.symbol === asset.symbol && (row.expires === undefined || row.expires > now),
      )
    : undefined
  const sellAvailable = position?.amount ?? null
  const spendable = side === 'buy' ? available : sellAvailable
  const spendableUnit = side === 'buy' ? 'USDC' : asset.symbol
  function percentAmount(percent: number) {
    if (side === 'buy') return available ? percentOfAmount(available, 6, percent) : ''
    return position?.rawAtoms && position.multiplier !== null
      ? percentOfScaledQuantity(position.rawAtoms, position.multiplier, 8, percent)
      : ''
  }
  const signer = embedded?.find((w) => w.address === wallet)
  const external = () => mwa.chain === 'solana:mainnet' && mwa.store.$selectedAccount.get()?.address === wallet
  const clientRef = useRef(client)
  const live = useRef({ review: false, busy: false })
  useEffect(() => {
    clientRef.current = client
    live.current = { review: !!review, busy }
  }, [client, review, busy])
  const apply = useCallback(
    (r: any) => {
      if (!r || typeof r.operationId !== 'string' || !r.operationId) throw Error('Operation reference missing')
      const status = typeof r.status === 'string' ? r.status : 'pending'
      const done = settled(status)
      const provider = r.providerResult && typeof r.providerResult === 'object' ? r.providerResult : {}
      const signature =
        [provider.signature, r.signature].find(
          (value) => typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,100}$/.test(value),
        ) ?? null
      setOperation({
        id: r.operationId,
        assetId: typeof r.assetId === 'string' ? r.assetId : undefined,
        status,
        stage: typeof r.stage === 'string' ? r.stage : undefined,
        submittedAt: typeof r.submittedAt === 'number' ? r.submittedAt : undefined,
        settlement: r.settlement && typeof r.settlement === 'object' ? r.settlement : undefined,
        summary: r.summary && typeof r.summary === 'object' ? r.summary : undefined,
        signature,
        uncertain: r.uncertain === true,
        expiredUnsubmitted: r.expiredUnsubmitted === true,
        providerMessage:
          typeof r.providerMessage === 'string' ? r.providerMessage.slice(0, 160) : undefined,
      })
      hold(done ? '' : r.operationId)
      setConfirming(!done)
      canDismiss(status === 'prepared')
      if (done) attempt.current = ''
      // An abandoned unsigned order no longer blocks the wallet: give the form
      // back automatically, keeping whatever amount the user had entered.
      if (
        done &&
        status !== 'finalized' &&
        typeof r.submittedAt !== 'number' &&
        ['unavailable', 'reviewed', 'approved'].includes(String(r.providerStatus))
      ) {
        setOperation(null)
        hold('')
        setConfirming(false)
        inform('Previous unsigned order cleared. Review your order again.')
        return
      }
      // A finalized order changes holdings, spendable balances, P&L and history.
      if (status === 'finalized')
        for (const queryKey of [['holdings'], ['pnl'], ['history'], ['portfolio', wallet]])
          void cache.invalidateQueries({ queryKey })
    },
    [cache, wallet],
  )
  // Recover the wallet-wide blocking order when the sheet is reopened, before
  // any new order. A blocking order may belong to another asset.
  async function recover() {
    try {
      const get = await clientRef.current(new AbortController().signal, true)
      const r = await get('trading/canary-operation', { wallet, action: 'current' })
      if (typeof r?.operationId === 'string' && r.operationId) {
        inform('')
        apply(r)
      }
    } catch {
      // Recovery is best effort; the manual review flow is unaffected.
    }
  }
  useEffect(() => {
    if (!integrationOrigin || !wallet || !scope) return
    const ctl = new AbortController()
    void (async () => {
      try {
        const get = await clientRef.current(ctl.signal, true)
        const r = await get('trading/canary-operation', { wallet, action: 'current' })
        if (ctl.signal.aborted || live.current.review || live.current.busy) return
        if (typeof r?.operationId === 'string' && r.operationId) apply(r)
      } catch {
        // Recovery is best effort; the manual review flow is unaffected.
      }
    })()
    return () => ctl.abort()
  }, [wallet, scope, apply])
  // Bounded-backoff status polling after submission. It never resubmits or
  // releases a reservation; only verified server reconciliation changes state.
  const statusQuery = useQuery({
    queryKey: ['operation-status', wallet, pending],
    enabled: confirming && !busy && !!pending && !!integrationOrigin && !!scope,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const get = await client(signal, true)
      const r = await get('trading/canary-operation', { wallet, action: 'status', operationId: pending })
      if (!r || r.operationId !== pending) throw Error('Operation changed')
      apply(r)
      return r
    },
    refetchInterval: (query) => {
      const r = query.state.data as { status?: string } | undefined
      if (!r || settled(r.status)) return false
      const base = r.status === 'pending' ? 2500 : 5000
      return Math.min(16000, base * 2 ** Math.min(query.state.fetchFailureCount, 3))
    },
    retry: 4,
    retryDelay: (count) => Math.min(16000, 1500 * 2 ** count),
  })
  function resetOperation() {
    setOperation(null)
    hold('')
    setConfirming(false)
    inform('')
    attempt.current = ''
  }
  async function run(action: 'estimate' | 'review' | 'sign' | 'status' | 'dismiss') {
    if (flight.current || !wallet) return
    Keyboard.dismiss()
    const ctl = new AbortController()
    flight.current = ctl
    setBusy(true)
    tell('')
    inform('')
    let submissionStarted = false
    try {
      setQuote(undefined)
      if (action === 'estimate') {
        setQuote(await estimate(await client(ctl.signal), asset, side, amount))
        return
      }
      const get = await client(ctl.signal, true)
      const op = (action: string, extra = {}) => get('trading/canary-operation', { wallet, action, ...extra })
      const result = (r: any) => apply(r)
      if (action === 'status' || action === 'dismiss') {
        const response = await op(action, { operationId: pending })
        if (response.operationId !== pending) throw Error()
        result(response)
        return
      }
      if (action === 'review') {
        const existing = await op('current', { assetId })
        if (typeof existing?.operationId === 'string') {
          // A legacy terminal operation is only returned while the server still
          // considers it blocking. Surface it once and never loop on the same id.
          if (existing.expiredUnsubmitted === true && recovered.current === existing.operationId) return
          recovered.current = existing.expiredUnsubmitted === true ? existing.operationId : ''
          result(existing)
          return
        }
        if (existing?.operationId !== null) throw new TradeNotice('Order state unavailable. Try again.')
        // Authoritative evidence says nothing blocks: clear any stale terminal
        // operation and its idempotency key, keeping amount, asset and side.
        recovered.current = ''
        if (operation && settled(operation.status)) resetOperation()
        attempt.current ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
          n.toString(16).padStart(2, '0'),
        ).join('')
        const intent = { wallet, assetId, direction: side, amount, key: attempt.current }
        const r = await get('trading/mobile-review', intent)
        try {
          show(bindReview(r, { ...intent, mint: asset.mint }, Date.now()))
        } catch (error) {
          throw new TradeNotice(
            error instanceof Error && error.message.length < 80
              ? 'Review rejected: ' + error.message
              : 'Review could not be verified. Nothing was signed.',
          )
        }
        return
      }
      if (!review) return
      const { operationId, commitment, mode, expires } = review
      const ensure = () => {
        if (ctl.signal.aborted) throw new TradeNotice('Request cancelled. Nothing was submitted.')
        if (Date.now() >= expires) throw new TradeNotice('Review expired. Request a fresh review.')
        if (mode === 'build' ? !external() : !signer)
          throw new TradeNotice(
            mode === 'build'
              ? 'Connect the selected wallet in your wallet app, then try again.'
              : 'Embedded signer unavailable for this wallet.',
          )
      }
      ensure()
      show(undefined)
      hold(operationId)
      canDismiss(false)
      const packet = await op('sign', { operationId, commitment })
      ensure()
      if (packet.commitment !== commitment || packet.executionMode !== mode || !(packet.expiresAt >= expires))
        throw new TradeNotice('Order changed on the server. Nothing was submitted. Review again.')
      const signedTransaction = await signManaged(
        packet,
        wallet,
        async (bytes) => {
          ensure()
          if (mode === 'build') {
            const r = await signVerified(
              getBase64Decoder().decode(bytes),
              wallet,
              mwa.signTransactions,
              'build',
            )
            return new Uint8Array(getBase64Encoder().encode(r.signedTransaction))
          }
          let result
          try {
            const provider = await signer!.getProvider()
            ensure()
            result = await provider.request({ method: 'signTransaction', params: { transaction: bytes } })
          } catch (error) {
            if (error instanceof TradeNotice || error instanceof WalletNotice) throw error
            throw new WalletNotice('Embedded wallet cancelled or unavailable. Nothing was submitted.')
          }
          ensure()
          return signedTransactionBytes(result)
        },
        mode === 'build' ? 'build' : 'managed',
      )
      ensure()
      submissionStarted = true
      const response = await op('submit', { operationId, commitment, signedTransaction })
      if (response.operationId !== operationId) throw new TradeNotice('Submission reference changed. Check order status.')
      result(response)
    } catch (error) {
      if (action === 'sign' && !submissionStarted) canDismiss(true)
      if (error instanceof PlatformError && error.status === 429) setCooldown(Date.now() + 60000)
      // A wallet-wide reservation from another asset blocks signing; recover it.
      if (error instanceof PlatformError && error.code === 'order_unavailable' && /outstanding/i.test(error.detail))
        void recover()
      tell(describe(error, action))
    } finally {
      flight.current = null
      setBusy(false)
    }
  }
  return (
    <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>
        {review ? 'Review order' : side === 'buy' ? 'Buy' : 'Sell'} {asset.symbol}
      </Text>
      <Text style={s.sub}>Solana mainnet · {kind}</Text>
      <Text>
        {wallet.slice(0, 6)}…{wallet.slice(-5)}
      </Text>
      <Text style={s.sub}>
        {spendable !== null
          ? `Available ${spendable} ${spendableUnit}`
          : balances.isLoading || balances.isFetching
            ? `Refreshing ${spendableUnit} balance…`
            : `Fresh ${spendableUnit} balance unavailable`}
      </Text>
      {operation ? (
        <>
          <Text selectable style={s.sub}>
            {operation.id}
          </Text>
          {operation.assetId && (
            <Text style={s.sub}>
              {operation.assetId.toUpperCase()}
              {operation.summary?.direction ? ` · ${operation.summary.direction}` : ''} · {operation.status}
            </Text>
          )}
          {operation.status === 'finalized' ? (
            <>
              <Text style={s.title}>Order finalized</Text>
              {settlementLines(operation, asset.symbol, side).map((line) => (
                <Text key={line}>{line}</Text>
              ))}
              {operation.signature && (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => void Linking.openURL('https://solscan.io/tx/' + operation.signature)}
                >
                  <Text style={{ color: navy }}>View on explorer</Text>
                </Pressable>
              )}
              <Action busy={busy} label="New order" press={resetOperation} />
            </>
          ) : operation.status === 'failed' || operation.status === 'expired' ? (
            <>
              <Text style={s.title}>Order {operation.status}</Text>
              {operation.expiredUnsubmitted && (
                <Text style={s.sub}>This order expired before submission. No signature was sent.</Text>
              )}
              {operation.providerMessage && <Text>{operation.providerMessage}</Text>}
              <Text style={s.sub}>
                Reservations are settled by the server. Check your portfolio before starting another order.
              </Text>
              <Action busy={busy} label="New order" press={resetOperation} />
            </>
          ) : (
            <>
              <Text style={s.title}>Confirming transaction…</Text>
              <Text style={s.sub}>
                {operation.stage === 'investment-pending'
                  ? 'Submitted. Waiting for the network result; this screen checks automatically.'
                  : 'Waiting for the server to verify this order.'}
              </Text>
              {operation.uncertain && (
                <Text style={s.sub}>
                  Outcome not verified yet. Do not resubmit; the status keeps updating.
                </Text>
              )}
            </>
          )}
          {!settled(operation.status) && (
            <Action busy={busy || statusQuery.isFetching} label="Check status" press={() => run('status')} />
          )}
          {prepared && <Action busy={busy} label="Dismiss unsigned order" press={() => run('dismiss')} />}
        </>
      ) : review ? (
        <>
          <Text style={s.title}>
            Pay {review.input} {input}
          </Text>
          <Text>
            Estimated {review.output} {output}
          </Text>
          <Text>
            Minimum {review.minimum} {output}
          </Text>
          <Text>Slippage {review.slippage / 100}%</Text>
          <Text>{review.fees}</Text>
          <Text>Expires in {Math.max(0, Math.ceil((review.expires - now) / 1000))}s</Text>
          {review.mode === 'build' && !external() ? (
            <>
              <Text>Connect the selected external wallet.</Text>
              <Wallet />
            </>
          ) : review.mode === 'managed' && !signer ? (
            <Text>Embedded signer unavailable.</Text>
          ) : (
            <Action busy={busy} label="Sign and submit" press={() => run('sign')} disabled={now >= review.expires || now < cooldown} />
          )}
          <Action
            busy={busy}
            label="Edit order"
            press={() => {
              show(undefined)
              attempt.current = ''
            }}
          />
        </>
      ) : (
        <>
          <Text>Pay in {input}</Text>
          <TextInput
            style={[s.field, { flex: 0 }]}
            editable={!busy}
            placeholder="0.00"
            placeholderTextColor="#4A4C55"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={(v) => {
              setQuote(undefined)
              edit(v)
              attempt.current = ''
            }}
          />
          <View style={local.shortcuts}>
            {[25, 50, 75, 100].map((percent) => {
              const next = percentAmount(percent)
              const enabled = !busy && !!next && validAmount(next, input)
              return (
                <Pressable
                  key={percent}
                  accessibilityRole="button"
                  accessibilityLabel={`${percent}% of available ${spendableUnit}`}
                  disabled={!enabled}
                  onPress={() => {
                    if (!enabled) return
                    setQuote(undefined)
                    edit(next)
                    attempt.current = ''
                  }}
                  style={[local.shortcut, { opacity: enabled ? 1 : 0.45 }]}
                >
                  <Text style={local.shortcutText}>{percent}%</Text>
                </Pressable>
              )
            })}
          </View>
          {!integrationOrigin && (
            <Action
              busy={busy}
              label="Get estimate"
              press={() => run('estimate')}
              disabled={!validAmount(amount, input) || now < cooldown}
            />
          )}
          {quote &&
            (quote.expires <= now ? (
              <Text>Estimate expired</Text>
            ) : (
              <>
                <Text style={s.title}>
                  Estimate · {quote.output} {output}
                </Text>
                <Text>
                  Pay {quote.input} {input} · Minimum {quote.minimum} {output}
                </Text>
                <Text>Slippage 0.5% · Fee {quote.fee === null ? 'unavailable' : quote.fee / 100 + '%'}</Text>
                <Text>Expires in {Math.ceil((quote.expires - now) / 1000)}s</Text>
              </>
            ))}
          {integrationOrigin ? (
            <Action
              busy={busy}
              label="Review order"
              press={() => run('review')}
              disabled={!validAmount(amount, input) || now < cooldown}
            />
          ) : (
            <Text style={s.sub}>Trading is awaiting activation. Estimates are available.</Text>
          )}
        </>
      )}
      {busy && <Text>Checking order…</Text>}
      {!!info && <Text style={s.sub}>{info}</Text>}
      {!!notice && <Text style={{ color: red }}>{notice}</Text>}
      <Action busy={busy} label="Close" press={close} />
    </ScrollView>
  )
}
function settlementLines(o: OperationView, symbol: string, side: Side) {
  const t = o.settlement
  if (!t?.input || !t?.output) return []
  const direction = t.direction === 'buy' || t.direction === 'sell' ? t.direction : side
  const lines = [
    direction === 'buy'
      ? `Paid ${t.input} USDC · Received ${t.output} ${symbol}`
      : `Paid ${t.input} ${symbol} · Received ${t.output} USDC`,
  ]
  if (t.nativeCosts) lines.push(`Network cost ${t.nativeCosts} SOL`)
  if (t.additional) lines.push(`Additional ${t.additional} SOL`)
  if (t.sponsored) lines.push('Network fees sponsored')
  return lines
}
const local = StyleSheet.create({
  shortcuts: { flexDirection: 'row', gap: 8 },
  shortcut: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D7D9E0',
    backgroundColor: '#fff',
  },
  shortcutText: { color: navy, fontWeight: '700', fontSize: 14 },
})

const Action = ({
  label,
  press,
  disabled,
  busy,
}: {
  label: string
  press: () => void
  disabled?: boolean
  busy: boolean
}) => (
  <Pressable style={[s.action, { opacity: disabled || busy ? 0.5 : 1 }]} disabled={busy || disabled} onPress={press}>
    <Text style={s.label}>{label}</Text>
  </Pressable>
)
