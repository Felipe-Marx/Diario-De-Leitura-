import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import * as ImagePicker from 'expo-image-picker';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';

import { createBook } from '@/db/books';
import { parsePageCount, validateReadingDates } from '@/db/reading-rules';
import { getReaderTheme, normalizeReaderThemeKey } from '@/constants/reader-themes';
import { ThemeSceneHeader } from '@/components/theme-scene-header';
import { ReadingIcon } from '@/components/reading-icon';
import { searchGoogleBooks, type GoogleBook } from '@/services/google-books';
import { discardNewImage, saveImagePermanently } from '@/services/local-images';
import { useReaderProfile } from '@/providers/reader-profile';

export default function AddBookScreen() {
  const database = useSQLiteContext();
  const { profile, loading: profileLoading } = useReaderProfile();
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<GoogleBook[]>([]);
  const [selectedBook, setSelectedBook] = useState<GoogleBook | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [format, setFormat] = useState<'fisico' | 'kindle'>('fisico');
  const [startedAt, setStartedAt] = useState('');
  const [completedAt, setCompletedAt] = useState('');
  const [openDatePicker, setOpenDatePicker] = useState<'started' | 'completed' | null>(null);
  const [customCoverUri, setCustomCoverUri] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [saving, setSaving] = useState(false);
  const requestId = useRef(0);
  const saveBusy = useRef(false);
  useEffect(() => () => { requestId.current += 1; }, []);

  const theme = getReaderTheme(normalizeReaderThemeKey(profile?.theme_key));

  async function handleSearch() {
    if (!searchTerm.trim()) {
      Alert.alert('O que vamos procurar?', 'Digite um título ou nome de autor.');
      return;
    }
    const id = ++requestId.current;
    setSearching(true);
    setSearched(false);
    setResults([]);
    setSearchError(null);
    try {
      const books = await searchGoogleBooks(searchTerm);
      if (id === requestId.current) {
        setResults(books);
        setSearched(true);
      }
    } catch (error) {
      if (id === requestId.current) setSearchError(error instanceof Error ? error.message : 'Tente novamente em instantes.');
    } finally {
      if (id === requestId.current) setSearching(false);
    }
  }

  function selectResult(book: GoogleBook) {
    setSelectedBook(book);
    setTitle(book.title);
    setAuthor(book.author === 'Autor não informado' ? '' : book.author);
    setTotalPages(book.pageCount ? String(book.pageCount) : '');
    setResults([]);
    setSearched(false);
  }

  async function handlePickCover() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [2, 3],
        quality: 0.9,
      });
      if (!result.canceled && result.assets[0]) {
        setCustomCoverUri(result.assets[0].uri);
      }
    } catch {
      Alert.alert('Não foi possível escolher a capa', 'Verifique o acesso às fotos e tente novamente.');
    }
  }

  async function handleSave() {
    if (saveBusy.current) return;
    const pageCount = parsePageCount(totalPages);
    if (!title.trim() || !author.trim() || pageCount === null || pageCount < 1) {
      Alert.alert('Confira os dados', 'Informe título, autor e um número de páginas maior que zero.');
      return;
    }
    try {
      validateReadingDates(startedAt.trim() || null, completedAt.trim() || null);
    } catch (error) {
      Alert.alert('Confira as datas', error instanceof Error ? error.message : 'Informe datas válidas.');
      return;
    }

    saveBusy.current = true;
    setSaving(true);
    let storedCover: string | null = null;
    try {
      if (customCoverUri) storedCover = await saveImagePermanently(customCoverUri, 'book-cover');
      await createBook(database, {
        title,
        author,
        total_pages: pageCount,
        format,
        google_volume_id: selectedBook?.id ?? null,
        google_info_link: selectedBook?.infoLink ?? null,
        google_cover_uri: selectedBook?.coverUri ?? null,
        custom_cover_uri: storedCover,
        started_at: startedAt.trim() || null,
        completed_at: completedAt.trim() || null,
      });
    } catch {
      discardNewImage(storedCover);
      Alert.alert('Não foi possível salvar', 'Tente adicionar o livro novamente.');
      return;
    } finally {
      saveBusy.current = false;
      setSaving(false);
    }
    router.back();
  }

  const displayedCover = customCoverUri ?? selectedBook?.coverUri ?? null;

  if (profileLoading || !profile) {
    return <SafeAreaView style={styles.loadingScreen}><ActivityIndicator color="#777B70" /></SafeAreaView>;
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} accessibilityRole="button"><Text style={[styles.back, { color: theme.accent }]}>‹ Voltar</Text></Pressable>
          <View style={styles.stepGroup}>
            <Text style={[styles.step, { color: theme.accent }]}>ESTANTE · NOVO LIVRO</Text>
            <ReadingIcon name={theme.icon} color={theme.accent} size={14} />
          </View>
        </View>
        <ThemeSceneHeader
          themeKey={profile.theme_key}
          eyebrow="UM NOVO CAPÍTULO"
          title="Encontre seu próximo capítulo."
          subtitle="Busque na biblioteca do Google ou preencha os dados por conta própria."
          minHeight={172}
          titleNumberOfLines={3}
          style={styles.sceneHeader}
        />

        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Powered by Google Books"
          style={styles.googleBrand}
          onPress={() => void Linking.openURL('https://www.google.com')}
        >
          <Image
            source={require('../../assets/images/google-books-powered-by.png')}
            style={styles.googleBrandImage}
            contentFit="contain"
            accessibilityLabel="Powered by Google"
          />
        </Pressable>
        <View style={styles.searchRow}>
          <TextInput
            value={searchTerm}
            onChangeText={(value) => {
              requestId.current += 1;
              setSearchTerm(value);
              setResults([]);
              setSearched(false);
              setSearchError(null);
              setSearching(false);
            }}
            accessibilityLabel="Pesquisar livros por título ou autor"
            onSubmitEditing={() => void handleSearch()}
            placeholder="Título ou autor"
            placeholderTextColor={theme.muted}
            style={[styles.searchInput, { backgroundColor: theme.paper, borderColor: theme.line, color: theme.ink }]}
            returnKeyType="search"
          />
          <Pressable accessibilityRole="button" style={[styles.searchButton, { backgroundColor: theme.accent, borderRadius: theme.cardRadius }]} onPress={() => void handleSearch()} disabled={searching}>
            {searching ? <ActivityIndicator color={theme.buttonText} /> : <Text style={[styles.searchButtonText, { color: theme.buttonText }]}>Pesquisar</Text>}
          </Pressable>
        </View>
        {results.length > 0 && (
          <View style={[styles.resultsBox, { backgroundColor: theme.paper, borderColor: theme.line }]}>
            <Text style={[styles.resultsTitle, { color: theme.muted }]}>RESULTADOS DA PESQUISA DO GOOGLE BOOKS</Text>
            {results.map((book) => (
              <View key={book.id} style={[styles.resultRow, { borderTopColor: theme.line }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Adicionar ${book.title} de ${book.author}`} style={styles.resultSelect} onPress={() => selectResult(book)}>
                  {book.coverUri ? <Image source={{ uri: book.coverUri }} style={styles.resultCover} contentFit="cover" cachePolicy="disk" /> : <View style={[styles.resultCover, styles.coverPlaceholder]}><ReadingIcon name="book-open-text" color={theme.accent} size={20} /></View>}
                  <View style={styles.resultText}>
                    <Text style={[styles.resultBookTitle, { color: theme.ink, fontFamily: theme.headingFont }]} numberOfLines={2}>{book.title}</Text>
                    <Text style={[styles.resultAuthor, { color: theme.muted }]} numberOfLines={1}>{book.author}</Text>
                    <Text style={[styles.resultPages, { color: theme.accent }]}>{book.pageCount ? `${book.pageCount} páginas` : 'Páginas não informadas'}</Text>
                  </View>
                  <Text style={[styles.resultArrow, { color: theme.accent }]}>＋</Text>
                </Pressable>
                <Pressable accessibilityRole="link" accessibilityLabel={`Ver ${book.title} no Google Books`} style={styles.googleLink} onPress={() => void Linking.openURL(book.infoLink)}>
                  <Text style={[styles.googleLinkText, { color: theme.accent }]}>Ver no Google Books ↗</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
        {searchError && <Text style={[styles.searchHint, { color: theme.muted }]}>{searchError}</Text>}
        {searched && !searchError && results.length === 0 && !searching && (
          <Text style={[styles.searchHint, { color: theme.muted }]}>A busca não encontrou livros ainda. Confira o termo ou preencha os dados abaixo.</Text>
        )}

        <View style={styles.formHeading}>
          <Text style={[styles.formTitle, { color: theme.ink, fontFamily: theme.headingFont }]}>Detalhes do livro</Text>
          {selectedBook && <Text style={[styles.googleTag, { color: theme.accent }]}>DADOS DO GOOGLE</Text>}
        </View>
        <Text style={[styles.label, { color: theme.ink }]}>Título</Text>
        <TextInput accessibilityLabel="Título do livro" value={title} onChangeText={setTitle} placeholder="Nome do livro" placeholderTextColor={theme.muted} style={[styles.input, { backgroundColor: theme.paper, borderColor: theme.line, color: theme.ink }]} />
        <Text style={[styles.label, { color: theme.ink }]}>Autor</Text>
        <TextInput accessibilityLabel="Autor do livro" value={author} onChangeText={setAuthor} placeholder="Nome do autor" placeholderTextColor={theme.muted} style={[styles.input, { backgroundColor: theme.paper, borderColor: theme.line, color: theme.ink }]} />
        <Text style={[styles.label, { color: theme.ink }]}>Número de páginas</Text>
        <TextInput accessibilityLabel="Número total de páginas" value={totalPages} onChangeText={setTotalPages} placeholder="Ex.: 240" placeholderTextColor={theme.muted} style={[styles.input, { backgroundColor: theme.paper, borderColor: theme.line, color: theme.ink }]} keyboardType="number-pad" />

        <Text style={[styles.label, { color: theme.ink }]}>Formato do livro</Text>
        <View style={styles.formatOptions}>
          {([{ value: 'fisico', label: 'Físico' }, { value: 'kindle', label: 'eBook Kindle' }] as const).map((option) => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ selected: format === option.value }} onPress={() => setFormat(option.value)} style={[styles.formatOption, { backgroundColor: format === option.value ? theme.soft : theme.paper, borderColor: format === option.value ? theme.accent : theme.line }]}><Text style={{ color: format === option.value ? theme.accent : theme.muted, fontSize: 12, fontWeight: '600' }}>{option.label}</Text></Pressable>)}
        </View>

        <ReadingDateField label="Data de início da leitura (opcional)" value={startedAt} onChange={setStartedAt} isOpen={openDatePicker === 'started'} onOpen={() => setOpenDatePicker('started')} onClose={() => setOpenDatePicker(null)} theme={theme} />
        <ReadingDateField label="Data de conclusão (opcional)" value={completedAt} onChange={setCompletedAt} isOpen={openDatePicker === 'completed'} onOpen={() => setOpenDatePicker('completed')} onClose={() => setOpenDatePicker(null)} theme={theme} />

        <Text style={[styles.label, { color: theme.ink }]}>Capa</Text>
        <View style={[styles.coverEditor, { backgroundColor: theme.paper, borderColor: theme.line }]}>
          {displayedCover ? <Image source={{ uri: displayedCover }} style={styles.coverPreview} contentFit="cover" cachePolicy="disk" /> : <View style={[styles.coverPreview, styles.coverPlaceholder]}><ReadingIcon name="book-open-text" color={theme.accent} size={29} /></View>}
          <View style={styles.coverActions}>
            <Text style={[styles.coverChoice, { color: theme.muted }]}>{customCoverUri ? 'Sua foto escolhida' : selectedBook?.coverUri ? 'Capa do Google Books' : 'Escolha uma capa'}</Text>
            <Pressable accessibilityRole="button" style={[styles.coverButton, { backgroundColor: theme.soft }]} onPress={() => void handlePickCover()}>
              <Text style={[styles.coverButtonText, { color: theme.accent }]}>{displayedCover ? 'Escolher outra foto' : 'Escolher foto'}</Text>
            </Pressable>
            {customCoverUri && selectedBook?.coverUri && (
              <Pressable accessibilityRole="button" onPress={() => setCustomCoverUri(null)}><Text style={styles.restoreText}>Usar capa do Google</Text></Pressable>
            )}
          </View>
        </View>

        <Pressable accessibilityRole="button" style={[styles.saveButton, { backgroundColor: theme.accent }, saving && styles.disabled]} onPress={() => void handleSave()} disabled={saving}>
          <Text style={[styles.saveButtonText, { color: theme.buttonText }]}>{saving ? 'Salvando…' : 'Adicionar à estante'}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function ReadingDateField({ label, value, onChange, isOpen, onOpen, onClose, theme }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  theme: ReturnType<typeof getReaderTheme>;
}) {
  const selectedDate = value ? dateFromIso(value) : new Date();
  return (
    <View>
      <Text style={[styles.label, { color: theme.ink }]}>{label}</Text>
      <View style={[styles.dateField, { backgroundColor: theme.paper, borderColor: theme.line }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value ? formatDate(value) : 'nenhuma data selecionada'}. Abrir calendário`} onPress={onOpen} style={styles.dateButton}>
          <Text style={[styles.dateValue, { color: value ? theme.ink : theme.muted }]}>{value ? formatDate(value) : 'Selecionar data'}</Text>
          <Text style={[styles.dateIcon, { color: theme.accent }]} accessibilityElementsHidden>▦</Text>
        </Pressable>
        {value ? <Pressable accessibilityRole="button" accessibilityLabel={`Limpar ${label}`} onPress={() => onChange('')} style={styles.clearDate}><Text style={[styles.clearDateText, { color: theme.accent }]}>Limpar</Text></Pressable> : null}
      </View>
      {isOpen ? (
        <View style={[styles.datePickerBox, { backgroundColor: theme.paper, borderColor: theme.line }]}>
          <DateTimePicker value={selectedDate} mode="date" display="inline" presentation={Platform.OS === 'android' ? 'dialog' : 'inline'} locale="pt_BR" accentColor={theme.accent} positiveButton={{ label: 'Confirmar' }} negativeButton={{ label: 'Cancelar' }} onValueChange={(_event, date) => { onChange(toIsoDate(date)); if (Platform.OS === 'android') onClose(); }} />
          <Pressable accessibilityRole="button" onPress={onClose} style={[styles.dateDone, { backgroundColor: theme.accent }]}><Text style={[styles.dateDoneText, { color: theme.buttonText }]}>Concluir</Text></Pressable>
        </View>
      ) : null}
    </View>
  );
}

function dateFromIso(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

function toIsoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(value: string) {
  return dateFromIso(value).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
}
const styles = StyleSheet.create({
  loadingScreen: { flex: 1, backgroundColor: '#171717', alignItems: 'center', justifyContent: 'center' },
  dateField: { minHeight: 46, paddingLeft: 13, paddingRight: 10, borderWidth: 1, borderRadius: 10, flexDirection: 'row', alignItems: 'center' },
  dateButton: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateValue: { fontSize: 13 },
  dateIcon: { fontSize: 18, paddingHorizontal: 8 },
  clearDate: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 7 },
  clearDateText: { fontSize: 12, fontWeight: '700' },
  datePickerBox: { marginTop: 8, padding: 8, borderWidth: 1, borderRadius: 12 },
  dateDone: { minHeight: 42, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  dateDoneText: { fontSize: 12, fontWeight: '700' },
  safeArea: { flex: 1, backgroundColor: '#F7F4EC' },
  content: { paddingHorizontal: 22, paddingBottom: 35 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  back: { color: '#48654B', fontWeight: '700', fontSize: 13 },
  stepGroup: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5 },
  step: { flexShrink: 1, fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  sceneHeader: { marginBottom: 18 },
  searchRow: { flexDirection: 'row', gap: 8 },
  formatOptions: { flexDirection: 'row', gap: 9, marginTop: 4, marginBottom: 9 },
  formatOption: { minHeight: 40, paddingHorizontal: 14, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  searchInput: { flex: 1, height: 48, borderRadius: 12, backgroundColor: '#FFFEFA', borderColor: '#E9E5DA', borderWidth: 1, paddingHorizontal: 14, color: '#282D25', fontSize: 14 },
  searchButton: { minWidth: 78, paddingHorizontal: 14, borderRadius: 12, backgroundColor: '#48654B', alignItems: 'center', justifyContent: 'center' },
  searchButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  resultsBox: { marginTop: 12, borderRadius: 14, borderWidth: 1, borderColor: '#E9E5DA', backgroundColor: '#FFFEFA', paddingHorizontal: 12, paddingVertical: 10 },
  resultsTitle: { color: '#777B70', fontSize: 10, letterSpacing: 1, fontWeight: '700', marginBottom: 4 },
  googleBrand: { alignSelf: 'flex-end', marginBottom: 5 },
  googleBrandImage: { width: 62, height: 30 },
  resultRow: { paddingVertical: 9, borderTopWidth: 1, borderTopColor: '#F0EDE4' },
  resultSelect: { flexDirection: 'row', alignItems: 'center' },
  resultCover: { width: 38, height: 54, borderRadius: 4, backgroundColor: '#E8D8C1' },
  coverPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  resultText: { flex: 1, paddingHorizontal: 10 },
  resultBookTitle: { color: '#282D25', fontSize: 13, fontWeight: '700', lineHeight: 18 },
  resultAuthor: { color: '#777B70', fontSize: 11, marginTop: 3 },
  resultPages: { color: '#48654B', fontSize: 11, marginTop: 3 },
  resultArrow: { color: '#48654B', fontSize: 20, paddingHorizontal: 4 },
  googleLink: { alignSelf: 'flex-end', paddingVertical: 5 },
  googleLinkText: { color: '#48654B', fontSize: 11, fontWeight: '700' },
  searchHint: { color: '#777B70', fontSize: 12, lineHeight: 18, marginTop: 10 },
  formHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 25, marginBottom: 2 },
  formTitle: { color: '#282D25', fontSize: 17, fontWeight: '700' },
  googleTag: { color: '#48654B', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  label: { color: '#282D25', fontSize: 12, fontWeight: '600', marginTop: 14, marginBottom: 6 },
  input: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 13, borderWidth: 1, borderColor: '#E9E5DA', borderRadius: 10, backgroundColor: '#FFFEFA', color: '#282D25', fontSize: 14 },
  coverEditor: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 13, backgroundColor: '#FFFEFA', borderWidth: 1, borderColor: '#E9E5DA' },
  coverPreview: { width: 55, height: 78, borderRadius: 5, backgroundColor: '#E8D8C1' },
  coverActions: { flex: 1, paddingLeft: 13, gap: 7 },
  coverChoice: { color: '#777B70', fontSize: 11 },
  coverButton: { alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 8, backgroundColor: '#E8EDE4', borderRadius: 9 },
  coverButtonText: { color: '#48654B', fontWeight: '700', fontSize: 11 },
  restoreText: { color: '#777B70', fontSize: 11 },
  saveButton: { height: 50, borderRadius: 13, backgroundColor: '#48654B', alignItems: 'center', justifyContent: 'center', marginTop: 23 },
  disabled: { opacity: 0.65 },
  saveButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
});
