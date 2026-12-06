export function isBookRating(value: unknown): value is number {
  return typeof value === 'number' && value >= 0.5 && value <= 5 && Number.isInteger(value * 2);
}

export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateReadingDates(start: string | null, finish: string | null, today = localDateKey()) {
  if ([start, finish].some((date) => date !== null && (!isDateKey(date) || date > today))) {
    throw new Error('Use datas válidas e que não estejam no futuro.');
  }
  if (start && finish && finish < start) throw new Error('A conclusão não pode ser anterior ao início da leitura.');
}

export function parsePageCount(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const pages = Number(value);
  return Number.isSafeInteger(pages) ? pages : null;
}

type LibraryDates = { started_at: string | null; completed_at: string | null; created_at: string };

export function libraryYear(book: LibraryDates) {
  const date = book.completed_at ?? book.started_at;
  if (date) return Number(date.slice(0, 4));
  const timestamp = book.created_at.replace(' ', 'T');
  const local = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp) ? timestamp : `${timestamp}Z`);
  return Number.isFinite(local.getTime()) ? local.getFullYear() : Number(book.created_at.slice(0, 4));
}

export function matchesLibraryYear(book: LibraryDates, year: number | null) {
  return year === null || libraryYear(book) === year;
}
