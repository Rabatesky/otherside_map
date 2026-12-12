'use strict';

const mapMessages = {
  betaOnly: ["Yuga beta only","Только земли беты Yuga"],
  betaEnvironment: ["Environment","Окружение"],
  betaSize: ["Size / environment tier","Размер / тир окружения"],
  betaLandType: ["Land category","Категория земли"],
  betaSediment: ["Sediment","Грунт"],
  betaSedimentTier: ["Sediment tier","Тир грунта"],
  betaResourceCount: ["Resource count","Количество ресурсов"],
  betaResourceTier: ["Resource tier","Тир ресурсов"],
  betaResourceType: ["Resource category","Категория ресурсов"],
  betaArtifact: ["Artifact","Артефакт"],
  betaArtifactType: ["Artifact category","Категория артефакта"],
  betaLocation: ["Location","Локация"],
  betaAny: ["Any","Любой"],
  betaOptional: ["{0}","{0}"],
  betaNone: ["None","Нет"],
  betaTier: ["T{0}","T{0}"],
  betaResourceSummary: ["Resources selected: {0}","Выбрано ресурсов: {0}"],
  betaResourceMode: ["Match selected resources","Совпадение ресурсов"],
  betaMatchAll: ["All selected","Все выбранные"],
  betaMatchAny: ["Any selected","Любой из выбранных"],
  betaReset: ["Clear filters","Сбросить фильтры"],
  betaCount: ["{0} of {1} beta deeds","Земли беты: {0} из {1}"],
  betaExcluded: ["Deed #{0} is outside the current beta results.","Deed #{0} не входит в текущую выборку беты."],
  betaLoadError: ["The local beta catalog could not be loaded.","Не удалось загрузить локальный каталог земель беты."],
  betaLocalSource: ["Saved OSWiki data","Сохранённые данные OSWiki"],
  mapTitle: ['GODZ Otherside Map', 'GODZ карта Otherside'],
  language: ['Language', 'Язык'],
  canvasHelp: ['Otherdeed map. Use the arrow keys to pan and + or − to zoom.', 'Карта Otherdeed. Стрелки перемещают карту, плюс и минус меняют масштаб.'],
  sharedNotes: ['Shared notes', 'Общие заметки'],
  mapZoom: ['Map zoom', 'Масштаб карты'],
  zoomIn: ['Zoom in', 'Приблизить'],
  zoomOut: ['Zoom out', 'Отдалить'],
  fitMap: ['Show full map', 'Показать всю карту'],
  manageMarks: ['Manage markers', 'Управление отметками'],
  findDeed: ['Find a deed', 'Найти deed'],
  find: ['Find', 'Найти'],
  findExample: ['e.g. #1234', 'Например, #1234'],
  closeDeed: ['Close deed details', 'Закрыть карточку'],
  deedResources: ['Deed resources', 'Ресурсы участка'],
  viewOnOswiki: ['View on OSWiki ↗', 'Карточка в OSWiki ↗'],
  retry: ['Retry', 'Повторить'],
  color: ['Color', 'Цвет'],
  personalNote: ['Personal note', 'Личная заметка'],
  personalPlaceholder: ['What do you want to remember about this deed?', 'Что важно помнить об этом deed?'],
  savePersonal: ['Save personal marker', 'Сохранить личную'],
  removeMarker: ['Remove marker', 'Снять отметку'],
  refresh: ['Refresh', 'Обновить'],
  newSharedNote: ['New shared note', 'Новая общая заметка'],
  sharedPlaceholder: ['Anyone can see this note', 'Эту заметку увидят все'],
  publish: ['Publish', 'Опубликовать'],
  cancel: ['Cancel', 'Отмена'],
  signInBelow: ['Sign in below to publish a note.', 'Чтобы опубликовать заметку, войди в аккаунт ниже.'],
  addDeeds: ['Add a list of deeds', 'Добавить список deed'],
  batchColor: ['Color for new markers', 'Цвет новых отметок'],
  markOnMap: ['Mark on map', 'Отметить на карте'],
  myMarkers: ['My markers', 'Мои отметки'],
  onlyMine: ['Only mine', 'Только мои'],
  previousPage: ['Previous page', 'Предыдущая страница'],
  nextPage: ['Next page', 'Следующая страница'],
  account: ['Account', 'Аккаунт'],
  logOut: ['Sign out', 'Выйти'],
  username: ['Username', 'Логин'],
  password: ['Password', 'Пароль'],
  logIn: ['Sign in', 'Войти'],
  register: ['Sign up', 'Регистрация'],
  exportJson: ['Export JSON', 'Экспорт JSON'],
  importJson: ['Import JSON', 'Импорт JSON'],
  storageLabel: ['Markers are saved in this browser.', 'Отметки сохраняются в этом браузере.'],
  coordinatesBy: ['Deed coordinates by', 'Координаты участков —'],
  validationRequired: ['Please fill out this field.', 'Заполните это поле.'],
  validationUsername: ['Use 3–24 letters (A–Z), digits, underscores or hyphens.', 'Логин: 3–24 латинских буквы, цифры, _ или -.'],
  validationPassword: ['Use 12–128 characters.', 'Пароль: 12–128 символов.'],
  validationInvalid: ['Please check this field.', 'Проверьте это поле.'],
  invalidBackup: ['Invalid backup format.', 'Неверный формат резервной копии.'],
  invalidMarker: ['The backup contains an invalid marker.', 'В файле есть некорректная отметка.'],
  storageUnavailable: ['Browser storage is unavailable. Use Export JSON to save your markers.', 'Хранилище браузера недоступно. Сохраните отметки через экспорт JSON.'],
  exportToSave: ['Export JSON to save your changes to disk.', 'Для сохранения на диске экспортируйте JSON.'],
  markedCount: ['Marked: {0}', 'Отмечено: {0}'],
  deedCount: ['{0} deeds', '{0} участков'],
  noMarkers: ['Select a point on the map or add a list of deed numbers.', 'Выберите точку на карте или добавьте номера списком.'],
  invalidRange: ['Check this number or range: “{0}”.', 'Проверьте номер или диапазон «{0}».'],
  ascendingRange: ['Use numbers from 0 to {0} and ascending ranges.', 'Укажите номера от 0 до {0} и диапазоны по возрастанию.'],
  noDeedsEntered: ['Enter at least one deed number.', 'Введите хотя бы один номер deed.'],
  singleDeed: ['Enter one number from 0 to {0}.', 'Введите один номер от 0 до {0}.'],
  batchAdded: ['Added: {0}. Already marked: {1}.', 'Добавлено: {0}. Уже было: {1}.'],
  deedSaved: ['Deed #{0} saved.', 'Deed #{0} сохранён.'],
  markerRemoved: ['Marker removed for deed #{0}.', 'Отметка deed #{0} снята.'],
  imported: ['Imported: {0}. Already marked: {1}.', 'Импортировано: {0}. Уже было: {1}.'],
  invalidJsonFile: ['The file could not be read as JSON.', 'Файл не удалось прочитать как JSON.'],
  distanceUnits: ['{0} units', '{0} ед.'],
  networkError: ['Could not reach the server. Try again.', 'Сервер недоступен. Попробуй ещё раз.'],
  serverUnavailable: ['The server is temporarily unavailable.', 'Сервер временно недоступен.'],
  administrator: ['Administrator', 'Администратор'],
  editingNote: ['Edit shared note', 'Редактирование общей заметки'],
  saveEdit: ['Save changes', 'Сохранить правку'],
  noSharedNotes: ['No shared notes yet.', 'Общих заметок пока нет.'],
  edit: ['Edit', 'Редактировать'],
  delete: ['Delete', 'Удалить'],
  confirmDelete: ['Delete the shared note by @{0}?', 'Удалить общую заметку @{0}?'],
  loading: ['Loading…', 'Загрузка…'],
  moreNotes: ['{0} more · select the deed to see all', 'Ещё {0} · нажми на участок'],
  north: ['North', 'Север'],
  east: ['East', 'Восток'],
  south: ['South', 'Юг'],
  west: ['West', 'Запад'],
  noOswikiDeed: ['OSWiki has no data for this deed yet.', 'В OSWiki пока нет данных об участке.'],
  noOswikiResources: ['OSWiki has no resource data for this deed yet.', 'В OSWiki пока нет данных о ресурсах участка.'],
  oswikiRateLimit: ['OSWiki is limiting requests. Try again in a moment.', 'OSWiki временно ограничил запросы. Попробуй чуть позже.'],
  oswikiUnavailable: ['OSWiki is temporarily unavailable. Try again.', 'OSWiki временно недоступен. Попробуй ещё раз.'],
  noResources: ['This deed has no resources.', 'У этого участка нет ресурсов.'],
  tier: ['T{0}', 'ур. {0}'],
  oswikiNetworkError: ['Could not reach OSWiki. Try again.', 'Не удалось подключиться к OSWiki. Попробуй ещё раз.'],
  jsonRequired: ['A JSON request is required.', 'Ожидается JSON.'],
  requestTooLarge: ['The request is too large.', 'Слишком большой запрос.'],
  invalidRequestJson: ['The request contains invalid JSON.', 'Не удалось прочитать JSON.'],
  invalidNote: ['A note must contain 1–2,000 characters.', 'Заметка должна содержать от 1 до 2000 символов.'],
  rateLimit: ['Too many requests. Try again in a minute.', 'Слишком много запросов. Повторите через минуту.'],
  invalidCredentialsFormat: ['Use 3–24 letters (A–Z), digits, underscores or hyphens for the username, and 12–128 characters for the password.', 'Логин: 3–24 латинских символа, цифры, _ или -. Пароль: 12–128 символов.'],
  authBusy: ['Wait a moment and try signing in again.', 'Подождите немного и повторите вход.'],
  usernameTaken: ['That username is already taken.', 'Этот логин уже занят.'],
  wrongCredentials: ['Incorrect username or password.', 'Неверный логин или пароль.'],
  wrongOrigin: ['This request is only allowed from the map website.', 'Этот запрос разрешён только с адреса карты.'],
  deedNotFound: ['Deed not found.', 'Участок не найден.'],
  loginToPublish: ['Sign in to publish a note.', 'Войдите, чтобы опубликовать заметку.'],
  loginToChange: ['Sign in to edit or delete a note.', 'Войдите, чтобы изменить или удалить заметку.'],
  noteNotFound: ['This note was deleted or could not be found.', 'Заметка уже удалена или не найдена.'],
  editForbidden: ['Only the author can edit this note.', 'Редактировать заметку может только её автор.'],
  deleteForbidden: ['Only the author or an administrator can delete this note.', 'Удалить заметку может её автор или администратор.'],
  pageNotFound: ['Page not found.', 'Страница не найдена.']
};

const languageStorageKey = 'otherside-map-language';
let mapLanguage = 'en';
try {
  if (localStorage.getItem(languageStorageKey) === 'ru') mapLanguage = 'ru';
} catch {}

const mapFormats = Object.fromEntries(['en', 'ru'].map(language => {
  const locale = language === 'ru' ? 'ru-RU' : 'en-US';
  return [language, {
    number: new Intl.NumberFormat(locale),
    decimal: new Intl.NumberFormat(locale, {maximumFractionDigits: 2}),
    date: new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeStyle: 'short'})
  }];
}));
const formatNumber = value => mapFormats[mapLanguage].number.format(value);
const formatDecimal = value => mapFormats[mapLanguage].decimal.format(value);
const formatNoteDate = value => mapFormats[mapLanguage].date.format(value);

function mapText(key, ...values) {
  const pair = mapMessages[key] ?? mapMessages.serverUnavailable;
  return pair[mapLanguage === 'ru' ? 1 : 0].replace(/\{(\d+)\}/g, (_, index) => String(values[index] ?? ''));
}

class MapMessage extends Error {
  constructor(key, ...values) {
    super(mapText(key, ...values));
    this.key = key;
    this.values = values;
  }
}

const mapStatuses = new Map();

function setMapStatus(id, ...messages) {
  if (!messages.some(Boolean)) mapStatuses.delete(id);
  else mapStatuses.set(id, messages);
  renderMapStatus(id);
}

function renderMapStatus(id) {
  const messages = mapStatuses.get(id) ?? [];
  document.getElementById(id).textContent = messages.filter(Boolean).map(message =>
    message instanceof MapMessage ? mapText(message.key, ...message.values) : String(message)
  ).join(' ');
}

function localizeMapPage() {
  document.documentElement.lang = mapLanguage;
  const attributes = new Map([
    ['data-i18n', null], ['data-i18n-placeholder', 'placeholder'],
    ['data-i18n-label', 'aria-label'], ['data-i18n-title', 'title']
  ]);
  for (const [marker, attribute] of attributes) {
    for (const element of document.querySelectorAll('[' + marker + ']')) {
      const message = mapText(element.getAttribute(marker));
      if (attribute) element.setAttribute(attribute, message);
      else element.textContent = message;
    }
  }
  for (const id of mapStatuses.keys()) renderMapStatus(id);
  for (const field of document.querySelectorAll('input, textarea')) field.setCustomValidity('');
}

const languageSelect = document.getElementById('languageSelect');
languageSelect.value = mapLanguage;
localizeMapPage();
languageSelect.addEventListener('change', () => {
  mapLanguage = languageSelect.value === 'ru' ? 'ru' : 'en';
  try { localStorage.setItem(languageStorageKey, mapLanguage); } catch {}
  localizeMapPage();
  document.dispatchEvent(new Event('maplanguagechange'));
});

document.addEventListener('invalid', event => {
  const field = event.target;
  const validity = field.validity;
  const key = validity.valueMissing ? 'validationRequired' :
    field.id === 'username' ? 'validationUsername' :
    field.id === 'password' ? 'validationPassword' : 'validationInvalid';
  field.setCustomValidity(mapText(key));
}, true);
document.addEventListener('input', event => event.target.setCustomValidity?.(''));
