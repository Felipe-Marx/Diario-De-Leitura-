import { useEffect, useState, type PropsWithChildren } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

let databaseAccess: Promise<void> | undefined;

function requestDatabaseAccess() {
  return databaseAccess ??= new Promise<void>((resolve, reject) => {
    if (!navigator.locks) {
      reject(new Error('Web Locks API unavailable.'));
      return;
    }
    // The SQLite worker keeps its file handles for the lifetime of this tab.
    const untilTabCloses = new Promise<void>(() => {});
    void navigator.locks.request('diario-leitura-sqlite', () => {
      resolve();
      return untilTabCloses;
    }).catch(reject);
  });
}

export function DatabaseTabGate({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<'waiting' | 'ready' | 'unavailable'>('waiting');

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    let mounted = true;
    void requestDatabaseAccess().then(
      () => { if (mounted) setStatus('ready'); },
      () => { if (mounted) setStatus('unavailable'); },
    );
    return () => { mounted = false; };
  }, []);

  if (Platform.OS !== 'web' || status === 'ready') return children;

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>
        {status === 'waiting' ? 'Aguardando acesso à biblioteca' : 'Biblioteca indisponível'}
      </Text>
      <Text accessibilityLiveRegion="polite" style={styles.message}>
        {status === 'waiting'
          ? 'Se o Diário de Leitura estiver aberto em outra aba, feche-a. Esta aba continuará automaticamente.'
          : 'Abra o Diário de Leitura em um navegador atualizado, pelo endereço local ou por HTTPS.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  message: { maxWidth: 420, textAlign: 'center' },
});
