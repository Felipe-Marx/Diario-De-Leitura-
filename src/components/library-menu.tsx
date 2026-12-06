import { useState } from 'react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { ReadingIcon } from '@/components/reading-icon';
import { getReaderTheme, normalizeReaderThemeKey } from '@/constants/reader-themes';
import { useReaderProfile } from '@/providers/reader-profile';

const destinations = [
  { href: '/', label: 'Biblioteca', icon: 'book-open-text' },
  { href: '/in-progress', label: 'Em andamento', icon: 'clock' },
  { href: '/shelves', label: 'Estantes', icon: 'bookmark-simple' },
  { href: '/stats', label: 'Estatísticas', icon: 'stats' },
  { href: '/profile', label: 'Perfil', icon: 'profile' },
] as const;

const glyphs = {
  close: 'm6 6 12 12M18 6 6 18',
  stats: 'M4 4v16h16M9 15v-3m5 3V7m5 8v-5',
  profile: 'M19 20v-1a7 7 0 0 0-14 0v1m11-12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
};

function MenuGlyph({ name, color }: { name: keyof typeof glyphs; color: string }) {
  return (
    <Svg width={21} height={21} viewBox="0 0 24 24" fill="none" aria-hidden={true}>
      <Path d={glyphs[name]} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

type Section = (typeof destinations)[number]['href'];

export function LibraryMenu({ section }: { section: Section }) {
  const { profile } = useReaderProfile();
  const [open, setOpen] = useState(false);
  const [unavailableAvatar, setUnavailableAvatar] = useState<string | null>(null);
  const theme = getReaderTheme(normalizeReaderThemeKey(profile?.theme_key));
  const avatarUri = profile?.avatar_uri;
  const name = profile?.display_name.trim();
  const displayName = name && name !== 'Pessoa leitora'
    ? name
    : profile?.reader_term === 'masculine' ? 'Leitor' : profile?.reader_term === 'feminine' ? 'Leitora' : 'Pessoa leitora';
  const initial = displayName.charAt(0).toLocaleUpperCase('pt-BR');
  const home = section === '/';
  const close = () => setOpen(false);

  function selectSection(href: Section) {
    close();
    if (href === section) return;
    if (href === '/') router.dismissTo('/');
    else if (home) router.push(href);
    else router.replace(href);
  }

  const avatar = (
    <View aria-hidden={true} style={[styles.avatar, { backgroundColor: theme.soft }]}>
      {avatarUri && avatarUri !== unavailableAvatar ? (
        <Image
          source={{ uri: avatarUri }}
          style={styles.avatarImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={avatarUri}
          onError={() => setUnavailableAvatar(avatarUri)}
        />
      ) : (
        <Text style={[styles.initial, { color: theme.accent }]}>{initial}</Text>
      )}
    </View>
  );

  return (
    <View style={styles.toolbar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Abrir menu de navegação, ${displayName}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        {avatar}
        {home ? (
          <View style={styles.triggerCopy}>
            <Text style={[styles.greeting, { color: theme.muted }]}>Olá,</Text>
            <Text numberOfLines={1} style={[styles.profileName, { color: theme.ink }]}>{displayName}</Text>
          </View>
        ) : (
          <Text style={[styles.toolbarLabel, { color: theme.ink }]}>Menu</Text>
        )}
      </Pressable>
      {home ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Voltar à Biblioteca"
          onPress={() => selectSection('/')}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Text style={[styles.toolbarLabel, { color: theme.accent }]}>‹ Biblioteca</Text>
        </Pressable>
      )}

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={styles.overlay}>
          <View
            onStartShouldSetResponder={() => true}
            onResponderRelease={close}
            accessible={false}
            aria-hidden={true}
            style={styles.scrim}
          />
          <SafeAreaView style={[styles.panel, { backgroundColor: theme.paper, borderColor: theme.line }]} accessibilityViewIsModal>
            <ScrollView contentContainerStyle={styles.panelContent}>
              <View style={[styles.panelHeader, { borderBottomColor: theme.line }]}>
                {avatar}
                <Text accessibilityRole="header" numberOfLines={3} style={[styles.profileName, styles.panelName, { color: theme.ink }]}>
                  {displayName}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Fechar menu"
                  onPress={close}
                  style={({ pressed }) => [styles.closeButton, { backgroundColor: theme.soft }, pressed && styles.pressed]}
                >
                  <MenuGlyph name="close" color={theme.accent} />
                </Pressable>
              </View>
              {destinations.map(({ href, label, icon }) => {
                const current = href === section;
                return (
                  <Pressable
                    key={href}
                    accessibilityRole="button"
                    accessibilityLabel={current ? `${label}, tela atual` : label}
                    onPress={() => selectSection(href)}
                    style={({ pressed }) => [
                      styles.destination,
                      { borderRadius: theme.cardRadius, backgroundColor: current || pressed ? theme.soft : 'transparent' },
                    ]}
                  >
                    {icon === 'stats' || icon === 'profile'
                      ? <MenuGlyph name={icon} color={theme.accent} />
                      : <ReadingIcon name={icon} color={theme.accent} size={21} />}
                    <Text style={[styles.label, { color: theme.ink }, current && styles.currentLabel]}>{label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: { paddingHorizontal: 22, paddingTop: 8, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  trigger: { maxWidth: '100%', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 22, paddingRight: 8 },
  triggerCopy: { minWidth: 0, flexShrink: 1 },
  greeting: { fontSize: 12 },
  profileName: { fontSize: 16, fontWeight: '700' },
  toolbarLabel: { fontSize: 13, fontWeight: '700' },
  back: { minHeight: 44, justifyContent: 'center' },
  avatar: { width: 44, height: 44, borderRadius: 22, flexShrink: 0, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: '100%', height: '100%' },
  initial: { fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.75 },
  overlay: { flex: 1, flexDirection: 'row' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(20, 17, 15, 0.48)' },
  panel: { width: '85%', maxWidth: 320, borderRightWidth: 1 },
  panelContent: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 20, gap: 6 },
  panelHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 16, marginBottom: 10, borderBottomWidth: 1 },
  panelName: { flex: 1 },
  closeButton: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  destination: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { flex: 1, fontSize: 15, fontWeight: '500' },
  currentLabel: { fontWeight: '700' },
});
