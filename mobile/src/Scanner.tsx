import { useRef, useState } from 'react'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { View, Text, Pressable, Linking, ScrollView, Alert } from 'react-native'
import catalog from './catalog.json'
import { s, Icon } from './components'
export default function Scanner({ close, open }: { close: () => void; open: (symbol: string) => void }) {
  const [permission, ask] = useCameraPermissions()
  const [error, setError] = useState('')
  const locked = useRef(false)
  return (
    <ScrollView contentContainerStyle={s.pad}>
      <View style={s.row}>
        <Icon label="Back" press={close} name="chevron-back" />
        <Text style={s.title}>Scan a mint</Text>
      </View>
      <Text style={s.h1}>Verify an xStock</Text>
      <Text style={s.sub}>
        Scan a QR code containing a Solana mint address. DeBro compares it on this device with the verified catalog.
        Links and payment requests are rejected.
      </Text>
      {permission?.granted ? (
        <View style={{ borderRadius: 24, overflow: 'hidden', aspectRatio: 1, backgroundColor: '#141B3D' }}>
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onMountError={() => setError('Camera unavailable. Close other camera apps and try again.')}
            onBarcodeScanned={({ data }) => {
              if (locked.current) return
              locked.current = true
              const match = catalog.find((a) => a.mint === data)
              if (match) open(match.symbol)
              else setError('Unknown mint. Only exact addresses for supported xStocks are accepted.')
            }}
          />
        </View>
      ) : (
        <Pressable
          style={s.action}
          onPress={() => {
            ;(permission?.canAskAgain === false ? Linking.openSettings() : ask()).catch(() =>
              Alert.alert('Camera access unavailable'),
            )
          }}
        >
          <Text style={s.label}>
            {permission?.canAskAgain === false ? 'Open camera settings' : 'Allow camera access'}
          </Text>
        </Pressable>
      )}
      {error ? (
        <View style={s.panel}>
          <Text style={s.sub}>{error}</Text>
          <Pressable
            style={s.action}
            onPress={() => {
              locked.current = false
              setError('')
            }}
          >
            <Text style={s.label}>Scan again</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  )
}
