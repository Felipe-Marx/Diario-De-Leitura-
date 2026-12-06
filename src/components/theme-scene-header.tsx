import { useId, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { getReaderTheme, normalizeReaderThemeKey } from '@/constants/reader-themes';
import { readerThemeArtwork } from '@/constants/reader-theme-artwork';
import { ReadingIcon } from '@/components/reading-icon';

const sceneStyles = {
  classic: { overlay: 'rgba(20, 17, 15, 0.55)', title: '#FFFEFA', eyebrow: '#FFFEFA' },
  witch: { overlay: 'rgba(25, 18, 30, 0.3)', title: '#F3EBDD', eyebrow: '#F3D28C' },
  space: { overlay: 'rgba(5, 16, 30, 0.6)', title: '#E8F2FA', eyebrow: '#E8F2FA' },
  flowers: { overlay: null, title: '#FFFFFF', eyebrow: '#FFFFFF' },
} as const;

const floralShade = '#3D2333';

type ThemeSceneHeaderProps = {
  themeKey: string | null | undefined;
  eyebrow?: string;
  showThemeIcon?: boolean;
  title: ReactNode;
  subtitle?: string;
  accessory?: ReactNode;
  minHeight?: number;
  titleNumberOfLines?: number;
  subtitleNumberOfLines?: number;
  copyMaxWidth?: ViewStyle['maxWidth'];
  titleStyle?: StyleProp<TextStyle>;
  subtitleStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
};

export function ThemeSceneHeader({
  themeKey,
  eyebrow,
  showThemeIcon = false,
  title,
  subtitle,
  accessory,
  minHeight = 145,
  titleNumberOfLines = 2,
  subtitleNumberOfLines = 3,
  copyMaxWidth,
  titleStyle,
  subtitleStyle,
  style,
}: ThemeSceneHeaderProps) {
  const key = normalizeReaderThemeKey(themeKey);
  const theme = getReaderTheme(key);
  const scene = sceneStyles[key];
  const artwork = readerThemeArtwork[key];
  const shadeId = `floral-shade-${useId().replace(/[^a-z0-9_-]/gi, '')}`;

  return (
    <View
      style={[
        styles.container,
        { minHeight, borderRadius: theme.cardRadius, backgroundColor: theme.soft },
        style,
      ]}
    >
      <Image
        source={artwork.source}
        style={styles.image}
        contentFit="cover"
        cachePolicy="memory-disk"
        accessibilityLabel={artwork.description}
      />
      {/* Resolve the SVG size against this unpadded layer, not the padded header. */}
      <View style={[styles.overlay, { backgroundColor: scene.overlay ?? 'transparent' }]}>
        {scene.overlay === null ? (
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden={true}>
            <Defs>
              <LinearGradient id={shadeId} x1="0%" y1="0%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor={floralShade} stopOpacity={0.65} />
                <Stop offset="48%" stopColor={floralShade} stopOpacity={0.58} />
                <Stop offset="74%" stopColor={floralShade} stopOpacity={0.39} />
                <Stop offset="100%" stopColor="#FFF5F7" stopOpacity={0.20} />
              </LinearGradient>
            </Defs>
            <Rect width={100} height={100} fill={`url(#${shadeId})`} />
          </Svg>
        ) : null}
      </View>
      <View style={[styles.copy, { maxWidth: copyMaxWidth ?? (key === 'flowers' ? '57%' : accessory ? '82%' : '100%') }]}>
        {eyebrow || showThemeIcon ? (
          <View style={styles.eyebrowRow}>
            {eyebrow ? <Text style={[styles.eyebrow, { color: scene.eyebrow }]} numberOfLines={2}>{eyebrow}</Text> : null}
            {showThemeIcon ? <ReadingIcon name={theme.icon} color={scene.eyebrow} size={14} /> : null}
          </View>
        ) : null}
        <Text
          style={[styles.title, { color: scene.title, fontFamily: theme.headingFont }, titleStyle]}
          numberOfLines={titleNumberOfLines}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: scene.title, opacity: key === 'flowers' ? 1 : 0.9 }, subtitleStyle]} numberOfLines={subtitleNumberOfLines}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: 18,
  },
  image: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, pointerEvents: 'none' },
  copy: { zIndex: 1 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  eyebrow: { flexShrink: 1, fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 1.2 },
  title: { fontSize: 28, lineHeight: 34, letterSpacing: -0.5, marginTop: 6 },
  subtitle: { fontSize: 12, lineHeight: 17, marginTop: 5 },
  accessory: { position: 'absolute', top: 16, right: 16, zIndex: 2 },
});
