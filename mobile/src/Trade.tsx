import { useLayoutEffect, useState, useEffect } from 'react'
import {
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { createMMKV, useMMKVString } from 'react-native-mmkv'
import { useQueryClient } from '@tanstack/react-query'
import { useMobileWallet, fromUint8Array, toUint8Array } from '@wallet-ui/react-native-kit'
import { getAddressEncoder, getBase58Decoder, getTransactionDecoder, getTransactionEncoder } from '@solana/kit'
import { ed25519 } from '@noble/curves/ed25519.js'
import {
  current,
  TradeGate,
  settlement,
  validAmount,
  validQuote,
  type Side,
  type Estimate,
  type Order,
} from './tradeGuard'
import { origin } from './market'

const recovery = createMMKV({ id: 'debro.pending' })
const mainnet = 'solana:mainnet'
class Notice extends Error {}
class NotSubmitted extends Notice {}

async function request(path: string, body?: object): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 22000)
  try {
    const response = await fetch(origin + '/api/' + path, {
      signal: controller.signal,
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    })
    const raw = await response.json()
    if (!response.ok) {
      const reason =
        response.status === 429
          ? 'Rate limited. Try again in a minute.'
          : typeof raw?.error === 'string' && raw.error.length < 140
            ? raw.error
            : 'Route unavailable. Please try again.'
      if (path === 'execute' && raw?.submitted === false) throw new NotSubmitted(reason)
      throw new Notice(reason)
    }
    return raw
  } finally {
    clearTimeout(timer)
  }
}

function decode(order: Order) {
  const bytes = toUint8Array(order.transaction)
  const tx = getTransactionDecoder().decode(bytes)
  if (
    bytes.length > 1232 ||
    bytes[0] !== 1 ||
    tx.messageBytes[0] !== 128 ||
    Object.keys(tx.signatures).length !== 1 ||
    Object.keys(tx.signatures)[0] !== order.wallet ||
    bytes.slice(1, 65).some((b) => b !== 0) ||
    fromUint8Array(new Uint8Array(getTransactionEncoder().encode(tx))) !== order.transaction
  )
    throw new Notice('Cannot verify the transaction signer.')
  return tx
}

type Props = { symbol: string; side: Side; onClose: () => void }

export default function Trade(props: Props) {
  const { account, chain } = useMobileWallet()
  return <Ticket key={[props.symbol, props.side, account?.address, chain].join('/')} {...props} />
}

function Ticket({ symbol, side, onClose }: Props) {
  const { account, store, chain, connect, signTransactions } = useMobileWallet()
  const cache = useQueryClient()
  const wallet = account?.address
  const input = side === 'buy' ? 'USDC' : symbol
  const pendingKey = 'mainnet/' + (wallet ?? 'guest')
  const [pending] = useMMKVString(pendingKey, recovery)
  const [gate] = useState(() => new TradeGate())
  const [amount, setAmount] = useState('')
  const [quote, setQuote] = useState<Estimate | Order>()
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [outcome, setOutcome] = useState<{ signature: string; status: 'confirmed' | 'failed' }>()
  const [now, setNow] = useState(Date.now)
  const buy = side === 'buy'
  const active = wallet && chain === mainnet
  const order = quote && 'ticket' in quote ? quote : undefined
  const seconds = quote ? Math.max(0, Math.ceil((quote.expiresAt - now) / 1000)) : 0
  const valid = validAmount(amount, input)

  useLayoutEffect(() => {
    const clear = () => {
      gate.invalidate()
      gate.setReview(undefined)
      setQuote(undefined)
      setOutcome(undefined)
      setNotice('')
    }
    const stop = store.$selectedAccount.listen((next) => {
      if (next?.address !== wallet) clear()
    })
    return () => {
      stop()
      gate.invalidate()
      gate.setReview(undefined)
    }
  }, [gate, store, chain, wallet, side, symbol])

  useEffect(() => {
    if (!quote) return
    const clock = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(clock)
  }, [quote])

  function reset() {
    gate.invalidate()
    gate.setReview(undefined)
    setQuote(undefined)
    setOutcome(undefined)
    setNotice('')
  }

  async function run(label: string, action: (ensure: () => void) => Promise<void>) {
    const token = gate.begin()
    if (token === undefined) return
    Keyboard.dismiss()
    setBusy(label)
    setNotice('')
    const ensure = () => {
      if (!gate.active(token) || store.$selectedAccount.get()?.address !== wallet || chain !== mainnet)
        throw new Notice('Wallet changed. Request a fresh quote.')
    }
    try {
      await action(ensure)
    } catch (err) {
      if (gate.active(token))
        setNotice(
          err instanceof Notice ? err.message : 'Unable to complete the request. Check connectivity and try again.',
        )
    } finally {
      gate.finish()
      setBusy('')
    }
  }

  function load(reviewing: boolean) {
    if (!active || !valid || pending) return
    return run(reviewing ? 'Checking balances and simulating…' : 'Getting estimate…', async (ensure) => {
      ensure()
      setQuote(undefined)
      gate.setReview(undefined)
      const intent = { wallet, amount, side, symbol }
      const result = await request(reviewing ? 'order' : 'estimate', intent)
      ensure()
      if (!validQuote(result, intent, reviewing, Date.now()))
        throw new Notice('Quote expired or could not be verified.')
      if ('ticket' in result) {
        decode(result)
        gate.setReview(result)
      }
      setNow(Date.now())
      setQuote(result)
    })
  }

  function resolve(result: unknown, signature: string) {
    const status = settlement(result, signature)
    if (status === 'unknown' || recovery.getString(pendingKey) !== signature) return
    recovery.remove(pendingKey)
    setOutcome({ status, signature })
    setAmount('')
    void cache.invalidateQueries()
  }

  function sign() {
    if (!order || !wallet || !gate.isReviewed(order) || pending) return
    return run('Waiting for your wallet…', async (ensure) => {
      gate.setReview(undefined)
      setQuote(undefined)
      const verifyContext = () => {
        ensure()
        if (!current(order, store.$selectedAccount.get()?.address, chain, Date.now()) || recovery.contains(pendingKey))
          throw new Notice('Review expired or changed. No submission made.')
      }
      verifyContext()
      const unsigned = decode(order)
      const signed = await signTransactions(unsigned).catch(() => {
        throw new Notice('Wallet cancelled or signing unavailable. No submission made.')
      })
      verifyContext()
      const bytes = new Uint8Array(getTransactionEncoder().encode(signed))
      const sig = signed.signatures[wallet]
      if (
        !sig ||
        bytes[0] !== 1 ||
        fromUint8Array(bytes.slice(65)) !== fromUint8Array(toUint8Array(order.transaction).slice(65)) ||
        !ed25519.verify(new Uint8Array(sig), bytes.slice(65), new Uint8Array(getAddressEncoder().encode(wallet)))
      )
        throw new Notice('Wallet changed the transaction or returned an invalid signature.')
      const signature = getBase58Decoder().decode(sig)
      verifyContext()
      // Persist only the public transaction ID, never the ticket or signed bytes.
      recovery.set(pendingKey, signature)
      if (recovery.getString(pendingKey) !== signature)
        throw new Notice('Cannot save transaction recovery. Submission stopped.')
      setBusy('Checking mainnet confirmation…')
      try {
        const result = await request('execute', {
          wallet,
          ticket: order.ticket,
          signedTransaction: fromUint8Array(bytes),
        })
        ensure()
        resolve(result, signature)
      } catch (err) {
        if (err instanceof NotSubmitted && recovery.getString(pendingKey) === signature) {
          recovery.remove(pendingKey)
          throw err
        }
        // Lost HTTP responses remain pending until reconciled by signature.
      }
    })
  }

  function checkStatus() {
    if (!pending) return
    return run('Checking mainnet…', async (ensure) => {
      ensure()
      const result = await request('status?signature=' + encodeURIComponent(pending))
      ensure()
      if (settlement(result, pending) === 'unknown') setNotice('Still waiting for a confirmed result.')
      resolve(result, pending)
    })
  }

  const button = (title: string, onPress: () => void, disabled = false, secondary = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={!!busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [s.action, secondary && s.secondary, (!!busy || disabled || pressed) && s.dim]}
    >
      <Text style={[s.actionText, secondary && s.ink]}>{title}</Text>
    </Pressable>
  )
  const row = (name: string, value: string) => (
    <View style={s.line}>
      <Text style={s.note}>{name}</Text>
      <Text style={s.value}>{value}</Text>
    </View>
  )
  const signature = pending || outcome?.signature
  return (
    <KeyboardAvoidingView style={s.page} behavior="height">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <View style={s.line}>
          <Text style={[s.pill, buy ? s.green : s.red]}>
            {buy ? 'Buy' : 'Sell'} {symbol}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              reset()
              onClose()
            }}
            hitSlop={8}
            style={s.close}
          >
            <Text style={s.value}>Close</Text>
          </Pressable>
        </View>
        <Text style={s.note}>Solana mainnet · Jupiter · Exact input</Text>
        {!wallet ? (
          <>
            <Text style={s.title}>Connect your wallet</Text>
            <Text style={s.note}>Use a Solana wallet to estimate this swap. Connecting won’t move funds.</Text>
            {button('Connect wallet', () =>
              run('Opening wallet…', async () => {
                try {
                  await connect()
                } catch {
                  throw new Notice('Connection cancelled or unavailable.')
                }
              }),
            )}
          </>
        ) : !active ? (
          <Text style={s.warning}>Switch to Solana mainnet to trade.</Text>
        ) : signature ? (
          <>
            <View style={s.panel}>
              <Text style={s.title}>
                {pending ? 'Confirmation pending' : outcome?.status === 'confirmed' ? 'Swap confirmed' : 'Swap failed'}
              </Text>
              {pending && (
                <Text style={s.note}>
                  Do not repeat this trade. Check the previous signature before placing another order with this wallet.
                </Text>
              )}
              <Text selectable style={s.address}>
                {signature}
              </Text>
              {button(
                'View on Solana Explorer',
                () => {
                  Linking.openURL('https://explorer.solana.com/tx/' + encodeURIComponent(signature)).catch(() =>
                    setNotice('Could not open Explorer.'),
                  )
                },
                false,
                true,
              )}
            </View>
            {pending ? button('Check status', checkStatus) : button('Done', onClose)}
          </>
        ) : (
          <>
            <View style={s.panel}>
              <Text style={s.note}>You pay · {input}</Text>
              <TextInput
                accessibilityLabel={'Amount in ' + input}
                editable={!busy && !order}
                keyboardType="decimal-pad"
                maxLength={29}
                placeholder="0.00"
                placeholderTextColor="#4A4C55"
                style={s.amount}
                value={amount}
                onChangeText={(v) => {
                  reset()
                  setAmount(v.replace(',', '.'))
                }}
              />
              {!!amount && !valid && (
                <Text style={s.warning}>Enter a positive amount with up to {buy ? 6 : 8} decimal places.</Text>
              )}
              <Text style={s.note}>
                {buy ? 'Pay with native USDC.' : 'Scaled amounts round down to whole token atoms.'} Keep SOL for fees
                and account rent.
              </Text>
            </View>
            {quote && (
              <View style={s.panel}>
                <Text style={s.value}>{order ? 'Review swap' : 'Estimate only · Cannot sign'}</Text>
                <Text style={s.title}>
                  {quote.outputAmount} {quote.outputSymbol}
                </Text>
                {row('Debit', quote.inputAmount + ' ' + input)}
                {row('Minimum received', quote.minOutputAmount + ' ' + quote.outputSymbol)}
                {row('Slippage limit', quote.slippageBps + ' bps')}
                {row('Jupiter fee included', quote.feeBps + ' bps · USDC')}
                {order && (
                  <>
                    {row('Price impact', order.priceImpact.toFixed(2) + '%')}
                    {row('Network fee', order.networkFeeLamports + ' lamports')}
                    {row('Account rent', order.rentFeeLamports + ' lamports')}
                    <Text style={s.note}>
                      Simulation passed. Your wallet pays fees and receives the output. Approval submits a real trade.
                    </Text>
                  </>
                )}
                <Text style={seconds ? s.value : s.warning}>
                  {seconds ? 'Expires in ' + seconds + 's' : 'Expired · Request a fresh quote'}
                </Text>
              </View>
            )}
            <View style={s.panel}>
              <Text style={s.note}>Your wallet</Text>
              <Text selectable style={s.address}>
                {wallet}
              </Text>
            </View>
            {order && seconds ? (
              button('Sign and submit in wallet', sign)
            ) : (
              <>
                {button(quote ? 'Refresh estimate' : 'Get estimate', () => load(false), !valid, !!quote)}
                <Text style={s.note}>Estimates only. To review and place a new order, sign in on DeBro Web.</Text>
                {button(
                  'Open DeBro Web',
                  () => {
                    void Linking.openURL('https://app.debro.finance').catch(() =>
                      setNotice('Could not open DeBro Web.'),
                    )
                  },
                  false,
                  true,
                )}
              </>
            )}
            {order && button('Cancel review', reset, false, true)}
          </>
        )}
        {busy || notice ? (
          <Text accessibilityLiveRegion="polite" style={busy ? s.note : s.warning}>
            {busy || notice}
          </Text>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#EBEBEE' },
  content: { padding: 20, gap: 14, paddingBottom: 44 },
  panel: { backgroundColor: '#fff', borderRadius: 22, padding: 18, gap: 12 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { fontSize: 24, fontWeight: '700', color: '#141B3D' },
  ink: { color: '#141B3D' },
  pill: { fontSize: 18, fontWeight: '700', paddingVertical: 9, paddingHorizontal: 16, borderRadius: 24 },
  green: { color: '#32674D', backgroundColor: '#D8EBE0' },
  red: { color: '#9E454F', backgroundColor: '#F2DFE1' },
  value: { fontSize: 15, fontWeight: '600', color: '#141B3D', flexShrink: 1 },
  note: { fontSize: 14, lineHeight: 20, color: '#5D5F67', flexShrink: 1 },
  amount: { fontSize: 34, fontWeight: '600', color: '#141B3D', padding: 0, minHeight: 54 },
  address: { color: '#141B3D', lineHeight: 21 },
  action: {
    backgroundColor: '#141B3D',
    borderRadius: 16,
    minHeight: 54,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondary: { backgroundColor: '#E0E2EA' },
  actionText: { fontSize: 16, fontWeight: '600', color: '#fff', textAlign: 'center' },
  dim: { opacity: 0.5 },
  close: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  warning: { color: '#9E454F', fontSize: 15, lineHeight: 22 },
})
