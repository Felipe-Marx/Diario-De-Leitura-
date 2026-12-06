import { useState } from 'react';
import { usePreventRemove } from 'expo-router';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import type { getReaderTheme } from '@/constants/reader-themes';

export function useDraftExit({
  dirty,
  busy,
  discard,
  theme,
}: {
  dirty: boolean;
  busy: boolean;
  discard: () => void;
  theme: ReturnType<typeof getReaderTheme>;
}) {
  const [pendingExit, setPendingExit] = useState<(() => void) | null>(null);

  function requestExit(exit: () => void) {
    if (busy) return;
    if (dirty) setPendingExit(() => exit);
    else exit();
  }

  usePreventRemove(dirty || busy, ({ repeat }) => {
    requestExit(() => {
      discard();
      repeat();
    });
  });

  const keepEditing = () => setPendingExit(null);
  const dialog = (
    <Modal visible={pendingExit !== null} transparent onRequestClose={keepEditing}>
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: theme.paper, borderRadius: theme.cardRadius }]} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.ink }]}>Descartar alterações?</Text>
          <Text style={[styles.message, { color: theme.muted }]}>As mudanças feitas desde a última vez que você salvou serão perdidas.</Text>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={keepEditing} style={styles.button}>
              <Text style={[styles.buttonText, { color: theme.accent }]}>Continuar editando</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPendingExit(null);
                pendingExit?.();
              }}
              style={[styles.button, { backgroundColor: theme.accent }]}
            >
              <Text style={[styles.buttonText, { color: theme.buttonText }]}>Descartar</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );

  return { requestExit, dialog };
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: 'rgba(20, 17, 15, 0.48)' },
  card: { width: '100%', maxWidth: 390, padding: 20, gap: 10 },
  title: { fontSize: 19, fontWeight: '700' },
  message: { fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  button: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 8, justifyContent: 'center', borderRadius: 8 },
  buttonText: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
});
