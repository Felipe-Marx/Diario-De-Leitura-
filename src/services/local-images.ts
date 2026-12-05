import { File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getLibraryBackupData, restoreLibraryBackup, updateCustomCover, type LibraryBackupData } from '@/db/books';
import { isBookRating, isDateKey } from '@/db/reading-rules';

type BackupImage = { mimeType: string; base64: string };
type BackupFile = {
  format: 'diario-leitura-backup';
  version: 1;
  exportedAt: string;
  data: LibraryBackupData;
  images: Record<string, BackupImage>;
};

export type ParsedBackup = { backup: BackupFile; bookCount: number; noteCount: number; missingImages: number };
const MAX_BACKUP_BYTES = 50 * 1024 * 1024;
let fileSequence = 0;

export async function saveImagePermanently(sourceUri: string, prefix: string) {
  const extension = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(sourceUri)?.[1] ?? 'jpg';
  const destination = new File(Paths.document, `${prefix}-${Date.now()}-${fileSequence++}.${extension}`);
  try {
    await new File(sourceUri).copy(destination);
  } catch (error) {
    discardNewImage(destination.uri);
    throw error;
  }
  return destination.uri;
}

export async function changeBookCover(database: SQLiteDatabase, bookId: number, uri: string | null) {
  const previousUri = await updateCustomCover(database, bookId, uri);
  const filename = previousUri?.match(/\/(book-cover-\d+-\d+-\d+\.[a-z0-9]+|restored-image-\d+-\d+\.[a-z0-9]+)$/i)?.[1];
  if (!previousUri?.startsWith('file://') || !filename) return;

  try {
    if (new File(Paths.document, filename).uri === previousUri) discardNewImage(previousUri);
  } catch {
    // The database update already succeeded. Leave the old file if cleanup is unavailable.
  }
}

// Use only for newly created files or app files confirmed to have no references.
export function discardNewImage(uri: string | null) {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Preserve the original failure when cleanup is unavailable.
  }
}

function imageMimeType(uri: string) {
  const extension = uri.split('.').pop()?.split(/[?#]/)[0]?.toLowerCase();
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  if (extension === 'gif') return 'image/gif';
  return 'image/jpeg';
}

function imageExtension(mimeType: string) {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/gif') return 'gif';
  return 'jpg';
}

export async function createBackupFile(database: SQLiteDatabase) {
  const data = await getLibraryBackupData(database);
  const imageUris = getLocalImageUris(data);
  const images: Record<string, BackupImage> = {};
  const unavailable = new Set<string>();

  for (const uri of imageUris) {
    try {
      const image = new File(uri);
      if (!image.exists) unavailable.add(uri);
      else images[uri] = { mimeType: imageMimeType(uri), base64: await image.base64() };
    } catch {
      unavailable.add(uri);
    }
  }

  const backup: BackupFile = {
    format: 'diario-leitura-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      ...data,
      profile: { ...data.profile, avatar_uri: withoutUnavailableImage(data.profile.avatar_uri, unavailable) },
      books: data.books.map((book) => ({ ...book, custom_cover_uri: withoutUnavailableImage(book.custom_cover_uri, unavailable) })),
      shelves: data.shelves.map((shelf) => ({ ...shelf, icon_uri: withoutUnavailableImage(shelf.icon_uri, unavailable) })),
    },
    images,
  };
  const content = JSON.stringify(backup);
  if (new TextEncoder().encode(content).byteLength > MAX_BACKUP_BYTES) {
    throw new Error('O backup ultrapassa 50 MB. Reduza o tamanho ou a quantidade de imagens salvas e tente novamente.');
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = new File(Paths.cache, `diario-leitura-${stamp}.json`);
  file.create({ overwrite: true });
  file.write(content, { encoding: 'utf8' });
  return { uri: file.uri, missingImages: unavailable.size };
}

function getLocalImageUris(data: LibraryBackupData) {
  return new Set([data.profile.avatar_uri, ...data.books.map((book) => book.custom_cover_uri), ...data.shelves.map((shelf) => shelf.icon_uri)]
    .filter((uri): uri is string => typeof uri === 'string' && uri.startsWith('file://')));
}

function withoutUnavailableImage(uri: string | null, unavailable: Set<string>) {
  return uri && unavailable.has(uri) ? null : uri;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOptionalText(value: unknown) {
  return value == null || typeof value === 'string';
}

function isInteger(value: unknown, min = 1): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}/.test(value) && Number.isFinite(Date.parse(value.replace(' ', 'T')));
}

function validateBackup(value: unknown): BackupFile {
  if (!isRecord(value) || value.format !== 'diario-leitura-backup' || value.version !== 1 || !isRecord(value.data)) {
    throw new Error('Este arquivo não é um backup compatível do Diário de Leitura.');
  }
  const { profile, books, notes } = value.data;
  const readingActivity = value.data.readingActivity ?? [];
  const shelves = value.data.shelves ?? [];
  const shelfBooks = value.data.shelfBooks ?? [];
  if (!isRecord(profile) || !Array.isArray(books) || !Array.isArray(notes)
    || !Array.isArray(readingActivity) || !Array.isArray(shelves) || !Array.isArray(shelfBooks) || !isRecord(value.images)) {
    throw new Error('O arquivo de backup está incompleto ou inválido.');
  }
  if (typeof profile.display_name !== 'string' || typeof profile.theme_key !== 'string'
    || !isOptionalText(profile.avatar_uri)
    || (profile.annual_goal != null && !isInteger(profile.annual_goal, 0))
    || (profile.reader_term != null && !['masculine', 'feminine', 'neutral'].includes(profile.reader_term as string))) {
    throw new Error('Os dados do perfil neste backup são inválidos.');
  }

  const ids = new Set<number>();
  for (const book of books) {
    if (!isRecord(book) || !isInteger(book.id) || ids.has(book.id)
      || typeof book.title !== 'string' || typeof book.author !== 'string'
      || !isInteger(book.total_pages) || !isInteger(book.current_page, 0) || book.current_page > book.total_pages
      || (book.rating != null && !isBookRating(book.rating))
      || (book.format !== undefined && book.format !== null && book.format !== 'fisico' && book.format !== 'kindle')
      || !['quero_ler', 'lendo', 'concluido'].includes(book.status as string)
      || !['google_volume_id', 'google_info_link', 'google_cover_uri', 'custom_cover_uri'].every((field) => isOptionalText(book[field]))
      || (book.started_at != null && !isDateKey(book.started_at))
      || (book.completed_at != null && !isDateKey(book.completed_at))
      || !isTimestamp(book.created_at)) {
      throw new Error('Há dados de livro inválidos neste backup.');
    }
    ids.add(book.id);
  }
  const noteIds = new Set<number>();
  for (const note of notes) {
    if (!isRecord(note) || !isInteger(note.id) || noteIds.has(note.id) || !isInteger(note.book_id)
      || !ids.has(note.book_id) || typeof note.text !== 'string' || !isTimestamp(note.created_at)
      || (note.page_number != null && !isInteger(note.page_number))
      || (note.updated_at != null && !isTimestamp(note.updated_at))) {
      throw new Error('Há anotações inválidas ou sem livro correspondente neste backup.');
    }
    noteIds.add(note.id);
  }
  const activityKeys = new Set<string>();
  for (const activity of readingActivity) {
    if (!isRecord(activity) || !isInteger(activity.book_id)
      || !ids.has(activity.book_id) || !isDateKey(activity.reading_date)
      || !isInteger(activity.pages_read) || activityKeys.has(`${activity.book_id}:${activity.reading_date}`)) {
      throw new Error('Há registros de leitura diária inválidos ou repetidos neste backup.');
    }
    activityKeys.add(`${activity.book_id}:${activity.reading_date}`);
  }
  const shelfIds = new Set<number>();
  for (const shelf of shelves) {
    if (!isRecord(shelf) || !isInteger(shelf.id) || shelfIds.has(shelf.id)
      || typeof shelf.name !== 'string' || typeof shelf.color !== 'string' || typeof shelf.icon !== 'string'
      || (shelf.icon_uri !== undefined && shelf.icon_uri !== null && typeof shelf.icon_uri !== 'string')
      || !isInteger(shelf.sort_order, 0) || !isTimestamp(shelf.created_at)) {
      throw new Error('Há dados de estante inválidos neste backup.');
    }
    shelfIds.add(shelf.id);
  }
  const shelfBookKeys = new Set<string>();
  for (const shelfBook of shelfBooks) {
    if (!isRecord(shelfBook) || !isInteger(shelfBook.shelf_id) || !shelfIds.has(shelfBook.shelf_id)
      || !isInteger(shelfBook.book_id) || !ids.has(shelfBook.book_id)
      || !isInteger(shelfBook.sort_order, 0) || shelfBookKeys.has(`${shelfBook.shelf_id}:${shelfBook.book_id}`)) {
      throw new Error('Há livros vinculados a estantes inválidas neste backup.');
    }
    shelfBookKeys.add(`${shelfBook.shelf_id}:${shelfBook.book_id}`);
  }
  for (const image of Object.values(value.images)) {
    if (!isRecord(image) || typeof image.mimeType !== 'string' || typeof image.base64 !== 'string'
      || image.base64.length === 0 || image.base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64)) {
      throw new Error('Há uma imagem inválida neste backup.');
    }
  }
  return {
    ...value,
    data: {
      ...value.data,
      profile: { ...profile, avatar_uri: profile.avatar_uri ?? null, annual_goal: Math.max(1, typeof profile.annual_goal === 'number' ? profile.annual_goal : 12), reader_term: profile.reader_term ?? 'neutral' },
      books: books.map((book) => ({
        ...book, rating: book.rating ?? null, format: book.format ?? null,
        google_volume_id: book.google_volume_id ?? null, google_info_link: book.google_info_link ?? null,
        google_cover_uri: book.google_cover_uri ?? null, custom_cover_uri: book.custom_cover_uri ?? null,
        started_at: book.started_at ?? null, completed_at: book.completed_at ?? null,
      })),
      notes: notes.map((note) => ({ ...note, page_number: note.page_number ?? null, updated_at: note.updated_at ?? null })),
      readingActivity,
      shelves: shelves.map((shelf) => ({ ...shelf, icon_uri: shelf.icon_uri ?? null })),
      shelfBooks,
    },
  } as unknown as BackupFile;
}

export async function readBackupFile(uri: string): Promise<ParsedBackup> {
  const file = new File(uri);
  if (!file.exists) throw new Error('Não foi possível abrir o arquivo selecionado.');
  if (file.size !== null && file.size > MAX_BACKUP_BYTES) throw new Error('O arquivo de backup ultrapassa o limite de 50 MB.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text()) as unknown;
  } catch {
    throw new Error('O arquivo não contém um JSON de backup válido.');
  }
  const backup = validateBackup(parsed);
  const missingImages = [...getLocalImageUris(backup.data)].filter((uri) => !Object.prototype.hasOwnProperty.call(backup.images, uri)).length;
  return { backup, bookCount: backup.data.books.length, noteCount: backup.data.notes.length, missingImages };
}

export async function restoreBackupFile(database: SQLiteDatabase, backup: BackupFile) {
  const restoredUris = new Map<string, string>();
  try {
    for (const oldUri of getLocalImageUris(backup.data)) {
      if (!Object.prototype.hasOwnProperty.call(backup.images, oldUri)) continue;
      const imageData = backup.images[oldUri];
      const file = new File(Paths.document, `restored-image-${Date.now()}-${fileSequence++}.${imageExtension(imageData.mimeType)}`);
      file.create();
      restoredUris.set(oldUri, file.uri);
      file.write(imageData.base64, { encoding: 'base64' });
    }
    const remapImage = (uri: string | null) => {
      if (!uri?.startsWith('file://')) return uri;
      return restoredUris.get(uri) ?? null;
    };
    const data: LibraryBackupData = {
      profile: { ...backup.data.profile, avatar_uri: remapImage(backup.data.profile.avatar_uri) },
      books: backup.data.books.map((book) => ({ ...book, custom_cover_uri: remapImage(book.custom_cover_uri) })),
      notes: backup.data.notes,
      readingActivity: backup.data.readingActivity,
      shelves: backup.data.shelves.map((shelf) => ({ ...shelf, icon_uri: remapImage(shelf.icon_uri) })),
      shelfBooks: backup.data.shelfBooks,
    };
    await restoreLibraryBackup(database, data);
  } catch (error) {
    for (const uri of restoredUris.values()) discardNewImage(uri);
    throw error;
  }
}
