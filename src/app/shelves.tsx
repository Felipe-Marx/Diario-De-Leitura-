import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import * as ImagePicker from 'expo-image-picker';

import { deleteReadingShelf, getBooks, getBooksInShelf, getReadingShelves, saveReadingShelf, type Book, type ReadingShelf, type ReadingShelfCard } from '@/db/books';
import { getReaderTheme } from '@/constants/reader-themes';
import { useDraftExit } from '@/components/draft-exit';
import { ReadingIcon, isReadingIconName, readingIconOptions } from '@/components/reading-icon';
import { LibraryMenu } from '@/components/library-menu';
import { ThemeSceneHeader } from '@/components/theme-scene-header';
import { useReaderProfile } from '@/providers/reader-profile';
import { discardNewImage, saveImagePermanently } from '@/services/local-images';

const colors = ['#48654B', '#B66B5E', '#6D78A8', '#C08B3E', '#8B668E', '#4C8790', '#5D6670'];
const shelfIconLabels = new Map(readingIconOptions.map(({ name, label }) => [name, label]));
const defaultShelfIcon = 'book-open-text';
const legacyShelfIcons = new Map([
  ['✦', 'sparkle'], ['♡', 'heart'], ['☾', 'moon-stars'], ['❀', 'flower-lotus'],
  ['▤', 'book-open-text'], ['★', 'star'], ['◷', 'clock'],
]);

function resolveShelfIcon(glyph: string) {
  return legacyShelfIcons.get(glyph) ?? glyph;
}

function ShelfGlyph({ glyph, color, size }: { glyph: string; color: string; size: number }) {
  const name = resolveShelfIcon(glyph);
  if (isReadingIconName(name)) return <ReadingIcon name={name} color={color} size={size} />;
  return (
    <Text aria-hidden={true} allowFontScaling={false} style={[styles.legacyGlyph, { color, fontSize: size * 0.8 }]}>{glyph}</Text>
  );
}

function ShelfCard({ shelf, theme, onPress }: { shelf: ReadingShelfCard; theme: ReturnType<typeof getReaderTheme>; onPress: () => void }) {
  const total = `${shelf.bookCount} ${shelf.bookCount === 1 ? 'livro' : 'livros'}`;
  const summary = shelf.readingCount > 0 ? `${total} · ${shelf.readingCount} em leitura` : total;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir estante ${shelf.name}, ${summary}`}
      onPress={onPress}
      style={({ pressed }) => [styles.shelfCard, { backgroundColor: theme.paper, borderColor: theme.line, borderLeftColor: shelf.color, borderRadius: theme.cardRadius }, pressed && styles.iconPressed]}
    >
      <View style={styles.shelfCardHeader}>
        <View style={[styles.shelfIcon, { backgroundColor: `${shelf.color}20` }]}>
          {shelf.icon_uri ? <Image source={{ uri: shelf.icon_uri }} style={styles.shelfIconImage} contentFit="cover" cachePolicy="disk" /> : <ShelfGlyph glyph={shelf.icon} color={shelf.color} size={36} />}
        </View>
        <View style={styles.bookLabel}>
          <Text style={[styles.shelfName, { color: theme.ink, fontFamily: theme.headingFont }]}>{shelf.name}</Text>
          <Text style={[styles.shelfSummary, { backgroundColor: theme.soft, color: theme.muted }]}>
            {summary}
          </Text>
        </View>
        <Text aria-hidden={true} style={[styles.chevron, { color: shelf.color }]}>›</Text>
      </View>
      {shelf.previewBooks.length > 0 ? (
        <View style={[styles.shelfPreviewRow, { borderColor: theme.line, backgroundColor: theme.background }]}>
          {shelf.previewBooks.map((book) => (
            <View key={book.id} style={[styles.shelfPreviewCover, { backgroundColor: theme.soft }]}>
              {book.coverUri ? (
                <Image source={{ uri: book.coverUri }} style={styles.shelfIconImage} contentFit="cover" cachePolicy="disk" accessibilityLabel={`Capa de ${book.title}`} />
              ) : (
                <ReadingIcon name="book-open-text" color={theme.accent} size={21} />
              )}
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

export default function ShelvesScreen() {
  const database = useSQLiteContext();
  const { profile } = useReaderProfile();
  const theme = getReaderTheme(profile?.theme_key ?? 'classic');
  const [shelves, setShelves] = useState<ReadingShelfCard[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [selectedShelf, setSelectedShelf] = useState<ReadingShelf | null>(null);
  const [shelfBooks, setShelfBooks] = useState<Book[]>([]);
  const [mode, setMode] = useState<'list' | 'detail' | 'edit'>('list');
  const [name, setName] = useState('');
  const [color, setColor] = useState(colors[0]);
  const [icon, setIcon] = useState(defaultShelfIcon);
  const [iconUri, setIconUri] = useState<string | null>(null);
  const [selectedBooks, setSelectedBooks] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const selectedId = useRef<number | null>(null);
  const requestId = useRef(0);
  const saveBusy = useRef(false);
  const visibleIcon = resolveShelfIcon(icon);
  const coverLabel = iconUri ? 'Foto personalizada' : shelfIconLabels.get(visibleIcon) ?? 'Símbolo salvo';
  const dirty = mode === 'edit' && (
    name !== (selectedShelf?.name ?? '')
    || color !== (selectedShelf?.color ?? colors[0])
    || icon !== (selectedShelf?.icon ?? defaultShelfIcon)
    || iconUri !== (selectedShelf?.icon_uri ?? null)
    || selectedBooks.length !== shelfBooks.length
    || selectedBooks.some((id, index) => id !== shelfBooks[index]?.id)
  );
  const { requestExit, dialog: draftExitDialog } = useDraftExit({ dirty, busy: saving, discard: cancelEditor, theme });

  const refresh = useCallback(async () => {
    const request = requestId.current;
    const id = selectedId.current;
    try {
      const [nextShelves, nextBooks, members] = await Promise.all([
        getReadingShelves(database), getBooks(database), id === null ? [] : getBooksInShelf(database, id),
      ]);
      if (request !== requestId.current) return;
      setShelves(nextShelves);
      setBooks(nextBooks);
      if (id !== null) {
        setSelectedShelf(nextShelves.find((shelf) => shelf.id === id) ?? null);
        setShelfBooks(members);
        setSelectedBooks(members.map((book) => book.id));
      }
    } catch {
      if (request === requestId.current) Alert.alert('Não foi possível atualizar as estantes', 'Tente novamente.');
    } finally { if (request === requestId.current) setLoading(false); }
  }, [database]);

  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { requestId.current += 1; };
  }, [refresh]));

  async function openShelf(shelf: ReadingShelf) {
    const request = ++requestId.current;
    try {
      const shelfBooksList = await getBooksInShelf(database, shelf.id);
      if (request !== requestId.current) return;
      selectedId.current = shelf.id;
      setSelectedShelf(shelf);
      setName(shelf.name);
      setColor(shelf.color);
      setIcon(shelf.icon);
      setIconUri(shelf.icon_uri);
      setShelfBooks(shelfBooksList);
      setSelectedBooks(shelfBooksList.map((book) => book.id));
      setMode('detail');
    } catch {
      if (request === requestId.current) Alert.alert('Não foi possível abrir a estante', 'Tente novamente.');
    }
  }

  function openCreateEditor() {
    requestId.current += 1;
    selectedId.current = null;
    setSelectedShelf(null);
    setShelfBooks([]);
    setName('');
    setColor(colors[0]);
    setIcon(defaultShelfIcon);
    setIconUri(null);
    setSelectedBooks([]);
    setMode('edit');
  }

  function cancelEditor() {
    if (!selectedShelf) { resetEditor(); return; }
    setName(selectedShelf.name);
    setColor(selectedShelf.color);
    setIcon(selectedShelf.icon);
    setIconUri(selectedShelf.icon_uri);
    setSelectedBooks(shelfBooks.map((book) => book.id));
    setMode('detail');
  }

  async function saveShelf() {
    if (saveBusy.current) return;
    const trimmedName = name.trim();
    if (!trimmedName) { Alert.alert('Dê um nome para a estante', 'Ex.: Fantasia, Favoritos ou Para reler.'); return; }
    saveBusy.current = true;
    setSaving(true);
    let storedIcon: string | null = null;
    let savedId: number | undefined;
    try {
      if (iconUri && iconUri !== selectedShelf?.icon_uri) storedIcon = await saveImagePermanently(iconUri, 'shelf-icon');
      savedId = await saveReadingShelf(database, selectedShelf?.id ?? null, trimmedName, color, icon, storedIcon ?? iconUri, selectedBooks);
      const nextShelves = await getReadingShelves(database);
      const savedShelf = nextShelves.find((shelf) => shelf.id === savedId);
      setShelves(nextShelves);
      resetEditor();
      if (savedShelf) await openShelf(savedShelf);
    } catch (error) {
      if (savedId === undefined) {
        discardNewImage(storedIcon);
        Alert.alert('Não foi possível salvar', error instanceof Error ? error.message : 'Tente novamente.');
      } else {
        resetEditor();
        Alert.alert('Estante salva', 'Não foi possível atualizar a lista. Reabra Estantes para conferir.');
      }
    } finally {
      saveBusy.current = false;
      setSaving(false);
    }
  }

  function confirmDelete(shelf: ReadingShelf) {
    Alert.alert('Excluir estante?', `“${shelf.name}” será removida. Os livros continuarão na biblioteca e nas outras estantes.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: async () => { await deleteReadingShelf(database, shelf.id); if (selectedShelf?.id === shelf.id) resetEditor(); await refresh(); } },
    ]);
  }

  function toggleBook(id: number) {
    setSelectedBooks((current) => current.includes(id) ? current.filter((bookId) => bookId !== id) : [...current, id]);
  }

  function resetEditor() {
    requestId.current += 1;
    selectedId.current = null;
    setSelectedShelf(null);
    setName('');
    setColor(colors[0]);
    setIcon(defaultShelfIcon);
    setIconUri(null);
    setSelectedBooks([]);
    setShelfBooks([]);
    setMode('list');
  }

  async function pickShelfIcon() {
    const request = requestId.current;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        selectionLimit: 1,
      });
      if (result.canceled || !result.assets[0] || request !== requestId.current || saveBusy.current) return;
      setIconUri(result.assets[0].uri);
    } catch {
      Alert.alert('Não foi possível escolher o ícone', 'Tente selecionar outra imagem.');
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]} edges={['top']}>
      {mode === 'list' ? <LibraryMenu section="/shelves" /> : null}
      {draftExitDialog}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {mode !== 'list' ? (
          <View style={styles.top}>
            <Pressable onPress={() => {
              if (mode === 'edit') requestExit(cancelEditor);
              else resetEditor();
            }} accessibilityRole="button"><Text style={[styles.back, { color: theme.accent }]}>‹ Estantes</Text></Pressable>
          </View>
        ) : null}
        <ThemeSceneHeader
          themeKey={profile?.theme_key}
          eyebrow="SUA BIBLIOTECA"
          title={mode === 'edit' ? selectedShelf ? 'Editar estante' : 'Nova estante' : mode === 'detail' ? selectedShelf?.name ?? 'Estante' : 'Estantes'}
          subtitle={mode === 'list' ? 'Suas coleções pessoais, cada uma do seu jeito.' : mode === 'detail' ? `${shelfBooks.length} ${shelfBooks.length === 1 ? 'livro nesta estante' : 'livros nesta estante'}` : 'Escolha o nome, a aparência e os livros desta coleção.'}
          minHeight={150}
          titleNumberOfLines={3}
          style={styles.sceneHeader}
        />

        {mode === 'list' && <>
          <View style={styles.listHeader}><Text style={[styles.sectionTitle, { color: theme.ink }]}>Suas estantes</Text><Pressable accessibilityRole="button" accessibilityLabel="Adicionar estante" onPress={openCreateEditor} style={[styles.newButton, { backgroundColor: theme.accent }]}><Text style={[styles.newButtonText, { color: theme.buttonText }]}>＋ Adicionar</Text></Pressable></View>
          {loading ? <ActivityIndicator color={theme.accent} style={{ marginTop: 18 }} /> : shelves.length === 0 ? <View style={[styles.emptyCard, { backgroundColor: theme.paper, borderColor: theme.line }]}><Text style={[styles.emptyTitle, { color: theme.ink }]}>Nenhuma estante ainda</Text><Text style={[styles.description, { color: theme.muted }]}>Crie sua primeira coleção para organizar os livros por gênero, cor, favoritos ou do jeito que preferir.</Text><Pressable onPress={openCreateEditor} style={[styles.emptyAction, { backgroundColor: theme.accent }]}><Text style={{ color: theme.buttonText, fontWeight: '700', fontSize: 12 }}>＋ Criar estante</Text></Pressable></View> : shelves.map((shelf) => (
            <ShelfCard key={shelf.id} shelf={shelf} theme={theme} onPress={() => void openShelf(shelf)} />
          ))}
        </>}

        {mode === 'detail' && selectedShelf && <>
          <View style={[styles.detailBanner, { backgroundColor: theme.paper, borderColor: theme.line, borderRadius: theme.cardRadius }]}><View style={[styles.detailIconFrame, { backgroundColor: `${selectedShelf.color}20` }]}>{selectedShelf.icon_uri ? <Image source={{ uri: selectedShelf.icon_uri }} style={styles.detailIconImage} contentFit="cover" cachePolicy="disk" /> : <ShelfGlyph glyph={selectedShelf.icon} color={selectedShelf.color} size={42} />}</View><View style={{ flex: 1 }}><Text style={[styles.detailName, { color: theme.ink }]}>{selectedShelf.name}</Text><Text style={[styles.detailCount, { color: theme.muted }]}>{shelfBooks.length} {shelfBooks.length === 1 ? 'livro' : 'livros'}</Text></View><Pressable accessibilityRole="button" onPress={() => setMode('edit')} style={[styles.detailEdit, { backgroundColor: theme.soft }]}><Text style={{ color: theme.accent, fontWeight: '700', fontSize: 11 }}>Editar</Text></Pressable></View>
          {shelfBooks.length === 0 ? <View style={[styles.emptyCard, { backgroundColor: theme.paper, borderColor: theme.line }]}><Text style={[styles.emptyTitle, { color: theme.ink }]}>Esta estante está vazia</Text><Text style={[styles.description, { color: theme.muted }]}>Edite a estante para adicionar livros da sua biblioteca.</Text><Pressable onPress={() => setMode('edit')} style={[styles.emptyAction, { backgroundColor: selectedShelf.color }]}><Text style={styles.saveText}>Adicionar livros</Text></Pressable></View> : shelfBooks.map((book) => <Pressable key={book.id} onPress={() => router.push({ pathname: '/book/[id]', params: { id: String(book.id) } })} style={[styles.bookRow, styles.shelfBookRow, { backgroundColor: theme.paper, borderColor: theme.line, borderRadius: theme.cardRadius }]}>{book.custom_cover_uri || book.google_cover_uri ? <Image source={{ uri: book.custom_cover_uri ?? book.google_cover_uri ?? undefined }} style={styles.detailBookCover} contentFit="cover" /> : <View style={[styles.detailBookCover, styles.coverFallback, { backgroundColor: theme.soft }]}><ReadingIcon name="book-open-text" color={theme.accent} size={20} /></View>}<View style={styles.bookLabel}><Text numberOfLines={1} style={[styles.bookTitle, { color: theme.ink }]}>{book.title}</Text><Text numberOfLines={1} style={[styles.description, { color: theme.muted }]}>{book.author}</Text></View><Text style={[styles.chevron, { color: selectedShelf.color }]}>›</Text></Pressable>)}
        </>}

        {mode === 'edit' && (
          <View style={[styles.editor, { backgroundColor: theme.paper, borderColor: theme.line, borderRadius: theme.cardRadius }]}>
            <Text style={[styles.editorTitle, { color: theme.ink }]}>Aparência da estante</Text>
            <TextInput value={name} onChangeText={setName} placeholder="Nome da estante" placeholderTextColor={theme.muted} maxLength={40} style={[styles.input, { color: theme.ink, backgroundColor: theme.background, borderColor: theme.line }]} />
            <Text style={[styles.label, { color: theme.ink }]}>Capa da estante</Text>
            <View style={[styles.iconEditorRow, { backgroundColor: theme.background, borderColor: theme.line }]}>
              <View accessibilityRole="image" accessibilityLabel={`Prévia da capa: ${coverLabel}`} style={[styles.iconEditorPreview, { backgroundColor: `${color}24`, borderColor: `${color}45` }]}>
                {iconUri ? <Image source={{ uri: iconUri }} style={styles.iconEditorImage} contentFit="cover" cachePolicy="disk" /> : <ShelfGlyph glyph={icon} color={color} size={46} />}
              </View>
              <View style={styles.iconEditorActions}>
                <Text style={[styles.iconPreviewLabel, { color: theme.ink }]}>{coverLabel}</Text>
                <Pressable accessibilityRole="button" onPress={() => void pickShelfIcon()} style={[styles.pickIconButton, { backgroundColor: theme.paper, borderColor: theme.line }]}><Text style={[styles.pickIconText, { color: theme.accent }]}>{iconUri ? 'Trocar imagem' : 'Usar uma foto'}</Text></Pressable>
                {iconUri && <Pressable accessibilityRole="button" onPress={() => setIconUri(null)} hitSlop={8}><Text style={[styles.removeIconText, { color: theme.muted }]}>Remover imagem</Text></Pressable>}
              </View>
            </View>
            <Text style={[styles.label, { color: theme.ink }]}>Ícones</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Ícones da estante" style={styles.iconGrid}>
              {readingIconOptions.map(({ name: key, label }) => {
                const selected = !iconUri && visibleIcon === key;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="radio"
                    accessibilityLabel={`Ícone ${label}`}
                    aria-checked={selected}
                    onPress={() => { setIcon(key); setIconUri(null); }}
                    style={({ pressed }) => [styles.iconOption, { borderColor: selected ? color : theme.line, backgroundColor: selected ? `${color}18` : theme.background }, pressed && styles.iconPressed]}
                  >
                    <ShelfGlyph glyph={key} color={selected ? color : theme.accent} size={26} />
                    <Text style={[styles.iconLabel, { color: selected ? theme.ink : theme.muted }]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.label, { color: theme.muted }]}>Cor</Text>
            <View style={styles.options}>{colors.map((option) => <Pressable key={option} accessibilityRole="button" accessibilityLabel={`Cor ${option}`} onPress={() => setColor(option)} style={[styles.colorOption, { backgroundColor: option, borderColor: color === option ? theme.ink : theme.paper }]} />)}</View>
            <Text style={[styles.label, { color: theme.muted }]}>Livros nesta estante</Text>
            {loading ? <ActivityIndicator color={theme.accent} /> : books.length === 0 ? <Text style={[styles.description, { color: theme.muted }]}>Adicione livros à biblioteca antes de organizá-los.</Text> : books.map((book) => {
              const checked = selectedBooks.includes(book.id);
              return <Pressable key={book.id} accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => toggleBook(book.id)} style={[styles.bookRow, { borderBottomColor: theme.line }]}>
                {book.custom_cover_uri || book.google_cover_uri ? <Image source={{ uri: book.custom_cover_uri ?? book.google_cover_uri ?? undefined }} style={styles.bookCover} contentFit="cover" /> : <View style={[styles.bookCover, styles.coverFallback, { backgroundColor: theme.soft }]}><ReadingIcon name="book-open-text" color={theme.accent} size={20} /></View>}
                <View style={styles.bookLabel}><Text numberOfLines={1} style={[styles.bookTitle, { color: theme.ink }]}>{book.title}</Text><Text numberOfLines={1} style={[styles.description, { color: theme.muted }]}>{book.author}</Text></View>
                <View style={[styles.checkbox, { borderColor: checked ? color : theme.line, backgroundColor: checked ? color : 'transparent' }]}>{checked && <Text style={styles.check}>✓</Text>}</View>
              </Pressable>;
            })}
            <View style={styles.actions}>
              {selectedShelf && <Pressable onPress={() => confirmDelete(selectedShelf)} style={styles.deleteButton}><Text style={{ color: '#A84F48', fontWeight: '700' }}>Excluir</Text></Pressable>}
              <Pressable onPress={() => requestExit(cancelEditor)} style={styles.cancelButton}><Text style={{ color: theme.muted }}>Cancelar</Text></Pressable>
              <Pressable disabled={saving} onPress={() => void saveShelf()} style={[styles.saveButton, { backgroundColor: color }]}><Text style={styles.saveText}>{saving ? 'Salvando…' : selectedShelf ? 'Salvar alterações' : 'Criar estante'}</Text></Pressable>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 }, content: { paddingHorizontal: 22, paddingBottom: 35 }, top: { paddingTop: 12 }, back: { fontSize: 13, fontWeight: '700', marginBottom: 14 },
  sceneHeader: { marginBottom: 20 }, description: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  editor: { borderWidth: 1, padding: 15, marginBottom: 25 }, editorTitle: { fontSize: 15, fontWeight: '700', marginBottom: 10 }, input: { height: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 13 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 7 }, options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, colorOption: { width: 28, height: 28, borderRadius: 14, borderWidth: 2 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  iconOption: { flexBasis: '22%', flexGrow: 1, minHeight: 59, paddingVertical: 5, paddingHorizontal: 2, gap: 3, borderRadius: 9, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  iconPressed: { opacity: 0.72 },
  iconLabel: { fontSize: 10, lineHeight: 14, fontWeight: '600', textAlign: 'center' },
  bookRow: { minHeight: 60, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }, bookCover: { width: 32, height: 44, borderRadius: 4 }, coverFallback: { alignItems: 'center', justifyContent: 'center' }, bookLabel: { flex: 1 }, bookTitle: { fontSize: 12, fontWeight: '600' }, checkbox: { width: 22, height: 22, borderWidth: 1.5, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }, check: { color: 'white', fontSize: 13, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12, marginTop: 16 }, deleteButton: { marginRight: 'auto', paddingVertical: 10 }, cancelButton: { paddingVertical: 10 }, saveButton: { minHeight: 40, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, saveText: { color: 'white', fontSize: 12, fontWeight: '700' },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, sectionTitle: { fontSize: 19, fontWeight: '700' }, newButton: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 9 }, newButtonText: { fontSize: 12, fontWeight: '700' },
  shelfCard: { minHeight: 73, borderWidth: 1, borderLeftWidth: 4, padding: 12, marginBottom: 9, gap: 9 },
  shelfCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  shelfIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  shelfIconImage: { width: '100%', height: '100%' }, shelfName: { fontSize: 16, lineHeight: 20 },
  shelfSummary: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    fontSize: 11,
    lineHeight: 16,
  },
  shelfPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, borderWidth: 1, padding: 7 },
  shelfPreviewCover: { width: 39, height: 54, borderRadius: 4, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  chevron: { fontSize: 25, paddingHorizontal: 4 },
  emptyCard: { borderWidth: 1, borderRadius: 14, padding: 17, marginTop: 5 }, emptyTitle: { fontSize: 14, fontWeight: '700' }, emptyAction: { minHeight: 40, paddingHorizontal: 13, borderRadius: 9, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  legacyGlyph: { includeFontPadding: false, textAlign: 'center' },
  iconEditorRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 9, borderWidth: 1, borderRadius: 12 },
  iconEditorPreview: { width: 69, height: 69, borderRadius: 13, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  iconEditorImage: { width: '100%', height: '100%' }, iconEditorActions: { flex: 1, alignItems: 'flex-start', gap: 4 },
  iconPreviewLabel: { fontSize: 13, fontWeight: '700' },
  pickIconButton: { minHeight: 40, paddingHorizontal: 10, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, pickIconText: { fontSize: 12, fontWeight: '700' }, removeIconText: { fontSize: 11, fontWeight: '600' },
  detailBanner: { minHeight: 86, borderWidth: 1, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 }, detailIconFrame: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, detailIconImage: { width: '100%', height: '100%' }, detailName: { fontSize: 16, fontWeight: '700' }, detailCount: { fontSize: 12, marginTop: 4 }, detailEdit: { minHeight: 36, paddingHorizontal: 14, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  shelfBookRow: { paddingHorizontal: 11, marginBottom: 9, borderWidth: 1, borderBottomWidth: 1 }, detailBookCover: { width: 48, height: 66, borderRadius: 5 },
});
