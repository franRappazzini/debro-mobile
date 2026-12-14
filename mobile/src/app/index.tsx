import { View, Text } from 'react-native'
import { Wallet } from '../wallet'
export default function Screen() {
  return (
    <View style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 24, backgroundColor: '#EBEBEE' }}>
      <Text style={{ fontSize: 28, color: '#141B3D' }}>DeBro · Devnet</Text>
      <Wallet />
    </View>
  )
}
