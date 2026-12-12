'use strict';

const $ = id => document.getElementById(id);
const coords = deedCoordinates;
const lastId = coords.length / 2 - 1;
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const defaultColor = '#a7e8ba';
const storageKey = 'otherside-personal-map-v1';
const pageSize = 12;
const marks = new Map();
const sharedDeeds = new Set();
const sharedColor = '#f6bf72';
const cells = new Map();
const cellSize = 24;
const cellKey = (x, y) => x + ',' + y;
const bounds = {left: Infinity, right: -Infinity, top: -Infinity, bottom: Infinity};
let active = null;
let hovered = null;
let page = 0;
let width = 0, height = 0, zoom = 1, fitZoom = 1, cx = 0, cy = 0;
let frame = 0;
const pointers = new Map();
let moved = false;

for (let id = 0; id <= lastId; id++) {
  const x = coords[id * 2], y = coords[id * 2 + 1];
  bounds.left = Math.min(bounds.left, x);
  bounds.right = Math.max(bounds.right, x);
  bounds.top = Math.max(bounds.top, y);
  bounds.bottom = Math.min(bounds.bottom, y);
  const key = cellKey(Math.floor(x / cellSize), Math.floor(y / cellSize));
  if (!cells.has(key)) cells.set(key, []);
  cells.get(key).push(id);
}

function decodeBackup(text) {
  const data = JSON.parse(text);
  if (!data || data.version !== 1 || !Array.isArray(data.marks)) throw new MapMessage('invalidBackup');
  const result = new Map();
  for (const mark of data.marks) {
    if (!mark || !Number.isInteger(mark.id) || mark.id < 0 || mark.id > lastId ||
        typeof mark.color !== 'string' || !/^#[\da-f]{6}$/i.test(mark.color) || typeof mark.note !== 'string') {
      throw new MapMessage('invalidMarker');
    }
    result.set(mark.id, {color: mark.color, note: mark.note});
  }
  return result;
}

function report(message) { setMapStatus('status', message); }

function pack() {
  return JSON.stringify({version: 1, marks: Array.from(marks, ([id, mark]) => ({id, ...mark}))}, null, 2);
}

function storageUnavailable() {
  setMapStatus('storageLabel', new MapMessage('storageUnavailable'));
}

function persist() {
  try {
    localStorage.setItem(storageKey, pack());
    return true;
  } catch {
    storageUnavailable();
    return false;
  }
}

try {
  const data = localStorage.getItem(storageKey);
  if (data) for (const [id, mark] of decodeBackup(data)) marks.set(id, mark);
} catch {
  storageUnavailable();
}

function saveAndRefresh(message) {
  const saved = persist();
  refreshList();
  requestDraw();
  setMapStatus('status', message, saved ? null : new MapMessage('exportToSave'));
}

function refreshList() {
  const ids = [...marks.keys()].filter(isBetaMapVisible).sort((a, b) => a - b);
  const lastPage = Math.max(0, Math.ceil(ids.length / pageSize) - 1);
  page = Math.min(page, lastPage);
  $('listCount').textContent = formatNumber(ids.length);
  $('mapCount').textContent = betaMatches !== null
    ? mapText('betaCount', formatNumber($('onlyMarked').checked ? ids.length : betaMatches.size), formatNumber(betaDeeds.size))
    : $('onlyMarked').checked ? mapText('markedCount', formatNumber(ids.length)) : mapText('deedCount', formatNumber(lastId + 1));
  $('export').disabled = marks.size === 0;
  $('list').replaceChildren();
  $('pages').hidden = lastPage === 0;
  $('pageLabel').textContent = (page + 1) + ' / ' + (lastPage + 1);
  $('prev').disabled = page === 0;
  $('next').disabled = page === lastPage;
  if (!ids.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = mapText('noMarkers');
    $('list').append(empty);
    return;
  }
  for (const id of ids.slice(page * pageSize, (page + 1) * pageSize)) {
    const {color, note} = marks.get(id);
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'entry';
    entry.setAttribute('aria-current', id === active ? 'true' : 'false');
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.setProperty('--swatch', color);
    const preview = document.createElement('span');
    preview.className = 'preview';
    preview.textContent = note;
    entry.append(swatch, '#' + id, preview);
    entry.addEventListener('click', () => select(id, true, true));
    $('list').append(entry);
  }
}

function showEditorCoordinates() {
  $('coordinateLabel').textContent = 'X ' + formatDecimal(coords[active * 2]) + '   ·   Y ' + formatDecimal(coords[active * 2 + 1]);
}

function showEditor() {
  showResourcesForDeed(active);
  $('editor').hidden = active === null;
  if (active === null) return;
  const mark = marks.get(active);
  $('editorTitle').textContent = 'Deed #' + active;
  showEditorCoordinates();
  $('editColor').value = mark ? mark.color : defaultColor;
  $('note').value = mark ? mark.note : '';
  $('remove').hidden = !mark;
}

function select(id, focus = false, keepPage = false) {
  if (!isBetaMapVisible(id)) return report(new MapMessage('betaExcluded', id));
  if (active !== id) {
    active = id;
    showEditor();
    showSharedEditor();
  }
  if (focus) {
    hovered = null;
    $('tooltip').hidden = true;
    cx = coords[id * 2];
    cy = coords[id * 2 + 1];
    zoom = Math.max(zoom, 5);
  }
  if (!keepPage && marks.has(id)) page = Math.floor([...marks.keys()].filter(key => key < id && isBetaMapVisible(key)).length / pageSize);
  refreshList();
  requestDraw();
}

function parseIds(raw) {
  const text = raw.trim().replace(/\s*[-–—]\s*/g, '-').replace(/#\s*/g, '#');
  const ids = new Set();
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const range = /^#?(\d+)(?:-#?(\d+))?$/.exec(token);
    if (!range) throw new MapMessage('invalidRange', token.slice(0, 40));
    const from = Number(range[1]), to = Number(range[2] ?? range[1]);
    if (from > to || to > lastId) throw new MapMessage('ascendingRange', lastId);
    for (let id = from; id <= to; id++) ids.add(id);
  }
  if (!ids.size) throw new MapMessage('noDeedsEntered');
  return ids;
}

$('search').addEventListener('submit', event => {
  event.preventDefault();
  const match = /^#?\s*(\d+)$/.exec($('findId').value.trim());
  if (!match || Number(match[1]) > lastId) return report(new MapMessage('singleDeed', lastId));
  report('');
  select(Number(match[1]), true);
});

$('batch').addEventListener('submit', event => {
  event.preventDefault();
  let ids;
  try { ids = parseIds($('batchIds').value); }
  catch (error) { return report(error); }
  let added = 0;
  for (const id of ids) {
    if (marks.has(id)) continue;
    marks.set(id, {color: $('batchColor').value, note: ''});
    added++;
  }
  if (active !== null && ids.has(active)) $('remove').hidden = false;
  $('batchIds').value = '';
  saveAndRefresh(new MapMessage('batchAdded', added, ids.size - added));
});

$('editForm').addEventListener('submit', event => {
  event.preventDefault();
  if (active === null) return;
  marks.set(active, {color: $('editColor').value, note: $('note').value});
  $('remove').hidden = false;
  select(active);
  saveAndRefresh(new MapMessage('deedSaved', active));
});

$('remove').addEventListener('click', () => {
  if (active === null || !marks.delete(active)) return;
  showEditor();
  saveAndRefresh(new MapMessage('markerRemoved', active));
});
$('closeEditor').addEventListener('click', () => {
  active = null;
  showEditor();
  showSharedEditor();
  refreshList();
  requestDraw();
});
$('onlyMarked').addEventListener('change', () => { refreshList(); requestDraw(); });
$('prev').addEventListener('click', () => { page--; refreshList(); });
$('next').addEventListener('click', () => { page++; refreshList(); });

$('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([pack()], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'otherside-marks.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('import').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async () => {
  const input = $('importFile');
  const file = input.files[0];
  if (!file) return;
  try {
    const incoming = decodeBackup(await file.text());
    const opensNewMark = active !== null && incoming.has(active) && !marks.has(active);
    let added = 0;
    for (const [id, mark] of incoming) {
      if (marks.has(id)) continue;
      marks.set(id, mark);
      added++;
    }
    if (opensNewMark) showEditor();
    saveAndRefresh(new MapMessage('imported', added, incoming.size - added));
  } catch (error) {
    report(error instanceof SyntaxError ? new MapMessage('invalidJsonFile') : error);
  } finally {
    input.value = '';
  }
});

function requestDraw() {
  if (!frame) frame = requestAnimationFrame(draw);
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const initial = !width || !height;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fitZoom = Math.min(width * 0.88 / (bounds.right - bounds.left), height * 0.84 / (bounds.top - bounds.bottom));
  if (initial) fit();
  requestDraw();
}

function fit() {
  if (betaMatches?.size) {
    const points = [...betaMatches];
    const x = points.map(id => coords[id * 2]);
    const y = points.map(id => coords[id * 2 + 1]);
    const left = Math.min(...x), right = Math.max(...x);
    const bottom = Math.min(...y), top = Math.max(...y);
    cx = (right + left) / 2;
    cy = (top + bottom) / 2;
    zoom = Math.min(5, width * 0.88 / Math.max(1, right - left), height * 0.84 / Math.max(1, top - bottom));
  } else {
    cx = (bounds.right + bounds.left) / 2;
    cy = (bounds.top + bounds.bottom) / 2;
    zoom = fitZoom;
  }
  hovered = null;
  $('tooltip').hidden = true;
  requestDraw();
}

const screenX = x => width / 2 + (x - cx) * zoom;
const screenY = y => height / 2 - (y - cy) * zoom;
const worldX = x => cx + (x - width / 2) / zoom;
const worldY = y => cy - (y - height / 2) / zoom;

function zoomAt(factor, x = width / 2, y = height / 2) {
  const beforeX = worldX(x), beforeY = worldY(y);
  zoom = Math.min(42, Math.max(fitZoom * 0.45, zoom * factor));
  cx += beforeX - worldX(x);
  cy += beforeY - worldY(y);
  $('tooltip').hidden = true;
  hovered = null;
  requestDraw();
}

function visibleIds(left, right, bottom, top) {
  const x0 = Math.floor(Math.max(left, bounds.left) / cellSize);
  const x1 = Math.floor(Math.min(right, bounds.right) / cellSize);
  const y0 = Math.floor(Math.max(bottom, bounds.bottom) / cellSize);
  const y1 = Math.floor(Math.min(top, bounds.top) / cellSize);
  const ids = [];
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      const bucket = cells.get(cellKey(x, y));
      if (bucket) for (const id of bucket) ids.push(id);
    }
  }
  return ids;
}

function marker(x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function label(id, x, y, color) {
  const text = '#' + id;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 13;
  ctx.fillStyle = '#0c171c';
  const left = Math.max(2, Math.min(x + 10, width - w - 2));
  const top = Math.max(2, Math.min(y - 10, height - 22));
  ctx.fillRect(left, top, w, 20);
  ctx.fillStyle = color;
  ctx.fillText(text, left + 6, top + 10);
}

function draw() {
  frame = 0;
  ctx.clearRect(0, 0, width, height);
  if (!zoom || !width || !height) return;
  const step = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000].find(value => value * zoom >= 67) ?? 10000;
  $('scale').style.width = Math.min(width * 0.36, step * zoom) + 'px';
  const scaleUnits = Math.round(Math.min(width * 0.36 / zoom, step) * 10) / 10;
  $('scaleText').textContent = mapText('distanceUnits', formatDecimal(scaleUnits));
  const left = worldX(-20), right = worldX(width + 20);
  const bottom = worldY(height + 20), top = worldY(-20);
  ctx.strokeStyle = '#97d3c314';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.ceil(left / step) * step; x <= right; x += step) {
    ctx.moveTo(screenX(x), 0);
    ctx.lineTo(screenX(x), height);
  }
  for (let y = Math.ceil(bottom / step) * step; y <= top; y += step) {
    ctx.moveTo(0, screenY(y));
    ctx.lineTo(width, screenY(y));
  }
  ctx.stroke();

  const ids = betaMatches === null ? visibleIds(left, right, bottom, top) : [...betaMatches].filter(id => {
    const x = coords[id * 2], y = coords[id * 2 + 1];
    return x >= left && x <= right && y >= bottom && y <= top;
  });
  const r = Math.max(betaMatches === null ? 0.65 : 2, Math.min(4, zoom * 1.15));
  const onlyMine = $('onlyMarked').checked;
  if (!onlyMine) {
    ctx.fillStyle = betaMatches === null ? '#658d83' : '#a7e8ba';
    for (const id of ids) {
      const x = screenX(coords[id * 2]), y = screenY(coords[id * 2 + 1]);
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      if (zoom >= 16 && !marks.has(id) && !sharedDeeds.has(id) && active !== id && hovered !== id) label(id, x, y, '#a0b4b6');
    }
  }

  for (const id of ids) {
    const color = marks.get(id)?.color ?? (!onlyMine && sharedDeeds.has(id) ? sharedColor : null);
    if (!color) continue;
    const x = screenX(coords[id * 2]), y = screenY(coords[id * 2 + 1]);
    const radius = Math.max(3, r + 1.5);
    marker(x, y, radius + 1.4, '#09151c');
    marker(x, y, radius, color);
    if (zoom >= 9 && id !== active && id !== hovered) label(id, x, y, color);
  }

  for (const id of [hovered, active]) {
    if (id === null || !isBetaMapVisible(id)) continue;
    const x = screenX(coords[id * 2]), y = screenY(coords[id * 2 + 1]);
    if (x < -5 || y < -5 || x > width + 5 || y > height + 5) continue;
    const color = marks.get(id)?.color ?? (sharedDeeds.has(id) ? sharedColor : '#d6f7e3');
    ctx.beginPath();
    ctx.arc(x, y, Math.max(6, r + 4), 0, Math.PI * 2);
    ctx.strokeStyle = '#effaf5';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (id === active) label(id, x, y, color);
  }
}

function nearby(x, y) {
  const radius = 9;
  const ids = visibleIds(worldX(x - radius), worldX(x + radius), worldY(y + radius), worldY(y - radius));
  let best = null, bestDistance = radius * radius;
  let marked = null, markDistance = 49;
  const onlyMine = $('onlyMarked').checked;
  for (const id of ids) {
    if (!isBetaMapVisible(id)) continue;
    const isMarked = marks.has(id);
    if (onlyMine && !isMarked && id !== active) continue;
    const distance = (screenX(coords[id * 2]) - x) ** 2 + (screenY(coords[id * 2 + 1]) - y) ** 2;
    if (distance < bestDistance) { best = id; bestDistance = distance; }
    if ((isMarked || (!onlyMine && sharedDeeds.has(id))) && distance < markDistance) { marked = id; markDistance = distance; }
  }
  return marked ?? best;
}

function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return {x: event.clientX - rect.left, y: event.clientY - rect.top};
}

function midpoint(a, b) { return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}; }
function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || pointers.size >= 2) return;
  const pos = pointerPosition(event);
  if (!pointers.size) moved = false;
  else moved = true;
  pointers.set(event.pointerId, {start: pos, pos});
  canvas.setPointerCapture(event.pointerId);
  $('tooltip').hidden = true;
  hovered = null;
  requestDraw();
});

canvas.addEventListener('pointermove', event => {
  const pos = pointerPosition(event);
  const pointer = pointers.get(event.pointerId);
  if (pointer) {
    const other = [...pointers.values()].find(record => record !== pointer);
    const old = pointer.pos;
    pointer.pos = pos;
    if (other) {
      const before = midpoint(old, other.pos), after = midpoint(pos, other.pos);
      cx -= (after.x - before.x) / zoom;
      cy += (after.y - before.y) / zoom;
      zoomAt(Math.max(1, distance(pos, other.pos)) / Math.max(1, distance(old, other.pos)), after.x, after.y);
    } else {
      if (!moved && distance(pos, pointer.start) < 4) return;
      const previous = moved ? old : pointer.start;
      moved = true;
      cx -= (pos.x - previous.x) / zoom;
      cy += (pos.y - previous.y) / zoom;
    }
    canvas.classList.add('drag');
    requestDraw();
    return;
  }
  if (pointers.size || event.pointerType !== 'mouse') return;
  hovered = nearby(pos.x, pos.y);
  const tooltip = $('tooltip');
  tooltip.hidden = hovered === null;
  if (hovered !== null) {
    $('tooltipId').textContent = 'Deed #' + hovered;
    const note = marks.get(hovered)?.note ?? '';
    $('tooltipNote').textContent = note;
    $('tooltipNote').hidden = !note.trim();
    showSharedHover(hovered, pos);
  } else {
    resetSharedHover();
  }
  requestDraw();
});

function releasePointer(event) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  if (pointers.size) return;
  canvas.classList.remove('drag');
  if (event.type === 'pointerup' && !moved) {
    const {x, y} = pointerPosition(event);
    const id = nearby(x, y);
    if (id !== null) {
      report('');
      select(id);
    }
  }
}

for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, releasePointer);
canvas.addEventListener('pointerleave', () => {
  resetSharedHover();
  hovered = null;
  $('tooltip').hidden = true;
  requestDraw();
});
canvas.addEventListener('wheel', event => {
  event.preventDefault();
  const {x, y} = pointerPosition(event);
  const delta = event.deltaY * (event.deltaMode === 1 ? 15 : event.deltaMode === 2 ? height : 1);
  zoomAt(Math.exp(-Math.max(-180, Math.min(180, delta)) * 0.003), x, y);
}, {passive: false});
canvas.addEventListener('keydown', event => {
  const movement = 36 / zoom;
  switch (event.key) {
    case 'ArrowLeft': cx -= movement; break;
    case 'ArrowRight': cx += movement; break;
    case 'ArrowUp': cy += movement; break;
    case 'ArrowDown': cy -= movement; break;
    case '+': case '=': zoomAt(1.35); break;
    case '-': zoomAt(1 / 1.35); break;
    case 'Home': fit(); break;
    default: return;
  }
  event.preventDefault();
  requestDraw();
});
$('zoomIn').addEventListener('click', () => zoomAt(1.45));
$('zoomOut').addEventListener('click', () => zoomAt(1 / 1.45));
$('fit').addEventListener('click', fit);

refreshList();
new ResizeObserver(resize).observe($('map'));
resize();

let account = null;
let sharedRequest = 0;
let visibleSharedNotes = null;
let hoverCard;
let writing = false;
let editingNoteId = null;
let unpublishedNote = '';
let accountBusy = false;
let accountRevision = 0;
let deedRefresh = 0;

async function api(path, method = 'GET', value) {
  const request = {method};
  if (value !== undefined) {
    request.headers = {'Content-Type': 'application/json'};
    request.body = JSON.stringify(value);
  }
  let response;
  try {
    response = await fetch('/api/' + path, request);
  } catch {
    throw new MapMessage('networkError');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new MapMessage(result?.code ?? 'serverUnavailable');
  return result;
}

async function refreshSharedDeeds() {
  const request = ++deedRefresh;
  const {deeds} = await api('deeds');
  if (request !== deedRefresh) return;
  $('sharedConnection').hidden = true;
  sharedDeeds.clear();
  for (const id of deeds) sharedDeeds.add(id);
  requestDraw();
}

function showAccount(user) {
  if (account?.username !== user?.username) resetSharedForm();
  account = user;
  $('accountForm').hidden = Boolean(user);
  $('logout').hidden = !user;
  $('accountName').hidden = !user;
  showAccountName();
  updatePublishForm();
  if (active !== null) refreshSharedNotes(active);
}

function showAccountName() {
  $('accountName').textContent = account ? account.username + (account.admin ? ' · ' + mapText('administrator') : '') : '';
}

function updatePublishForm() {
  $('publishNote').hidden = !account || active === null;
  $('loginHint').hidden = Boolean(account) || active === null;
  const editing = editingNoteId !== null;
  $('sharedFormLabel').textContent = mapText(editing ? 'editingNote' : 'newSharedNote');
  $('sharedSubmit').textContent = mapText(editing ? 'saveEdit' : 'publish');
  $('sharedSubmit').disabled = writing;
  $('sharedText').readOnly = writing;
  $('cancelSharedEdit').hidden = !editing;
  $('cancelSharedEdit').disabled = writing;
}

function resetSharedForm() {
  editingNoteId = null;
  unpublishedNote = '';
  $('sharedText').value = '';
}

function endSharedEdit() {
  editingNoteId = null;
  $('sharedText').value = unpublishedNote;
  unpublishedNote = '';
  updatePublishForm();
}

$('cancelSharedEdit').addEventListener('click', () => {
  setMapStatus('sharedStatus');
  endSharedEdit();
});

$('accountForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (accountBusy) return;
  accountBusy = true;
  accountRevision++;
  setMapStatus('accountStatus');
  try {
    const action = event.submitter?.value === 'register' ? 'register' : 'login';
    const {user} = await api(action, 'POST', {username: $('username').value.trim(), password: $('password').value});
    $('password').value = '';
    showAccount(user);
  } catch (error) {
    setMapStatus('accountStatus', error);
  } finally {
    accountBusy = false;
  }
});

$('logout').addEventListener('click', async () => {
  if (accountBusy) return;
  accountBusy = true;
  accountRevision++;
  try {
    await api('logout', 'POST');
    setMapStatus('accountStatus');
    showAccount(null);
  } catch (error) {
    setMapStatus('accountStatus', error);
  } finally {
    accountBusy = false;
  }
});

function showSharedEditor() {
  $('sharedEditor').hidden = active === null;
  resetSharedForm();
  visibleSharedNotes = null;
  setMapStatus('sharedStatus');
  $('sharedNotes').replaceChildren();
  updatePublishForm();
  if (active !== null) refreshSharedNotes(active, true);
}

function renderSharedNotes(deed, notes) {
  visibleSharedNotes = {deed, notes};
  const list = $('sharedNotes');
  list.replaceChildren();
  if (!notes.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = mapText('noSharedNotes');
    list.append(empty);
    return;
  }
  for (const note of notes) {
    const card = document.createElement('article');
    card.className = 'shared-note';
    const head = document.createElement('div');
    head.className = 'row';
    const author = document.createElement('strong');
    author.textContent = '@' + note.author;
    const time = document.createElement('time');
    time.className = 'muted';
    time.dateTime = new Date(note.createdAt).toISOString();
    time.textContent = formatNoteDate(note.createdAt);
    head.append(author, time);
    const isAuthor = account?.username === note.author;
    if (isAuthor) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'compact';
      edit.textContent = mapText('edit');
      edit.addEventListener('click', () => {
        if (writing || active !== deed) return;
        if (editingNoteId === null) unpublishedNote = $('sharedText').value;
        if (editingNoteId !== note.id) {
          editingNoteId = note.id;
          $('sharedText').value = note.body;
          setMapStatus('sharedStatus');
          updatePublishForm();
        }
        $('sharedText').focus();
      });
      head.append(edit);
    }
    if (isAuthor || account?.admin) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'compact';
      remove.textContent = mapText('delete');
      remove.addEventListener('click', async () => {
        if (!confirm(mapText('confirmDelete', note.author))) return;
        remove.disabled = true;
        try {
          await api('deeds/' + deed + '/notes/' + note.id, 'DELETE');
          if (active === deed && editingNoteId === note.id) endSharedEdit();
          invalidateShared(deed);
        } catch (error) {
          if (deed === active) setMapStatus('sharedStatus', error);
          remove.disabled = false;
        }
      });
      head.append(remove);
    }
    const text = document.createElement('p');
    text.textContent = note.body;
    card.append(head, text);
    list.append(card);
  }
}

async function refreshSharedNotes(deed, loading = false) {
  const request = ++sharedRequest;
  if (loading) setMapStatus('sharedStatus', new MapMessage('loading'));
  try {
    const {notes} = await api('deeds/' + deed + '/notes');
    if (request !== sharedRequest || deed !== active) return;
    if (loading) setMapStatus('sharedStatus');
    renderSharedNotes(deed, notes);
  } catch (error) {
    if (request === sharedRequest && deed === active) setMapStatus('sharedStatus', error);
  }
}

function invalidateShared(deed) {
  resetSharedHover();
  reloadMapDeeds();
  if (active === deed) refreshSharedNotes(deed, true);
}

function reloadMapDeeds() {
  refreshSharedDeeds().catch(error => {
    setMapStatus('sharedConnection', error);
    $('sharedConnection').hidden = false;
  });
}

$('refreshShared').addEventListener('click', () => {
  if (active !== null) invalidateShared(active);
});

$('publishNote').addEventListener('submit', async event => {
  event.preventDefault();
  if (writing || active === null) return;
  const deed = active;
  const noteId = editingNoteId;
  const username = account?.username;
  const text = $('sharedText').value;
  writing = true;
  updatePublishForm();
  setMapStatus('sharedStatus');
  try {
    const path = 'deeds/' + deed + '/notes';
    if (noteId === null) await api(path, 'POST', {text});
    else await api(path + '/' + noteId, 'PUT', {text});
    if (active === deed && editingNoteId === noteId && account?.username === username) {
      if (noteId === null) $('sharedText').value = '';
      else endSharedEdit();
    }
    invalidateShared(deed);
  } catch (error) {
    if (active === deed) setMapStatus('sharedStatus', error);
  } finally {
    writing = false;
    updatePublishForm();
  }
});

function resetSharedHover() {
  if (hoverCard) clearTimeout(hoverCard.timer);
  hoverCard = null;
  $('tooltipShared').hidden = true;
}

function positionTooltip(pos) {
  const tooltip = $('tooltip');
  const gap = 12;
  const right = pos.x + gap;
  const below = pos.y + gap;
  const x = right + tooltip.offsetWidth <= width ? right : pos.x - gap - tooltip.offsetWidth;
  const y = below + tooltip.offsetHeight <= height ? below : pos.y - gap - tooltip.offsetHeight;
  tooltip.style.left = Math.max(0, x) + 'px';
  tooltip.style.top = Math.max(0, y) + 'px';
}

function renderSharedHover(card) {
  const preview = card.notes.slice(0, 3).map(note => {
    const text = note.body.length > 200 ? note.body.slice(0, 197) + '…' : note.body;
    return '@' + note.author + ': ' + text;
  });
  if (card.notes.length > 3) preview.push(mapText('moreNotes', card.notes.length - 3));
  $('tooltipShared').textContent = preview.join('\n');
  $('tooltipShared').hidden = false;
  positionTooltip(card.pos);
}

function showSharedHover(deed, pos) {
  if (hoverCard?.deed !== deed || !sharedDeeds.has(deed)) resetSharedHover();
  if (sharedDeeds.has(deed)) {
    if (!hoverCard) {
      const card = {deed, pos};
      hoverCard = card;
      card.timer = setTimeout(async () => {
        try {
          const {notes} = await api('deeds/' + deed + '/notes');
          if (card !== hoverCard || hovered !== deed || $('tooltip').hidden || !notes.length) return;
          card.notes = notes;
          renderSharedHover(card);
        } catch {
          if (card === hoverCard) resetSharedHover();
        }
      }, 180);
    }
    hoverCard.pos = pos;
  }
  positionTooltip(pos);
}

document.addEventListener('maplanguagechange', () => {
  refreshList();
  showAccountName();
  updatePublishForm();
  if (active !== null) showEditorCoordinates();
  if (visibleSharedNotes) renderSharedNotes(visibleSharedNotes.deed, visibleSharedNotes.notes);
  if (hoverCard?.notes && !$('tooltip').hidden) renderSharedHover(hoverCard);
  requestDraw();
});

api('me').then(({user}) => {
  if (accountRevision === 0) showAccount(user);
}).catch(error => {
  if (accountRevision === 0) setMapStatus('accountStatus', error);
});
reloadMapDeeds();
initBetaFilters();
setInterval(() => {
  if (document.hidden) return;
  reloadMapDeeds();
  if (active !== null) refreshSharedNotes(active);
}, 30_000);
