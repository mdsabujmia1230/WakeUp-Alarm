import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useRef } from 'react';
import { Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScalePressable } from './ui';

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
          <ScalePressable style={styles.closeBtn} onPress={onClose} hitSlop={6} accessibilityLabel="Close scanner">
            <MaterialCommunityIcons name="close" size={20} color="#EFF3FA" />
          </ScalePressable>
        </View>

        {!permission ? (
          <View style={styles.center}>
            <Text style={styles.hint}>Checking camera permission…</Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.center}>
            <View style={styles.cameraIcon}>
              <MaterialCommunityIcons name="camera-off-outline" size={34} color="#8D99AE" />
            </View>
            <Text style={[styles.hint, { textAlign: 'center' }]}>
              Camera access is required to scan a QR or barcode.
            </Text>
            <ScalePressable
              style={styles.btn}
              onPress={() =>
                permission.canAskAgain ? requestPermission() : Linking.openSettings()
              }
            >
              <Text style={styles.btnText}>
                {permission.canAskAgain ? 'Grant camera permission' : 'Open settings'}
              </Text>
            </ScalePressable>
          </View>
        ) : (
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: [
                'qr',
                'ean13',
                'ean8',
                'upc_a',
                'upc_e',
                'code128',
                'code39',
                'pdf417',
                'aztec',
                'datamatrix',
              ],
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

        <ScalePressable style={styles.cancel} onPress={onClose}>
          <Text style={styles.cancelText}>Cancel</Text>
        </ScalePressable>
      </SafeAreaView>
    </Modal>
  );
}

const CORNER = 32;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B0E14',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    marginBottom: 18,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  hint: {
    color: '#8D99AE',
    fontSize: 14,
    lineHeight: 20,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#1A2130',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camera: {
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
  },
  frameWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    width: 236,
    height: 236,
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: '#FFFFFF',
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3.5, borderLeftWidth: 3.5, borderTopLeftRadius: 16 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3.5, borderRightWidth: 3.5, borderTopRightRadius: 16 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 3.5, borderLeftWidth: 3.5, borderBottomLeftRadius: 16 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 3.5, borderRightWidth: 3.5, borderBottomRightRadius: 16 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 24,
  },
  cameraIcon: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: '#131823',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btn: {
    backgroundColor: '#2563eb',
    borderRadius: 14,
    paddingHorizontal: 24,
    paddingVertical: 12,
    minHeight: 52,
    justifyContent: 'center',
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  cancel: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    marginVertical: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  cancelText: {
    color: '#F26464',
    fontSize: 15.5,
    fontWeight: '600',
  },
});
