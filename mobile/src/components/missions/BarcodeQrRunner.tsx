import React, { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { QrCode } from 'lucide-react-native';
import { COLORS, UI } from '../../theme';
import { useI18n } from '../../i18n';

interface Props {
  label: string;
  expectedCode?: string | null;
  onComplete: () => void;
}

export function BarcodeQrRunner({ label, expectedCode, onComplete }: Props) {
  const { t } = useI18n();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState<string | null>(null);
  const doneRef = useRef(false);

  const handleCode = (data: string) => {
    setScanned(data);
    if (!expectedCode || expectedCode.trim() === '' || data === expectedCode.trim()) {
      if (!doneRef.current) {
        doneRef.current = true;
        onComplete();
      }
    }
  };

  return (
    <View style={UI.cardElevated}>
      <View style={styles.row}>
        <QrCode size={18} color={COLORS.cyan} />
        <Text style={styles.title}>
          {t.missions.barcode_scan}: {label}
        </Text>
      </View>

      <View style={styles.box}>
        {Platform.OS !== 'web' && permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            onBarcodeScanned={(res) => handleCode(res.data)}
          />
        ) : (
          <View style={styles.center}>
            <QrCode size={36} color={COLORS.cyan} />
            <Text style={styles.sub}>
              Scan any barcode/QR on your target item ({label})
              {scanned ? `\nLast scanned: ${scanned}` : ''}
            </Text>
            {Platform.OS !== 'web' && !permission?.granted && (
              <TouchableOpacity style={UI.secondaryBtn} onPress={requestPermission}>
                <Text style={UI.secondaryBtnText}>Grant Camera</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      <TouchableOpacity
        style={[UI.secondaryBtn, { marginTop: 12 }]}
        onPress={() => handleCode(expectedCode?.trim() || 'WAKERACE-VERIFIED-ITEM')}
      >
        <Text style={UI.secondaryBtnText}>Simulate Barcode Scan (Test)</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '700', flex: 1 },
  box: {
    height: 180,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#050507',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, gap: 10 },
  sub: { color: COLORS.textMuted, fontSize: 13, textAlign: 'center' },
});
