import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createApp, provisionAdmin} from '../server.mjs';

test('общие заметки переживают перезапуск, удаление доступно только администратору', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'otherside-test-'));
  const filename = join(dir, 'map.sqlite');
  const origin = 'https://map.example.test';
  let server;
  t.after(async () => {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await rm(dir, {recursive: true, force: true});
  });

  async function start() {
    server = createApp({filename, origin});
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }

  async function request(route, {method = 'GET', body, cookie, from = origin} = {}) {
    const headers = {};
    if (method !== 'GET' && method !== 'HEAD') headers.Origin = from;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const url = 'http://127.0.0.1:' + server.address().port + route;
    return await fetch(url, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
  }

  const password = 'a test pass phrase';
  assert.throws(() => createApp({filename, origin}), /Сначала создайте администратора/);
  await provisionAdmin(filename, 'owner', password);
  await assert.rejects(provisionAdmin(filename, 'second-admin', password), /уже создан/);
  await start();

  const home = await request('/');
  assert.equal(home.status, 200);
  const page = await home.text();
  assert.match(page, /GODZ карта Otherside/);
  assert.match(page, /Общие заметки/);
  assert.match(page, /<details id="deedResources">/);
  assert.ok(home.headers.get('content-security-policy').includes("connect-src 'self' https://api.oswiki.xyz"));
  const resourceScript = await request('/resources.js');
  assert.equal(resourceScript.status, 200);
  assert.ok((await resourceScript.text()).includes('collections/otherdeed/tokens'));
  assert.equal((await request('/app.js', {method: 'HEAD'})).status, 200);
  const dataset = await (await request('/deeds.js')).text();
  const coordinates = JSON.parse(dataset.slice(dataset.indexOf('['), dataset.lastIndexOf(']') + 1));
  assert.equal(coordinates.length, 200000);
  assert.deepEqual(coordinates.slice(-2), [-2749.53954, -1642.33267]);
  for (const hidden of ['/data/map.sqlite', '/.git/config', '/.env']) assert.equal((await request(hidden)).status, 404);

  const login = async (username, mode = 'register') => {
    const response = await request('/api/' + mode, {method: 'POST', body: {username, password}});
    assert.equal(response.status, mode === 'register' ? 201 : 200);
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /^__Host-otherside=[a-f0-9]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=604800; Secure$/);
    return cookie.split(';')[0];
  };
  const duplicate = await request('/api/register', {method: 'POST', body: {username: 'OWNER', password}});
  assert.equal(duplicate.status, 409);
  const owner = await login('owner', 'login');
  const marina = await login('Marina');
  const lev = await login('Lev');
  assert.deepEqual(await (await request('/api/me', {cookie: owner})).json(), {user: {username: 'owner', admin: true}});
  assert.deepEqual(await (await request('/api/me', {cookie: marina})).json(), {user: {username: 'Marina', admin: false}});

  const route = '/api/deeds/99999/notes';
  const text = 'Ресурс у северной границы.\n<em>Проверить вечером</em>';
  assert.equal((await request(route, {method: 'POST', body: {text}})).status, 401);
  assert.equal((await request(route, {method: 'POST', cookie: marina, body: {text}, from: 'https://other.example.test'})).status, 403);
  const created = await request(route, {method: 'POST', cookie: marina, body: {text, author: 'owner', admin: true}});
  assert.equal(created.status, 201);
  const {note} = await created.json();
  assert.equal(note.author, 'Marina');
  assert.equal(note.body, text);
  const levNote = await request(route, {method: 'POST', cookie: lev, body: {text: 'Вторая общая заметка'}});
  assert.equal(levNote.status, 201);
  const privateLocalOnly = (await request('/api/personal', {method: 'POST', cookie: marina, body: {text: 'Личное'}}));
  assert.equal(privateLocalOnly.status, 404);

  assert.deepEqual(await (await request('/api/deeds')).json(), {deeds: [99999]});
  const list = await (await request(route)).json();
  assert.deepEqual(list.notes.map(item => item.author), ['Lev', 'Marina']);
  for (const cookie of [undefined, marina, lev]) {
    assert.equal((await request(route + '/' + note.id, {method: 'DELETE', cookie})).status, 403);
  }
  assert.equal((await request('/api/deeds/0/notes/' + note.id, {method: 'DELETE', cookie: owner})).status, 404);
  assert.equal((await request(route + '/' + note.id, {method: 'DELETE', cookie: owner, from: 'https://elsewhere.test'})).status, 403);

  await new Promise(resolve => server.close(resolve));
  await start();
  assert.deepEqual(await (await request(route)).json(), list);
  for (const item of list.notes) assert.equal((await request(route + '/' + item.id, {method: 'DELETE', cookie: owner})).status, 200);
  assert.deepEqual(await (await request('/api/deeds')).json(), {deeds: []});
  assert.equal((await request('/api/logout', {method: 'POST', cookie: owner})).status, 200);
  assert.deepEqual(await (await request('/api/me', {cookie: owner})).json(), {user: null});
});
