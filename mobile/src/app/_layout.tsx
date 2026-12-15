import { Identity, LoginGate } from '../Account'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MobileWalletProvider, createSolanaMainnet } from '@wallet-ui/react-native-kit'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
const cluster = createSolanaMainnet({ url: 'https://api.mainnet-beta.solana.com' })
const identity = { name: 'DeBro', uri: 'https://debro-mobile-api.vercel.app' }
export default function Layout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <Identity>
          <MobileWalletProvider cache={session} cluster={cluster} identity={identity}>
            <StatusBar style="dark" />
            <LoginGate>
              <Stack screenOptions={{ headerShown: false }} />
            </LoginGate>
          </MobileWalletProvider>
        </Identity>
      </QueryClientProvider>
    </GestureHandlerRootView>
  )
}

// Keep MWA authorization in this process only.
type Cache = NonNullable<React.ComponentProps<typeof MobileWalletProvider>['cache']>
let authorization: Awaited<ReturnType<Cache['get']>>
const session: Cache = {
  async get() {
    return authorization
  },
  async set(value) {
    authorization = value
  },
  async clear() {
    authorization = undefined
  },
}
