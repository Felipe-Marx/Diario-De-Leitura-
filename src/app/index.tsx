import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import Svg, { Path } from 'react-native-svg';

import {
  getBooks,
  type Book,
  type BookStatus,
} from '@/db/books';
import { getReaderTheme, normalizeReaderThemeKey } from '@/constants/reader-themes';
import { ThemeSceneHeader } from '@/components/theme-scene-header';
import { ClockIcon } from '@/components/clock-icon';
import { ReadingIcon } from '@/components/reading-icon';
import { formatRatingValue, RatingStars } from '@/components/rating-stars';
import { useReaderProfile } from '@/providers/reader-profile';
import { changeBookCover, discardNewImage, saveImagePermanently } from '@/services/local-images';
import { libraryYear, matchesLibraryYear } from '@/db/reading-rules';

type Filter = 'todos' | BookStatus;

const palette = {
  paper: '#FFFEFA',
  ink: '#282D25',
  muted: '#777B70',
  green: '#48654B',
  line: '#E9E5DA',
};

const coverWidth = 112;
const coverHeight = 164;
const shelfTopPadding = 14;
const shelfEdgeHeight = 11;
const shelfFinishes = {
  classic: { back: '#F1EADD', border: '#E4D8C7', edge: '#A78058', highlight: '#D2B48E', underside: '#8C6A4A' },
  witch: { back: '#33283D', border: '#50425A', edge: '#674960', highlight: '#97748C', underside: '#483449' },
  space: { back: '#142D43', border: '#29445B', edge: '#365873', highlight: '#6089A8', underside: '#263F58' },
  flowers: { back: '#F6EAE9', border: '#EBD9DB', edge: '#B18277', highlight: '#DBB6A8', underside: '#966B65' },
};

const defaultProfile = {
  display_name: 'Pessoa leitora',
  avatar_uri: null,
  theme_key: 'classic',
  annual_goal: 12,
  reader_term: 'neutral' as const,
};

const filterOptions: { key: Filter; label: string }[] = [
  { key: 'todos', label: 'Todos' },
  { key: 'quero_ler', label: 'Quero ler' },
  { key: 'concluido', label: 'Lidos' },
];

function ShortcutIcon({ kind, color, background, border }: { kind: 'map' | 'clock' | 'shelf'; color: string; background: string; border: string }) {
  return (
    <View style={[styles.shortcutIconFrame, { backgroundColor: background, borderColor: border }]}>
      {kind === 'map' ? (
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
          <Path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0Z" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M15 5.764v15M9 3.236v15" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : null}
      {kind === 'clock' ? <ClockIcon color={color} /> : null}
      {kind === 'shelf' ? <ReadingIcon name="book-open-text" color={color} size={24} /> : null}
    </View>
  );
}

function ShortcutArrow({ color, background, border }: { color: string; background: string; border: string }) {
  return <View style={[styles.arrowFrame, { backgroundColor: background, borderColor: border }]}><Text style={[styles.arrowGlyph, { color }]}>›</Text></View>;
}

export default function HomeScreen() {
  const database = useSQLiteContext();
  const { width } = useWindowDimensions();
  const [books, setBooks] = useState<Book[]>([]);
  const [booksLoaded, setBooksLoaded] = useState(false);
  const [booksLoadError, setBooksLoadError] = useState(false);
  const [filter, setFilter] = useState<Filter>('todos');
  const [selectedYear, setSelectedYear] = useState<number | null>(new Date().getFullYear());
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const { profile: cachedProfile, loading: profileLoading } = useReaderProfile();
  const profile = cachedProfile ?? defaultProfile;
  const themeKey = normalizeReaderThemeKey(profile.theme_key);
  const theme = getReaderTheme(themeKey);
  const shelfFinish = shelfFinishes[themeKey];
  const readerName = profile.display_name === 'Pessoa leitora'
    ? profile.reader_term === 'masculine' ? 'LEITOR' : profile.reader_term === 'feminine' ? 'LEITORA' : 'PESSOA LEITORA'
    : profile.display_name;

  const refreshBooks = useCallback(async (isActive: () => boolean = () => true) => {
    setBooksLoaded(false);
    setBooksLoadError(false);
    try {
      const savedBooks = await getBooks(database);
      if (isActive()) setBooks(savedBooks);
    } catch (error: unknown) {
      if (isActive()) {
        console.error('Failed to load the reading library', error);
        setBooksLoadError(true);
      }
    } finally {
      if (isActive()) setBooksLoaded(true);
    }
  }, [database]);

  useFocusEffect(useCallback(() => {
    let active = true;
    void refreshBooks(() => active);
    return () => { active = false; };
  }, [refreshBooks]));

  const availableYears = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear()]);
    for (const book of books) {
      if (!book.started_at && !book.completed_at && Number.isFinite(libraryYear(book))) years.add(libraryYear(book));
      for (const value of [book.started_at, book.completed_at]) {
        if (value && /^\d{4}-/.test(value)) years.add(Number(value.slice(0, 4)));
      }
    }
    return [...years].sort((a, b) => b - a);
  }, [books]);
  const yearBooks = useMemo(() => books.filter((book) => matchesLibraryYear(book, selectedYear)), [books, selectedYear]);
  const visibleBooks = useMemo(
    () => (filter === 'todos' ? yearBooks : yearBooks.filter((book) => book.status === filter)),
    [yearBooks, filter],
  );
  const yearLabel = selectedYear === null ? 'Todos os anos' : String(selectedYear);
  const readingCount = yearBooks.filter((book) => book.status === 'lendo').length;
  const finishedCount = books.filter((book) => book.status === 'concluido' && (selectedYear === null || book.completed_at?.slice(0, 4) === String(selectedYear))).length;

  function handleCoverMenu(book: Book) {
    const actions: { text: string; onPress?: () => void; style?: 'cancel' | 'destructive' }[] = [
      { text: 'Escolher foto do aparelho', onPress: () => void pickCustomCover(book) },
    ];
    if (book.custom_cover_uri) {
      actions.push({
        text: book.google_cover_uri ? 'Voltar à capa do Google' : 'Remover foto personalizada',
        onPress: async () => {
          try {
            await changeBookCover(database, book.id, null);
            setBooks(await getBooks(database));
          } catch {
            Alert.alert('Não foi possível remover a capa', 'Tente novamente.');
          }
        },
      });
    }
    actions.push({ text: 'Cancelar', style: 'cancel' });
    Alert.alert('Personalizar capa', `Escolha a imagem para “${book.title}”.`, actions);
  }

  async function pickCustomCover(book: Book) {
    let storedCover: string | null = null;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [2, 3], quality: 0.9 });
      if (result.canceled || !result.assets[0]) return;
      storedCover = await saveImagePermanently(result.assets[0].uri, `book-cover-${book.id}`);
      await changeBookCover(database, book.id, storedCover);
      storedCover = null;
      setBooks(await getBooks(database));
    } catch {
      discardNewImage(storedCover);
      Alert.alert('Não foi possível salvar a capa', 'Tente escolher outra imagem.');
    }
  }

  function renderBook({ item }: { item: Book }) {
    const coverUri = item.custom_cover_uri ?? item.google_cover_uri;
    const rating = item.rating;
    const accessibilityLabel = rating === null
      ? `Abrir ${item.title}; mantenha pressionado para personalizar a capa`
      : `Abrir ${item.title}; avaliação ${formatRatingValue(rating)} de 5 estrelas; mantenha pressionado para personalizar a capa`;
    return (
      <Pressable onPress={() => router.push({ pathname: '/book/[id]', params: { id: String(item.id) } })} onLongPress={() => handleCoverMenu(item)} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={({ pressed }) => [styles.coverCard, pressed && styles.pressedButton]}>
        <View style={[styles.coverTile, { backgroundColor: theme.soft }]}>
          {coverUri ? <Image source={{ uri: coverUri }} style={styles.coverImage} contentFit="cover" cachePolicy="disk" recyclingKey={coverUri} /> : <View style={[styles.coverImage, styles.coverPlaceholder]}><ReadingIcon name="book-open-text" color={theme.accent} size={34} /></View>}
          <View aria-hidden={true} style={styles.coverSpine} />
        </View>
        <View style={styles.coverCaption}>
          <View style={styles.coverLabel}>
            <Text numberOfLines={2} style={[styles.coverTitle, { color: theme.ink }]}>{item.title}</Text>
          </View>
          {rating !== null ? (
            <View style={styles.coverRating}>
              <RatingStars rating={rating} size={13} color="#D69E42" emptyColor={theme.muted} />
              <Text style={[styles.coverRatingValue, { color: theme.ink }]}>{formatRatingValue(rating)}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  }

  if (profileLoading || !cachedProfile) {
    return <SafeAreaView style={styles.loadingScreen}><ActivityIndicator color="#777B70" /></SafeAreaView>;
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <FlatList
        data={[]}
        contentContainerStyle={styles.listContent}
        initialNumToRender={3}
        maxToRenderPerBatch={4}
        windowSize={7}
        ListHeaderComponent={
          <View>
            <ThemeSceneHeader
              themeKey={profile.theme_key}
              eyebrow={`OLÁ, ${readerName.toLocaleUpperCase('pt-BR')}`}
              showThemeIcon
              title={<>Entre páginas,{'\n'}<Text style={{ fontFamily: theme.headingAccentFont ?? theme.headingFont }}>um mundo seu.</Text></>}
              subtitle={`${selectedYear === null ? 'Todos os anos' : `Estante ${selectedYear}`} · ${yearBooks.length} ${yearBooks.length === 1 ? 'livro' : 'livros'}`}
              minHeight={208}
              titleNumberOfLines={3}
              copyMaxWidth={themeKey === 'flowers' ? '82%' : undefined}
              titleStyle={[styles.homeTitle, themeKey === 'witch' && styles.witchHomeTitle, width < 345 && styles.compactHomeTitle]}
              style={styles.homeScene}
              accessory={
                <Pressable onPress={() => router.push('/profile')} style={[styles.headerIcon, { backgroundColor: theme.paper, borderColor: '#FFFFFF' }]} accessibilityRole="button" accessibilityLabel="Abrir perfil">
                {profile.avatar_uri ? <Image source={{ uri: profile.avatar_uri }} style={styles.headerAvatar} contentFit="cover" cachePolicy="memory-disk" /> : <Text style={[styles.headerIconText, { color: theme.accent }]}>{profile.display_name.trim().charAt(0).toUpperCase() || 'L'}</Text>}
                </Pressable>
              }
            />
            <View style={[styles.summary, { backgroundColor: theme.accent }]}>
              <View style={styles.summaryItem}>
                <Text style={[styles.summaryNumber, { color: theme.buttonText }]}>{readingCount}</Text>
                <Text style={[styles.summaryLabel, { color: theme.buttonText, opacity: 0.82 }]}>em leitura</Text>
              </View>
              <View style={[styles.summaryDivider, { backgroundColor: 'rgba(255,255,255,0.35)' }]} />
              <View style={styles.summaryItem}>
                <Text style={[styles.summaryNumber, { color: theme.buttonText }]}>{finishedCount}</Text>
                <Text style={[styles.summaryLabel, { color: theme.buttonText, opacity: 0.82 }]}>{selectedYear === null ? 'total de livros concluídos' : `${selectedYear} · meta de ${profile.annual_goal}`}</Text>
              </View>
              <ReadingIcon name={theme.icon} color={theme.buttonText} size={30} style={styles.summaryIcon} />
            </View>
            <View style={styles.shortcutList}>
              <Pressable accessibilityRole="button" accessibilityLabel="Abrir estatísticas e mapa de leitura" onPress={() => router.push('/stats')} style={[styles.shortcutCard, { backgroundColor: theme.paper, borderColor: theme.line, borderRadius: theme.cardRadius }]}>
                <ShortcutIcon kind="map" color={theme.accent} background={theme.soft} border={theme.line} />
                <View style={styles.statisticsCopy}><Text style={[styles.statisticsTitle, { color: theme.ink }]}>Seu mapa de leitura</Text><Text style={[styles.statisticsSubtitle, { color: theme.muted }]}>Páginas por dia e estatísticas do ano</Text></View>
                <ShortcutArrow color={theme.accent} background={theme.soft} border={theme.line} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => router.push('/in-progress')} style={[styles.shortcutCard, { backgroundColor: theme.paper, borderColor: theme.line, borderRadius: theme.cardRadius }]}>
                <ShortcutIcon kind="clock" color={theme.accent} background={theme.soft} border={theme.line} />
                <View style={styles.statisticsCopy}><Text style={[styles.statisticsTitle, { color: theme.ink }]}>Em andamento</Text><Text style={[styles.statisticsSubtitle, { color: theme.muted }]}>Continue de onde você parou</Text></View>
                <ShortcutArrow color={theme.accent} background={theme.soft} border={theme.line} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => router.push('/shelves')} style={[styles.shortcutCard, { backgroundColor: theme.paper, borderColor: theme.line, borderRadius: theme.cardRadius }]}>
                <ShortcutIcon kind="shelf" color={theme.accent} background={theme.soft} border={theme.line} />
                <View style={styles.statisticsCopy}><Text style={[styles.statisticsTitle, { color: theme.ink }]}>Suas estantes</Text><Text style={[styles.statisticsSubtitle, { color: theme.muted }]}>Organize os livros em coleções</Text></View>
                <ShortcutArrow color={theme.accent} background={theme.soft} border={theme.line} />
              </Pressable>
            </View>
            <View style={[styles.libraryPanel, { backgroundColor: theme.paper, borderColor: theme.line, borderRadius: theme.cardRadius }]}>
              <View style={styles.sectionHeading}>
                <View style={styles.sectionCopy}>
                  <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.ink, fontFamily: theme.headingFont }]}>Livros</Text>
                  {booksLoaded && !booksLoadError ? (
                    <Text style={[styles.bookCount, { color: theme.muted }]}>
                      {visibleBooks.length} {visibleBooks.length === 1 ? 'livro' : 'livros'}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Adicionar livro"
                  onPress={() => router.push('/add-book')}
                  style={({ pressed }) => [styles.addButton, { backgroundColor: theme.accent }, pressed && styles.pressedButton]}
                >
                  <Svg width={15} height={15} viewBox="0 0 16 16" fill="none" aria-hidden={true}>
                    <Path d="M8 3.5v9m-4.5-4.5h9" stroke={theme.buttonText} strokeWidth={1.6} strokeLinecap="round" />
                  </Svg>
                  <Text style={[styles.addButtonText, { color: theme.buttonText }]}>Adicionar</Text>
                </Pressable>
              </View>
              <View style={[styles.filterBar, { borderTopColor: theme.line }]}>
                <View accessibilityRole="radiogroup" accessibilityLabel="Status de leitura" style={[styles.statusFilters, { backgroundColor: theme.background, borderColor: theme.line }]}>
                  {filterOptions.map(({ key, label }) => {
                    const selected = filter === key;
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="radio"
                        aria-checked={selected}
                        onPress={() => setFilter(key)}
                        style={[styles.statusOption, selected && { backgroundColor: theme.soft }]}
                      >
                        <Text style={[styles.filterText, { color: selected ? theme.accent : theme.muted }, selected && styles.filterTextActive]}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Ano da estante: ${yearLabel}`}
                  aria-expanded={yearPickerOpen}
                  onPress={() => setYearPickerOpen((open) => !open)}
                  style={[styles.yearTrigger, { borderColor: theme.line, backgroundColor: yearPickerOpen ? theme.soft : theme.paper }]}
                >
                  <Text style={[styles.filterText, styles.filterTextActive, { color: theme.accent }]}>{yearLabel}</Text>
                  <Svg width={14} height={14} viewBox="0 0 16 16" fill="none" aria-hidden={true}>
                    <Path d={yearPickerOpen ? 'm4 10 4-4 4 4' : 'm4 6 4 4 4-4'} stroke={theme.accent} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                </Pressable>
              </View>
              {yearPickerOpen ? (
                <ScrollView horizontal accessibilityRole="radiogroup" accessibilityLabel="Opções de ano" contentContainerStyle={styles.yearOptions}>
                  {[null, ...availableYears].map((year) => {
                    const selected = selectedYear === year;
                    return (
                      <Pressable
                        key={year ?? 'todos'}
                        accessibilityRole="radio"
                        aria-checked={selected}
                        onPress={() => { setSelectedYear(year); setYearPickerOpen(false); }}
                        style={[styles.yearOption, { backgroundColor: selected ? theme.soft : theme.background, borderColor: theme.line }]}
                      >
                        <Text style={[styles.filterText, { color: selected ? theme.accent : theme.muted }, selected && styles.filterTextActive]}>{year ?? 'Todos os anos'}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
              {booksLoadError ? (
                <View style={styles.emptyState}>
                  <Text style={[styles.emptyTitle, { color: theme.ink }]}>Não foi possível carregar a biblioteca</Text>
                  <Text style={[styles.emptyText, { color: theme.muted }]}>Tente novamente em alguns instantes.</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void refreshBooks()}
                    style={[styles.loadErrorAction, { backgroundColor: theme.accent, borderRadius: theme.cardRadius }]}
                  >
                    <Text style={[styles.addButtonText, { color: theme.buttonText }]}>Tentar novamente</Text>
                  </Pressable>
                </View>
              ) : visibleBooks.length > 0 ? (
                <>
                  <View style={[styles.shelfWell, { backgroundColor: shelfFinish.back, borderColor: shelfFinish.border, borderRadius: Math.max(8, theme.cardRadius - 5) }]}>
                    <View aria-hidden={true} style={[styles.shelfEdge, { backgroundColor: shelfFinish.edge, borderTopColor: shelfFinish.highlight, borderBottomColor: shelfFinish.underside }]} />
                    <FlatList
                      horizontal
                      data={visibleBooks}
                      keyExtractor={(book) => String(book.id)}
                      renderItem={renderBook}
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.coverRail}
                      initialNumToRender={5}
                      maxToRenderPerBatch={5}
                      windowSize={5}
                    />
                  </View>
                  <Text style={[styles.coverHint, { color: theme.muted }]}>Mantenha uma capa pressionada para personalizá-la.</Text>
                </>
              ) : booksLoaded ? <View style={styles.emptyState}>
                <ReadingIcon name="book-open-text" color={theme.accent} size={34} style={styles.emptyIcon} />
                <Text style={[styles.emptyTitle, { color: theme.ink }]}>{books.length === 0 ? 'Sua estante começa aqui' : 'Nada por aqui ainda'}</Text>
                <Text style={[styles.emptyText, { color: theme.muted }]}>{books.length === 0 ? 'Adicione um livro para começar.' : 'Escolha outro filtro para ver seus livros.'}</Text>
              </View> : null}
            </View>
          </View>
        }
        ListEmptyComponent={<View style={{ height: booksLoaded ? 0 : 44, alignItems: 'center', justifyContent: 'center' }}>{!booksLoaded && <ActivityIndicator color={theme.accent} />}</View>}
      />

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  loadingScreen: { flex: 1, backgroundColor: '#171717', alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: 22, paddingBottom: 38 },
  homeScene: { marginTop: 12, marginBottom: 20 },
  homeTitle: { fontSize: 31, lineHeight: 37 },
  witchHomeTitle: { fontSize: 28, lineHeight: 35 },
  compactHomeTitle: { fontSize: 25, lineHeight: 31 },
  headerIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginTop: 8, overflow: 'hidden', borderWidth: 1 },
  headerIconText: { fontSize: 19, fontWeight: '700' },
  headerAvatar: { width: 48, height: 48, borderRadius: 24 },
  summary: { backgroundColor: palette.green, borderRadius: 18, paddingVertical: 18, paddingHorizontal: 21, flexDirection: 'row', alignItems: 'center', marginBottom: 30 },
  summaryItem: { minWidth: 90 },
  summaryNumber: { color: '#FFFDF6', fontSize: 25, fontWeight: '700' },
  summaryLabel: { color: '#DCE5D8', fontSize: 12, marginTop: 2 },
  summaryDivider: { width: 1, height: 37, backgroundColor: '#82927D', marginHorizontal: 18 },
  summaryIcon: { marginLeft: 'auto' },
  shortcutList: { gap: 10, marginBottom: 25 },
  shortcutCard: { minHeight: 76, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  shortcutIconFrame: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  arrowFrame: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  arrowGlyph: { fontSize: 21, lineHeight: 24, marginTop: -1 },
  statisticsCopy: { flex: 1, gap: 4 },
  statisticsTitle: { fontSize: 12, fontWeight: '700' },
  statisticsSubtitle: { fontSize: 11, lineHeight: 15 },
  libraryPanel: { padding: 12, borderWidth: 1, gap: 12 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  sectionCopy: { flex: 1, gap: 1, paddingLeft: 2 },
  sectionTitle: { fontSize: 23, letterSpacing: -0.55 },
  bookCount: { fontSize: 12, lineHeight: 17 },
  addButton: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  addButtonText: { fontWeight: '700', fontSize: 13 },
  pressedButton: { opacity: 0.82 },
  filterBar: { paddingTop: 10, borderTopWidth: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  statusFilters: { flexGrow: 1, flexBasis: 172, flexDirection: 'row', padding: 3, borderRadius: 10, borderWidth: 1 },
  statusOption: { flexGrow: 1, minHeight: 44, paddingHorizontal: 6, paddingVertical: 5, borderRadius: 7, justifyContent: 'center', alignItems: 'center' },
  filterText: { fontSize: 12, textAlign: 'center', fontWeight: '500' },
  filterTextActive: { fontWeight: '700' },
  yearTrigger: { minHeight: 44, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  yearOptions: { gap: 6 },
  yearOption: { minHeight: 44, paddingHorizontal: 11, paddingVertical: 7, justifyContent: 'center', borderRadius: 8, borderWidth: 1 },
  coverHint: { fontSize: 11, lineHeight: 16, paddingHorizontal: 2 },
  shelfWell: { borderWidth: 1, overflow: 'hidden' },
  shelfEdge: { position: 'absolute', top: shelfTopPadding + coverHeight, left: 0, right: 0, height: shelfEdgeHeight, borderTopWidth: 3, borderBottomWidth: 2, pointerEvents: 'none' },
  coverRail: { gap: 15, paddingTop: shelfTopPadding, paddingHorizontal: 12, paddingBottom: 10, alignItems: 'flex-start' },
  coverCard: { width: coverWidth, alignItems: 'center' },
  coverTile: { width: coverWidth, height: coverHeight, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, borderTopRightRadius: 7, borderBottomRightRadius: 7, overflow: 'hidden', boxShadow: '2px 2px 7px rgba(38, 25, 19, 0.28)' },
  coverImage: { width: '100%', height: '100%' },
  coverSpine: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 4, backgroundColor: 'rgba(33, 24, 20, 0.25)', borderRightWidth: 1, borderRightColor: 'rgba(255, 255, 255, 0.18)', pointerEvents: 'none' },
  coverPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  coverCaption: { width: '100%', minHeight: shelfEdgeHeight + 52, paddingTop: shelfEdgeHeight + 7, alignItems: 'center', gap: 3 },
  coverLabel: { width: '100%', minHeight: 26, justifyContent: 'center' },
  coverTitle: { fontSize: 11, lineHeight: 13, fontWeight: '700', textAlign: 'center' },
  coverRating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  coverRatingValue: { fontSize: 11, fontWeight: '700' },
  emptyState: { alignItems: 'center', paddingHorizontal: 25, paddingVertical: 38 },
  emptyIcon: { marginBottom: 12 },
  emptyTitle: { color: palette.ink, fontSize: 16, fontWeight: '700' },
  emptyText: { color: palette.muted, fontSize: 12, textAlign: 'center', lineHeight: 18, marginTop: 7 },
  loadErrorAction: { paddingHorizontal: 16, paddingVertical: 11, marginTop: 14 },
});
