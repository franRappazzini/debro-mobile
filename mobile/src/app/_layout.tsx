import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MobileWalletProvider, createSolanaDevnet } from '@wallet-ui/react-native-kit'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
const cluster = createSolanaDevnet({ url: 'https://api.devnet.solana.com' })
const identity = { name: 'DeBro', uri: 'debro-mobile://app' }
export default function Layout() {
  return (
    <QueryClientProvider client={queryClient}>
      <MobileWalletProvider cluster={cluster} identity={identity}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false }} />
      </MobileWalletProvider>
    </QueryClientProvider>
  )
}
