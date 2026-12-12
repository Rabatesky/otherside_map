import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createApp, provisionAdmin} from '../server.mjs';

test('автор может изменять и удалять своё, администратор может удалять любое', async t => {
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
  assert.match(page, /<html lang="en">/);
  assert.match(page, /GODZ Otherside Map/);
  assert.match(page, /Shared notes/);
  assert.match(page, /Yuga beta only/);
  assert.equal((await request('/beta.js')).status, 200);
  const catalogResponse = await request('/beta-deeds.json');
  assert.equal(catalogResponse.status, 200);
  assert.match(catalogResponse.headers.get('content-type'), /application\/json/);
  const {deeds: beta} = await catalogResponse.json();
  assert.equal(beta.length, 566);
  assert.equal(new Set(beta.map(deed => deed.id)).size, 566);
  for (const deed of beta) {
    assert.equal(deed.resourceCount, deed.resources.length);
    assert.ok(deed.resources.every(resource => [1, 2, 3].includes(resource.tier)));
  }
  assert.deepEqual(beta.find(deed => deed.id === 826).resources.map(resource => [resource.name, resource.tier]), [['Spikeweed', 1], ['Spikeweed', 3]]);
  assert.equal((await request("/i18n.js")).status, 200);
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
  assert.deepEqual(await duplicate.json(), {error: "That username is already taken.", code: "usernameTaken"});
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
  const notePath = route + '/' + note.id;
  const wrongDeed = '/api/deeds/0/notes/' + note.id;
  const edit = (cookie, text, path = notePath, from = origin) => request(path, {
    method: 'PUT', cookie, body: {text, author: 'Lev'}, from
  });
  for (const cookie of [undefined, lev, owner]) {
    assert.equal((await edit(cookie, 'Чужая правка')).status, 403);
  }
  for (const cookie of [undefined, lev]) {
    assert.equal((await request(notePath, {method: 'DELETE', cookie})).status, 403);
  }
  assert.equal((await edit(marina, '   ')).status, 400);
  assert.equal((await edit(marina, 'a'.repeat(2001))).status, 400);
  assert.equal((await edit(marina, 'Чужой адрес', notePath, 'https://elsewhere.test')).status, 403);
  assert.equal((await edit(marina, 'Правка другого deed', wrongDeed)).status, 404);
  assert.equal((await request(wrongDeed, {method: 'DELETE', cookie: owner})).status, 404);
  assert.equal((await request(notePath, {method: 'DELETE', cookie: owner, from: 'https://elsewhere.test'})).status, 403);

  const changedText = 'Уточнение автора.\n<em>Проверено</em>';
  assert.equal((await edit(marina, changedText)).status, 200);
  const list = await (await request(route)).json();
  assert.deepEqual(list.notes.map(item => item.author), ['Lev', 'Marina']);
  assert.deepEqual(list.notes[1], {...note, body: changedText});

  await new Promise(resolve => server.close(resolve));
  await start();
  assert.deepEqual(await (await request(route)).json(), list);
  assert.equal((await request(notePath, {method: 'DELETE', cookie: marina})).status, 200);
  assert.equal((await edit(marina, 'Заметка уже удалена')).status, 404);
  assert.deepEqual((await (await request(route)).json()).notes, [list.notes[0]]);
  assert.equal((await request(route + '/' + list.notes[0].id, {method: 'DELETE', cookie: owner})).status, 200);
  assert.deepEqual(await (await request('/api/deeds')).json(), {deeds: []});
  assert.equal((await request('/api/logout', {method: 'POST', cookie: owner})).status, 200);
  assert.deepEqual(await (await request('/api/me', {cookie: owner})).json(), {user: null});
});
