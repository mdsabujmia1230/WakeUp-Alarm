import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function QrScanner({
  title,
  hint,
  onScanned,
  onClose,
}: {
  title: string;
  hint: string;
  onScanned: (data: string) => void;
  onClose: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const doneRef = useRef(false);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.hint}>{hint}</Text>
        {!permission ? (
          <Text style={styles.hint}>Checking camera permission…</Text>
        ) : !permission.granted ? (
          <View style={styles.center}>
            <Text style={styles.hint}>Camera permission is needed to scan a QR/barcode.</Text>
            <Pressable style={styles.btn} onPress={requestPermission}>
              <Text style={styles.btnText}>Grant camera permission</Text>
            </Pressable>
          </View>
        ) : (
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ['qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'pdf417', 'aztec', 'datamatrix'],
            }}
            onBarcodeScanned={({ data }) => {
              if (doneRef.current) return;
              doneRef.current = true;
              onScanned(data);
            }}
          />
        )}
        <Pressable style={styles.cancel} onPress={onClose}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0f172a', padding: 20 },
  title: { color: '#fff', fontSize: 24, fontWeight: '700', marginBottom: 8 },
  hint: { color: '#94a3b8', fontSize: 15, marginBottom: 16 },
  camera: { flex: 1, borderRadius: 16, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  btn: { backgroundColor: '#2563eb', borderRadius: 10, paddingHorizontal: 20, paddingVertical: 14 },
  btnText: { color: '#fff', fontWeight: '700' },
  cancel: { alignItems: 'center', paddingVertical: 16 },
  cancelText: { color: '#f87171', fontSize: 17, fontWeight: '600' },
});
