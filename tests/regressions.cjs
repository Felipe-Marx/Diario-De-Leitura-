const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript');

const root = path.join(__dirname, '../src');
const files = new Map();
class File {
  constructor(...segments) { this.uri = segments.join('/'); }
  get exists() { return files.has(this.uri); }
  get size() { return Buffer.byteLength(files.get(this.uri) ?? ''); }
  async text() { return files.get(this.uri); }
  async base64() { return files.get(this.uri); }
  copy(destination) { files.set(destination.uri, files.get(this.uri)); }
  create() { files.set(this.uri, ''); }
  write(value) { files.set(this.uri, value); }
  delete() { files.delete(this.uri); }
}

const modules = new Map();
function compile(source, name) {
  const result = ts.transpileModule(source, {
    fileName: name,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  assert.deepEqual(result.diagnostics, [], name);
  return result.outputText;
}

function load(name) {
  const filename = path.join(root, name);
  if (modules.has(filename)) return modules.get(filename).exports;
  const mod = { exports: {} };
  modules.set(filename, mod);
  function resolve(id) {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === 'expo-file-system') return { File, Paths: { document: 'file://documents', cache: 'file://cache' } };
    if (id.startsWith('@/')) return load(id.slice(2) + '.ts');
    if (id.startsWith('.')) return load(path.relative(root, path.resolve(path.dirname(filename), id + '.ts')));
    throw new Error('Dependência inesperada: ' + id);
  }
  new Function('exports', 'require', compile(fs.readFileSync(filename, 'utf8'), filename))(mod.exports, resolve);
  return mod.exports;
}
const books = load('db/books.ts');
const rules = load('db/reading-rules.ts');
const backup = load('services/local-images.ts');

function database(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  const db = {
    execAsync: async (sql) => sqlite.exec(sql),
    runAsync: async (sql, ...args) => {
      const result = sqlite.prepare(sql).run(...args);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowid };
    },
    getFirstAsync: async (sql, ...args) => sqlite.prepare(sql).get(...args) ?? null,
    getAllAsync: async (sql, ...args) => sqlite.prepare(sql).all(...args),
    withTransactionAsync: async (task) => {
      sqlite.exec('BEGIN');
      try { await task(); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  db.withExclusiveTransactionAsync = (task) => db.withTransactionAsync(() => task(db));
  return db;
}

const base = { title: 'Livro de teste', author: 'Pessoa fictícia', total_pages: 100 };
async function setup(t) {
  const db = database(t);
  await books.initializeDatabase(db);
  return db;
}
const getBook = async (db) => (await books.getBooks(db))[0];

test('apaga a cópia antiga ao trocar ou remover uma capa personalizada', async (t) => {
  const db = await setup(t);
  const first = 'file://documents/book-cover-1-100-0.jpg';
  const second = 'file://documents/book-cover-1-101-1.png';
  const googleCover = 'https://example.com/capa.jpg';
  files.set(first, 'capa anterior');
  files.set(second, 'capa nova');
  await books.createBook(db, { ...base, custom_cover_uri: first, google_cover_uri: googleCover });

  await backup.changeBookCover(db, 1, second);
  assert.equal((await getBook(db)).custom_cover_uri, second);
  assert.equal(files.has(first), false);
  assert.equal(files.has(second), true);

  await backup.changeBookCover(db, 1, null);
  const book = await getBook(db);
  assert.equal(book.custom_cover_uri, null);
  assert.equal(book.google_cover_uri, googleCover);
  assert.equal(files.has(second), false);
});

test('preserva capas compartilhadas, arquivos externos e capas de alterações que falharam', async (t) => {
  const db = await setup(t);
  const shared = 'file://documents/restored-image-200-0.jpg';
  const external = 'file://cache/book-cover-2-201-0.jpg';
  files.set(shared, 'imagem compartilhada');
  files.set(external, 'arquivo fora da pasta do app');
  await books.createBook(db, { ...base, custom_cover_uri: shared });
  await books.createBook(db, { ...base, custom_cover_uri: external });
  const shelfId = await books.saveReadingShelf(db, null, 'Estante fictícia', '#48654B', '★', shared, []);

  await db.execAsync(`CREATE TRIGGER reject_cover BEFORE UPDATE OF custom_cover_uri ON books
    BEGIN SELECT RAISE(ABORT, 'falha de teste'); END`);
  await assert.rejects(backup.changeBookCover(db, 1, null), /falha de teste/);
  assert.equal(files.has(shared), true);
  assert.equal((await books.getBooks(db)).find((book) => book.id === 1).custom_cover_uri, shared);

  await db.execAsync('DROP TRIGGER reject_cover');
  await backup.changeBookCover(db, 1, null);
  await backup.changeBookCover(db, 2, null);
  assert.equal(files.has(shared), true);
  assert.equal(files.has(external), true);
  assert.equal((await books.getLibraryBackupData(db)).shelves.find((shelf) => shelf.id === shelfId).icon_uri, shared);
});

test('transpila todos os módulos TS e TSX do aplicativo', () => {
  for (const file of fs.readdirSync(root, { recursive: true }).filter((name) => /\.tsx?$/.test(name))) {
    compile(fs.readFileSync(path.join(root, file), 'utf8'), file);
  }
});

test('restaura backup v1 com 0,5, 3,5, 4,5, 5 e avaliação ausente', async (t) => {
  const origin = await setup(t);
  const destination = await setup(t);
  for (const rating of [0.5, 3.5, 4.5, 5, null]) await books.createBook(origin, { ...base, rating });
  await books.createReadingNote(origin, 1, 'Anotação', 1);
  const shelf = await books.saveReadingShelf(origin, null, 'Teste', '#48654B', '★', null, [1, 2]);
  const exported = await backup.createBackupFile(origin);
  const json = JSON.parse(files.get(exported.uri));
  delete json.data.books[4].rating;
  delete json.data.notes[0].updated_at;
  files.set('legacy.json', JSON.stringify(json));
  const parsed = await backup.readBackupFile('legacy.json');
  await backup.restoreBackupFile(destination, parsed.backup);
  assert.deepEqual((await books.getLibraryBackupData(destination)).books.map((book) => book.rating), [0.5, 3.5, 4.5, 5, null]);
  assert.equal((await books.getReadingNotes(destination, 1)).length, 1);
  assert.equal((await books.getBooksInShelf(destination, shelf)).length, 2);
  json.data.books[0].rating = 4.25;
  files.set('invalid-rating.json', JSON.stringify(json));
  await assert.rejects(backup.readBackupFile('invalid-rating.json'), /dados de livro/i);
});

test('foto ausente não impede exportação e é informada na prévia legada', async (t) => {
  const db = await setup(t);
  await books.createBook(db, base);
  await books.saveReaderProfile(db, { ...(await books.getReaderProfile(db)), avatar_uri: 'file://missing.jpg' });
  const result = await backup.createBackupFile(db);
  assert.equal(result.missingImages, 1);
  const json = JSON.parse(files.get(result.uri));
  assert.equal(json.data.books.length, 1);
  assert.equal(json.data.profile.avatar_uri, null);
  assert.equal((await books.getReaderProfile(db)).avatar_uri, 'file://missing.jpg');
  json.data.profile.avatar_uri = 'file://missing.jpg';
  files.set('missing-photo.json', JSON.stringify(json));
  assert.equal((await backup.readBackupFile('missing-photo.json')).missingImages, 1);
  json.data.profile.avatar_uri = 123;
  files.set('invalid-photo.json', JSON.stringify(json));
  await assert.rejects(backup.readBackupFile('invalid-photo.json'), /dados do perfil/i);
});

test('falha na restauração preserva o banco anterior e descarta fotos recém-criadas', async (t) => {
  const db = await setup(t);
  await books.createBook(db, base);
  files.set('file://avatar.jpg', 'AA==');
  await books.saveReaderProfile(db, { ...(await books.getReaderProfile(db)), avatar_uri: 'file://avatar.jpg' });
  const exported = await backup.createBackupFile(db);
  const parsed = await backup.readBackupFile(exported.uri);
  await db.execAsync("CREATE TRIGGER abort_book_restore BEFORE INSERT ON books BEGIN SELECT RAISE(ABORT, 'Falha de teste'); END");
  const existing = [...files.keys()].filter((name) => name.startsWith('file://documents'));
  await assert.rejects(backup.restoreBackupFile(db, parsed.backup), /Falha de teste/);
  assert.equal((await getBook(db)).title, base.title);
  assert.deepEqual([...files.keys()].filter((name) => name.startsWith('file://documents')), existing);
});

test('dois avanços concorrentes registram duas páginas, sem divergência', async (t) => {
  const db = await setup(t);
  await books.createBook(db, base);
  await Promise.all([books.advancePage(db, 1), books.advancePage(db, 1)]);
  assert.equal((await getBook(db)).current_page, 2);
  assert.equal((await books.getLibraryBackupData(db)).readingActivity[0].pages_read, 2);
});

test('corrigir a página de 30 para 20 e voltar a 30 não soma 40', async (t) => {
  const db = await setup(t);
  await books.createBook(db, base);
  const original = await getBook(db);
  for (const current_page of [30, 20, 30]) await books.updateBookDetails(db, { ...original, current_page });
  assert.equal((await getBook(db)).current_page, 30);
  assert.equal((await books.getLibraryBackupData(db)).readingActivity[0].pages_read, 30);
});

test('mantém a conclusão da última página e rejeita datas futuras ou invertidas', async (t) => {
  const db = await setup(t);
  await books.createBook(db, { ...base, total_pages: 1 });
  await books.advancePage(db, 1);
  const book = await getBook(db);
  await books.updateBookDetails(db, { ...book, completed_at: null });
  assert.equal((await getBook(db)).completed_at, book.completed_at);
  assert.equal(await books.getCompletedBookCountByYear(db, new Date().getFullYear()), 1);
  await assert.rejects(books.createBook(db, { ...base, started_at: '9999-01-01' }), /futuro/);
  await assert.rejects(books.updateBookDetails(db, { ...book, started_at: '2001-02-01', completed_at: '2001-01-01' }), /anterior/);
});

test('leitura concluída no passado sem data de início não ganha início de hoje', async (t) => {
  const db = await setup(t);
  await books.createBook(db, base);
  await books.updateBookDetails(db, { ...(await getBook(db)), completed_at: '2000-01-01', current_page: 1 });
  const book = await getBook(db);
  assert.equal(book.started_at, null);
  assert.equal(book.completed_at, '2000-01-01');
  assert.equal(book.current_page, book.total_pages);
  assert.equal((await books.getLibraryBackupData(db)).readingActivity.length, 0);
});

test('falha ao gravar os vínculos desfaz criação e edição da estante', async (t) => {
  const db = await setup(t);
  await books.createBook(db, base);
  const save = (id, name, ids) => books.saveReadingShelf(db, id, name, '#48654B', '★', null, ids);
  await assert.rejects(save(null, 'Nova', [999]), /não existe/);
  assert.equal((await books.getReadingShelves(db)).length, 0);
  const id = await save(null, 'Original', [1]);
  await assert.rejects(save(id, 'Texto novo', [999]), /não existe/);
  assert.equal((await books.getReadingShelves(db))[0].name, 'Original');
  assert.equal((await books.getBooksInShelf(db, id))[0].id, 1);
});

test('migra perfil legado e não sobrescreve o nome Leitora', async (t) => {
  const db = database(t);
  await db.execAsync("CREATE TABLE reader_profile(id INTEGER PRIMARY KEY, display_name TEXT, avatar_uri TEXT, theme_key TEXT); INSERT INTO reader_profile VALUES(1,'Leitora',NULL,'classic')");
  await books.initializeDatabase(db);
  await books.initializeDatabase(db);
  const profile = await books.getReaderProfile(db);
  assert.equal(profile.display_name, 'Leitora');
  assert.equal(profile.annual_goal, 12);
  assert.equal(profile.reader_term, 'neutral');
});

test('cadastros sem datas aparecem no ano de cadastro e números ambíguos são rejeitados', () => {
  assert.equal(rules.matchesLibraryYear({ started_at: null, completed_at: null, created_at: '2026-02-02 12:00:00' }, 2026), true);
  assert.equal(rules.parsePageCount('12.5'), null);
  assert.equal(rules.parsePageCount('12abc'), null);
  assert.equal(rules.parsePageCount('12'), 12);
});

function screenHandler(file, start, end, name, context) {
  const fileSource = fs.readFileSync(path.join(root, file), 'utf8');
  const first = fileSource.indexOf(start);
  const last = fileSource.indexOf(end, first + start.length);
  assert.ok(first >= 0 && last > first, 'Não encontrei o trecho de ' + name);
  return new Function(...Object.keys(context), compile(fileSource.slice(first, last) + '\nreturn ' + name + ';', 'handler.ts'))(...Object.values(context));
}

test('resposta atrasada da estante A não substitui os livros exibidos na estante B', async () => {
  const resolve = new Map();
  const result = {};
  const context = {
    requestId: { current: 0 }, selectedId: { current: null }, database: {},
    getBooksInShelf: (_, id) => new Promise((done) => resolve.set(id, done)),
    Alert: { alert: assert.fail },
  };
  for (const key of ['SelectedShelf', 'Name', 'Color', 'Icon', 'IconUri', 'ShelfBooks', 'SelectedBooks', 'Mode']) {
    context['set' + key] = (value) => { result[key] = value; };
  }
  const open = screenHandler('app/shelves.tsx', '  async function openShelf(', '  function openCreateEditor(', 'openShelf', context);
  const a = open({ id: 1, name: 'A' });
  const b = open({ id: 2, name: 'B' });
  resolve.get(2)([{ id: 202 }]); await b;
  resolve.get(1)([{ id: 101 }]); await a;
  assert.equal(result.SelectedShelf.id, 2);
  assert.deepEqual(result.SelectedBooks, [202]);
});

test('a busca mais antiga não substitui a mais recente', async () => {
  const requestId = { current: 0 };
  const result = {};
  const pending = new Map();
  const context = {
    requestId, Alert: { alert: assert.fail },
    searchGoogleBooks: (term) => new Promise((done) => pending.set(term, done)),
  };
  for (const key of ['Searching', 'Searched', 'Results', 'SearchError']) {
    context['set' + key] = (value) => { result[key] = value; };
  }
  const load = (searchTerm) => screenHandler('app/add-book.tsx', '  async function handleSearch(', '  function selectResult(', 'handleSearch', { ...context, searchTerm });
  const a = load('A')();
  const b = load('B')();
  pending.get('B')([{ title: 'B' }]); await b;
  pending.get('A')([{ title: 'A' }]); await a;
  assert.deepEqual(result.Results, [{ title: 'B' }]);
  assert.equal(result.Searching, false);
});

test('selecionar e trocar imagens de rascunho não cria arquivos permanentes', async () => {
  const before = [...files.keys()];
  let count = 0;
  const ImagePicker = { launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: 'temp://image' + ++count }] }) };
  for (const [file, name, end, setter] of [
    ['app/add-book.tsx', 'handlePickCover', '  async function handleSave(', 'setCustomCoverUri'],
    ['app/shelves.tsx', 'pickShelfIcon', '\n  return (', 'setIconUri'],
  ]) {
    let draft;
    const pick = screenHandler(file, '  async function ' + name + '(', end, name, {
      ImagePicker, Alert: { alert: assert.fail }, requestId: { current: 0 }, saveBusy: { current: false },
      [setter]: (uri) => { draft = uri; },
    });
    await pick();
    const first = draft;
    await pick();
    assert.notEqual(draft, first);
  }
  assert.deepEqual([...files.keys()], before);
});

test('exportar usa apenas o perfil persistido, sem salvar o rascunho', async () => {
  const seen = [];
  const run = screenHandler('app/profile.tsx', '  async function handleExportBackup(', '  async function restoreConfirmed(', 'handleExportBackup', {
    database: {}, setBackupBusy: () => {},
    createBackupFile: async () => ({ uri: 'temp://export', missingImages: 0 }),
    Sharing: { isAvailableAsync: async () => true, shareAsync: async (uri) => { seen.push(uri); } },
    Alert: { alert: assert.fail }, saveReaderProfile: () => assert.fail('Exportar não deve salvar o perfil'),
  });
  await run();
  assert.deepEqual(seen, ['temp://export']);
});

test('escolher a foto do perfil altera apenas o rascunho', async () => {
  let draft = { display_name: 'Nome fictício', annual_goal: 24, avatar_uri: null };
  const pick = screenHandler('app/profile.tsx', '  async function handlePickAvatar(', '  async function handleSaveProfile(', 'handlePickAvatar', {
    ImagePicker: { launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: 'temp://avatar' }] }) },
    updateProfile: (update) => { draft = update(draft); },
    saveImagePermanently: () => assert.fail('A foto não pode ser copiada antes de salvar'),
    saveReaderProfile: () => assert.fail('O perfil não pode ser gravado antes de salvar'),
    Alert: { alert: assert.fail },
  });
  await pick();
  assert.deepEqual(draft, { display_name: 'Nome fictício', annual_goal: 24, avatar_uri: 'temp://avatar' });
});

test('salvar perfil grava a foto definitiva e preserva o rascunho se o banco falhar', async () => {
  const draft = { display_name: ' Pessoa fictícia ', annual_goal: 24, avatar_uri: 'temp://avatar' };
  const saved = [];
  const discarded = [];
  let cleared = false;
  let shouldFail = true;
  const save = screenHandler('app/profile.tsx', '  async function handleSaveProfile(', '  async function handleExportBackup(', 'handleSaveProfile', {
    busy: false, profile: draft, cachedProfile: { avatar_uri: null }, database: {},
    setSaving: () => {},
    saveImagePermanently: async (uri) => {
      assert.equal(uri, draft.avatar_uri);
      return 'file://documents/reader-avatar.jpg';
    },
    saveReaderProfile: async () => { if (shouldFail) throw new Error('falha fictícia'); },
    discardNewImage: (uri) => discarded.push(uri),
    setCachedProfile: (profile) => saved.push(profile),
    setProfileDraft: (profile) => { cleared = profile === null; },
    Alert: { alert: () => {} },
  });
  await save();
  assert.equal(cleared, false);
  assert.deepEqual(saved, []);
  assert.deepEqual(discarded, ['file://documents/reader-avatar.jpg']);

  shouldFail = false;
  await save();
  assert.equal(cleared, true);
  assert.deepEqual(saved, [{ ...draft, display_name: 'Pessoa fictícia', avatar_uri: 'file://documents/reader-avatar.jpg' }]);
  assert.equal(discarded.length, 1);
});
