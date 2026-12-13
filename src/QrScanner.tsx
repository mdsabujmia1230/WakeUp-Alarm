import Ionicons from '@expo/vector-icons/Ionicons';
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
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.hint}>{hint}</Text>
          </View>
          <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
            <Ionicons name="close" size={20} color="#ffffff" />
          </Pressable>
        </View>
        {!permission ? (
          <Text style={styles.hint}>Checking camera permission…</Text>
        ) : !permission.granted ? (
          <View style={styles.center}>
            <View style={styles.cameraIcon}>
              <Ionicons name="camera-outline" size={36} color="#93a0b8" />
            </View>
            <Text style={[styles.hint, { textAlign: 'center' }]}>
              Camera permission is needed to scan a QR/barcode.
            </Text>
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
          >
            <View style={styles.frameWrap} pointerEvents="none">
              <View style={styles.frame}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
              </View>
            </View>
          </CameraView>
        )}
        <Pressable style={styles.cancel} onPress={onClose}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

const CORNER = 34;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#070b14', padding: 20 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginBottom: 18 },
  title: { color: '#ffffff', fontSize: 24, fontWeight: '800', letterSpacing: -0.3, marginBottom: 6 },
  hint: { color: '#93a0b8', fontSize: 14.5, lineHeight: 20 },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#1c2539',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camera: { flex: 1, borderRadius: 24, overflow: 'hidden' },
  frameWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 240, height: 240 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: '#ffffff' },
  cornerTL: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 18 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 18 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 18 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 18 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 24 },
  cameraIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: '#151c2e',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btn: { backgroundColor: '#2563eb', borderRadius: 14, paddingHorizontal: 22, paddingVertical: 14 },
  btnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  cancel: { alignItems: 'center', paddingVertical: 18 },
  cancelText: { color: '#f87171', fontSize: 16.5, fontWeight: '700' },
});
