import { usePrivy, useEmbeddedSolanaWallet } from '@privy-io/expo'
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AppState } from 'react-native'
import { association, platform, marketObservations, projectMarkets, type Get } from './platform'
import { normalize } from './marketData'
import { fallback, type Asset } from './market'

type Session = {
  id: string
  scope: string
  wallet: string
  wallets: string[]
  select: (wallet: string) => void
  kind: string
  ready: boolean
  refresh: () => void
  client: (signal: AbortSignal, integration?: boolean) => Promise<Get>
  markets?: Asset[]
  observations?: ReturnType<typeof marketObservations> extends Promise<infer T> ? T : never
  failed?: boolean
  embedded?: ReturnType<typeof useEmbeddedSolanaWallet>['wallets']
}
const Context = createContext<Session | null>(null)
export const SessionContext = Context
export const useSession = () => useContext(Context)
export function SessionProvider({ children }: { children: ReactNode }) {
  const { user, isReady } = usePrivy()
  return user && isReady ? (
    <Active key={user.id} id={user.id}>
      {children}
    </Active>
  ) : (
    <>{children}</>
  )
}
function Active({ id, children }: { id: string; children: ReactNode }) {
  const { getAccessToken, user } = usePrivy()
  const { wallets: embedded } = useEmbeddedSolanaWallet()
  const [selected, select] = useState('')
  const [now, tick] = useState(Date.now)
  const auth = useQuery({
    queryKey: ['session', id],
    gcTime: 0,
    refetchInterval: 60000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken()
      if (!token) throw Error()
      const session = await association(platform(token, signal), id)
      if (!/^[a-f0-9]{64}$/.test(session.scope)) throw Error()
      return session
    },
  })
  const refresh = auth.refetch
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 5000)
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        tick(Date.now())
        void refresh()
      }
    })
    return () => {
      clearInterval(t)
      sub.remove()
    }
  }, [refresh])
  const data = !auth.isError && auth.data && auth.data.expires > now ? auth.data : undefined
  const wallets = data?.wallets ?? []
  const scope = data?.scope ?? ''
  const wallet = selected ? (wallets.includes(selected) ? selected : '') : (wallets[0] ?? '')
  const links =
    user?.linked_accounts.filter((a) => a.type === 'wallet' && a.chain_type === 'solana' && a.address === wallet) ?? []
  const linked = links.length === 1 ? links[0] : null
  const kind =
    data?.kinds?.[wallet] ??
    (embedded?.some((w) => w.address === wallet)
      ? 'embedded'
      : linked?.type === 'wallet' && linked.wallet_client === 'privy' && linked.connector_type === 'embedded'
        ? 'embedded'
        : linked?.type === 'wallet' &&
            linked.wallet_client === 'unknown' &&
            linked.wallet_client_type !== 'privy' &&
            linked.connector_type !== 'embedded'
          ? 'external'
          : 'read only')
  async function client(signal: AbortSignal, integration = false) {
    const token = await getAccessToken()
    if (!token || !data || Date.now() >= data.expires || signal.aborted) throw Error('Session expired')
    return platform(token, signal, scope, integration)
  }
  const feed = useQuery({
    queryKey: ['feed', id, scope],
    enabled: !!scope,
    gcTime: 0,
    refetchInterval: 60000,
    queryFn: async ({ signal }) => {
      const observations = await marketObservations(await client(signal))
      const prices = projectMarkets(observations)
      return { observations, assets: prices.length ? normalize(prices, fallback, Date.now()) : undefined }
    },
  })
  return (
    <Context.Provider
      value={{
        id,
        wallet,
        wallets,
        scope,
        select,
        kind,
        client,
        ready: !!data,
        embedded,
        markets: feed.data?.assets,
        observations: feed.data?.observations,
        failed: feed.isError,
        refresh: () => {
          void refresh()
          if (scope) void feed.refetch()
        },
      }}
    >
      {children}
    </Context.Provider>
  )
}
