import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {readFileSync, mkdirSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

const root = fileURLToPath(new URL('.', import.meta.url));
const deriveKey = promisify(scrypt);
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const usernamePattern = /^[a-zA-Z0-9_-]{3,24}$/;
const validPassword = value => typeof value === 'string' && value.length >= 12 && value.length <= 128;
const validDeed = value => Number.isInteger(value) && value >= 0 && value <= 99999;
const sessionHash = token => createHash('sha256').update(token).digest('hex');

function openDatabase(filename) {
  mkdirSync(dirname(filename), {recursive: true});
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      admin INTEGER NOT NULL DEFAULT 0 CHECK (admin IN (0, 1))
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS single_admin ON users(admin) WHERE admin = 1;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deed INTEGER NOT NULL CHECK (deed BETWEEN 0 AND 99999),
      author_id INTEGER NOT NULL REFERENCES users(id),
      body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
      created_at INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS notes_by_deed ON notes(deed, id DESC);
  `);
  return db;
}

async function hashPassword(password, salt) {
  return await deriveKey(password, salt, 64);
}

export async function provisionAdmin(filename, username, password) {
  if (!usernamePattern.test(username ?? '') || !validPassword(password)) {
    throw new Error('Логин: 3–24 латинских символа, цифры, _ или -. Пароль: 12–128 символов.');
  }
  const salt = randomBytes(16).toString('hex');
  const hash = (await hashPassword(password, salt)).toString('hex');
  const db = openDatabase(filename);
  try {
    db.exec('BEGIN IMMEDIATE');
    const admin = db.prepare('SELECT id, username FROM users WHERE admin = 1').get();
    if (admin) {
      if (admin.username.toLowerCase() !== username.toLowerCase()) {
        throw new Error('Администратор уже создан. Укажите его текущий логин для смены пароля.');
      }
      db.prepare('UPDATE users SET salt = ?, password_hash = ? WHERE id = ?').run(salt, hash, admin.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(admin.id);
    } else {
      db.prepare('INSERT INTO users (username, salt, password_hash, admin) VALUES (?, ?, ?, 1)').run(username, salt, hash);
    }
    db.exec('COMMIT');
  } finally {
    db.close();
  }
}

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function json(response, status, value) {
  response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  response.end(JSON.stringify(value));
}

async function body(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new HttpError(415, "jsonRequired", "A JSON request is required.");
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({destroyOnReturn: false})) {
    size += chunk.length;
    if (size > 16_384) {
      request.resume();
      throw new HttpError(413, "requestTooLarge", "The request is too large.");
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
    return value;
  } catch {
    throw new HttpError(400, "invalidRequestJson", "The request contains invalid JSON.");
  }
}

async function readNoteText(request) {
  const input = await body(request);
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (!text || text.length > 2000 || text.includes('\u0000')) {
    throw new HttpError(400, "invalidNote", "A note must contain 1–2,000 characters.");
  }
  return text;
}

function rateLimiter() {
  const limits = new Map();
  let nextCleanup = 0;
  return (key, max) => {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [id, entry] of limits) if (entry.until <= now) limits.delete(id);
      nextCleanup = now + 60_000;
    }
    let entry = limits.get(key);
    if (!entry || entry.until <= now) {
      if (limits.size >= 20_000 && !entry) throw new HttpError(429, "rateLimit", "Too many requests. Try again in a minute.");
      entry = {count: 0, until: now + 60_000};
      limits.set(key, entry);
    }
    if (++entry.count > max) throw new HttpError(429, "rateLimit", "Too many requests. Try again in a minute.");
  };
}

export function createApp({filename, origin, trustProxy = false}) {
  const site = new URL(origin);
  const localHttp = site.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
  if (site.origin !== origin || (!localHttp && site.protocol !== 'https:')) {
    throw new Error('APP_ORIGIN должен быть HTTPS-адресом сайта без завершающего слеша. HTTP доступен для localhost.');
  }
  const secure = site.protocol === 'https:';
  const cookieName = secure ? '__Host-otherside' : 'otherside_session';
  const cookie = (token, age) => cookieName + '=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age + (secure ? '; Secure' : '');
  const db = openDatabase(filename);
  if (!db.prepare('SELECT id FROM users WHERE admin = 1').get()) {
    db.close();
    throw new Error('Сначала создайте администратора командой node server.mjs admin <логин>.');
  }
  const assets = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
    ['/beta.js', ['beta.js', 'text/javascript; charset=utf-8']],
    ['/beta-deeds.json', ['beta-deeds.json', 'application/json; charset=utf-8']],
    ['/i18n.js', ['i18n.js', 'text/javascript; charset=utf-8']],
    ['/resources.js', ['resources.js', 'text/javascript; charset=utf-8']],
    ['/deeds.js', ['deeds.js', 'text/javascript; charset=utf-8']],
    ['/styles.css', ['styles.css', 'text/css; charset=utf-8']]
  ].map(([route, [file, type]]) => [route, {data: readFileSync(new URL('./public/' + file, import.meta.url)), type}]));
  const limit = rateLimiter();
  let hashing = 0;
  const findUser = db.prepare('SELECT id, username, salt, password_hash, admin FROM users WHERE username = ?');
  const insertUser = db.prepare('INSERT INTO users (username, salt, password_hash) VALUES (?, ?, ?) ON CONFLICT(username) DO NOTHING');
  const insertSession = db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)');
  const findSession = db.prepare(`
    SELECT users.id, users.username, users.admin FROM sessions
    JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?
  `);
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const pruneSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const markedDeeds = db.prepare('SELECT DISTINCT deed FROM notes ORDER BY deed');
  const listNotes = db.prepare(`
    SELECT notes.id, users.username AS author, notes.body, notes.created_at AS createdAt
    FROM notes JOIN users ON users.id = notes.author_id WHERE notes.deed = ? ORDER BY notes.id DESC
  `);
  const addNote = db.prepare('INSERT INTO notes (deed, author_id, body, created_at) VALUES (?, ?, ?, ?)');
  const noteAuthor = db.prepare('SELECT author_id FROM notes WHERE deed = ? AND id = ?');
  const editNote = db.prepare('UPDATE notes SET body = ? WHERE deed = ? AND id = ? AND author_id = ?');
  const removeNote = db.prepare('DELETE FROM notes WHERE deed = ? AND id = ?');
  const publicUser = user => user ? {username: user.username, admin: Boolean(user.admin)} : null;

  function sessionKey(request) {
    const prefix = cookieName + '=';
    const value = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length);
    return /^[a-f0-9]{64}$/.test(value ?? '') ? sessionHash(value) : null;
  }

  async function authenticate(request, response, register) {
    const ip = trustProxy ? request.headers['x-map-client-ip'] ?? request.socket.remoteAddress : request.socket.remoteAddress;
    limit('auth:' + ip, 12);
    const {username, password} = await body(request);
    if (typeof username !== 'string' || !usernamePattern.test(username) || !validPassword(password)) {
      throw new HttpError(400, "invalidCredentialsFormat", "Use 3–24 letters (A–Z), digits, underscores or hyphens for the username, and 12–128 characters for the password.");
    }
    if (hashing >= 4) throw new HttpError(429, "authBusy", "Wait a moment and try signing in again.");
    hashing++;
    let user;
    try {
      if (register) {
        const salt = randomBytes(16).toString('hex');
        const hash = await hashPassword(password, salt);
        if (!insertUser.run(username, salt, hash.toString('hex')).changes) {
          throw new HttpError(409, "usernameTaken", "That username is already taken.");
        }
        user = findUser.get(username);
      } else {
        user = findUser.get(username);
        const hash = await hashPassword(password, user?.salt ?? '0'.repeat(32));
        const expected = user ? Buffer.from(user.password_hash, 'hex') : Buffer.alloc(64);
        if (!timingSafeEqual(hash, expected) || !user) throw new HttpError(401, "wrongCredentials", "Incorrect username or password.");
      }
    } finally {
      hashing--;
    }
    const token = randomBytes(32).toString('hex');
    const oldKey = sessionKey(request);
    if (oldKey) deleteSession.run(oldKey);
    const now = Date.now();
    pruneSessions.run(now);
    insertSession.run(sessionHash(token), user.id, now + sessionLifetime);
    response.setHeader('Set-Cookie', cookie(token, sessionLifetime / 1000));
    json(response, register ? 201 : 200, {user: publicUser(user)});
  }

  async function handle(request, response) {
    const route = request.url.split('?')[0];
    const method = request.method;
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' https://api.oswiki.xyz; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    const asset = assets.get(route);
    if (asset && (method === 'GET' || method === 'HEAD')) {
      response.writeHead(200, {
        'Content-Type': asset.type,
        'Content-Length': asset.data.length,
        'Cache-Control': route === '/deeds.js' ? 'public, max-age=3600' : 'no-cache'
      });
      return response.end(method === 'HEAD' ? undefined : asset.data);
    }
    if (method !== 'GET' && request.headers.origin !== origin) {
      throw new HttpError(403, "wrongOrigin", "This request is only allowed from the map website.");
    }
    if (method === 'POST' && route === '/api/register') return await authenticate(request, response, true);
    if (method === 'POST' && route === '/api/login') return await authenticate(request, response, false);
    const key = sessionKey(request);
    const user = key ? findSession.get(key, Date.now()) : null;
    if (method === 'GET' && route === '/api/me') return json(response, 200, {user: publicUser(user)});
    if (method === 'POST' && route === '/api/logout') {
      if (key) deleteSession.run(key);
      response.setHeader('Set-Cookie', cookie('', 0));
      return json(response, 200, {user: null});
    }
    if (method === 'GET' && route === '/api/deeds') {
      return json(response, 200, {deeds: markedDeeds.all().map(row => row.deed)});
    }
    const noteRoute = /^\/api\/deeds\/(\d{1,5})\/notes(?:\/(\d+))?$/.exec(route);
    if (noteRoute) {
      const deed = Number(noteRoute[1]);
      if (!validDeed(deed)) throw new HttpError(404, "deedNotFound", "Deed not found.");
      const noteId = noteRoute[2] ? Number(noteRoute[2]) : null;
      if (method === 'GET' && noteId === null) return json(response, 200, {notes: listNotes.all(deed)});
      if (method === 'POST' && noteId === null) {
        if (!user) throw new HttpError(401, "loginToPublish", "Sign in to publish a note.");
        limit('note:' + user.id, 12);
        const text = await readNoteText(request);
        const now = Date.now();
        const result = addNote.run(deed, user.id, text, now);
        return json(response, 201, {note: {id: Number(result.lastInsertRowid), author: user.username, body: text, createdAt: now}});
      }
      if (Number.isSafeInteger(noteId) && noteId > 0 && (method === 'PUT' || method === 'DELETE')) {
        if (!user) throw new HttpError(403, "loginToChange", "Sign in to edit or delete a note.");
        const text = method === 'PUT' ? await readNoteText(request) : null;
        const note = noteAuthor.get(deed, noteId);
        if (!note) throw new HttpError(404, "noteNotFound", "This note was deleted or could not be found.");
        const isAuthor = note.author_id === user.id;
        if (method === 'PUT') {
          if (!isAuthor) throw new HttpError(403, "editForbidden", "Only the author can edit this note.");
          limit('note:' + user.id, 12);
          editNote.run(text, deed, noteId, user.id);
          return json(response, 200, {updated: true});
        }
        if (!isAuthor && !user.admin) {
          throw new HttpError(403, "deleteForbidden", "Only the author or an administrator can delete this note.");
        }
        removeNote.run(deed, noteId);
        return json(response, 200, {deleted: true});
      }
    }
    throw new HttpError(404, "pageNotFound", "Page not found.");
  }

  const server = createServer({requestTimeout: 15_000, headersTimeout: 10_000}, (request, response) => {
    handle(request, response).catch(error => {
      if (error instanceof HttpError) return json(response, error.status, {error: error.message, code: error.code});
      console.error(error);
      if (!response.headersSent) json(response, 500, {error: 'The server is temporarily unavailable.', code: 'serverUnavailable'});
      else response.destroy();
    });
  });
  server.once('close', () => db.close());
  return server;
}

async function main() {
  const filename = resolve(process.env.DATABASE_PATH ?? root + 'data/map.sqlite');
  if (process.argv[2] === 'admin') {
    process.umask(0o077);
    let password = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) {
      password += chunk;
      if (password.length > 130) throw new Error('Пароль слишком длинный.');
    }
    await provisionAdmin(filename, process.argv[3], password.replace(/\r?\n$/, ''));
    console.log('Пароль администратора установлен.');
    return;
  }
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 8080);
  process.umask(0o077);
  const server = createApp({
    filename, origin: process.env.APP_ORIGIN ?? 'http://127.0.0.1:' + port,
    trustProxy: process.env.TRUST_PROXY === '1'
  });
  server.listen(port, host, () => console.log('Otherside Map слушает ' + host + ':' + port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
