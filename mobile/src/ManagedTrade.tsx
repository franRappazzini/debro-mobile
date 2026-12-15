import { useQuery, useQueryClient } from '@tanstack/react-query'
import { integrationOrigin, positions, PlatformError } from './platform'
import { useRef, useState, useEffect, useLayoutEffect } from 'react'
import { Keyboard, Pressable, ScrollView, Text, TextInput } from 'react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { getBase64Decoder, getBase64Encoder } from '@solana/kit'
import { useSession } from './session'
import { s, red } from './components'
import type { Asset } from './market'
import { validAmount, type Side } from './tradeGuard'
import { signManaged, signVerified, WalletNotice } from './tradeSigning'
import { bindReview, estimate } from './managed'
import { Wallet } from './wallet'

class TradeNotice extends Error {}

// Only sanitized server codes and the API's user-facing message are shown.
function describe(error: unknown, action: string) {
  if (error instanceof TradeNotice || error instanceof WalletNotice) return error.message
  if (error instanceof PlatformError) {
    if (error.status === 401) return 'Session expired. Sign in again.'
    if (error.status === 429) return 'Too many attempts. Wait a minute and try again.'
    if (error.detail) return error.detail
    if (error.code === 'order_unavailable' && error.reason)
      return 'Order unavailable (' + error.reason + '). Review again for a current order.'
    if (error.code === 'review_unavailable')
      return error.diagnostic
        ? 'Review unavailable (' + error.diagnostic + '). Check funds, amount and service availability.'
        : 'Review unavailable. Check funds, amount and service availability.'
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
    [prepared, canDismiss] = useState(false)
  const [now, tick] = useState(Date.now)
  const flight = useRef<AbortController | null>(null)
  const attempt = useRef('')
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
    queryFn: async ({ signal }) => positions(await client(signal), wallet),
  })
  const available =
    balances.data && !balances.isError && now - balances.data.at < 60000 ? balances.data.availableUsdc : null
  const signer = embedded?.find((w) => w.address === wallet)
  const external = () => mwa.chain === 'solana:mainnet' && mwa.store.$selectedAccount.get()?.address === wallet
  async function run(action: 'estimate' | 'review' | 'sign' | 'status' | 'dismiss') {
    if (flight.current || !wallet) return
    Keyboard.dismiss()
    const ctl = new AbortController()
    flight.current = ctl
    setBusy(true)
    tell('')
    try {
      setQuote(undefined)
      if (action === 'estimate') {
        setQuote(await estimate(await client(ctl.signal), asset, side, amount))
        return
      }
      const get = await client(ctl.signal, true)
      const op = (action: string, extra = {}) => get('trading/canary-operation', { wallet, action, ...extra })
      function result(r: any) {
        if (!r?.operationId) throw Error()
        const done = ['finalized', 'failed', 'expired'].includes(r.status)
        hold(done ? '' : r.operationId)
        canDismiss(r.status === 'prepared')
        tell(done ? 'Order ' + r.status : 'Order unresolved. Check status before placing another order.')
        if (done) attempt.current = ''
        if (r.status === 'finalized')
          for (const family of ['holdings', 'pnl', 'history'])
            void cache.invalidateQueries({ queryKey: [family, id, scope, wallet, 'mainnet'] })
      }
      if (action === 'status' || action === 'dismiss') {
        const response = await op(action, { operationId: pending })
        if (response.operationId !== pending) throw Error()
        result(response)
        return
      }
      if (action === 'review') {
        const existing = await op('current', { assetId })
        if (typeof existing?.operationId === 'string') {
          result(existing)
          return
        }
        if (existing?.operationId !== null) throw new TradeNotice('Order state unavailable. Try again.')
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
      const signedTransaction = await signManaged(packet, wallet, async (bytes) => {
        ensure()
        if (mode === 'build') {
          const r = await signVerified(getBase64Decoder().decode(bytes), wallet, mwa.signTransactions)
          return new Uint8Array(getBase64Encoder().encode(r.signedTransaction))
        }
        const provider = await signer!.getProvider()
        ensure()
        const result = await provider.request({ method: 'signTransaction', params: { transaction: bytes } })
        // The embedded provider returns a base64 signed transaction; this
        // boundary verifies raw bytes and returns raw bytes.
        if (typeof result?.signedTransaction !== 'string') throw new TradeNotice('Embedded wallet returned no signed transaction.')
        return new Uint8Array(getBase64Encoder().encode(result.signedTransaction))
      })
      ensure()
      const response = await op('submit', { operationId, commitment, signedTransaction })
      if (response.operationId !== operationId) throw new TradeNotice('Submission reference changed. Check order status.')
      result(response)
    } catch (error) {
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
      {side === 'buy' && available !== null && <Text style={s.sub}>Available {available} USDC</Text>}
      {pending ? (
        <>
          <Text selectable>{pending}</Text>
          {<Action busy={busy} label="Check status" press={() => run('status')} />}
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
            <Action busy={busy} label="Sign and submit" press={() => run('sign')} disabled={now >= review.expires} />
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
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={(v) => {
              setQuote(undefined)
              edit(v)
              attempt.current = ''
            }}
          />
          {!integrationOrigin && (
            <Action
              busy={busy}
              label="Get estimate"
              press={() => run('estimate')}
              disabled={!validAmount(amount, input)}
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
              disabled={!validAmount(amount, input)}
            />
          ) : (
            <Text style={s.sub}>Trading is awaiting activation. Estimates are available.</Text>
          )}
        </>
      )}
      {busy && <Text>Checking order…</Text>}
      {!!notice && <Text style={{ color: red }}>{notice}</Text>}
      <Action busy={busy} label="Close" press={close} />
    </ScrollView>
  )
}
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
