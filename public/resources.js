'use strict';

const resourceDetails = document.getElementById('deedResources');
const resourceList = document.getElementById('resourceList');
const resourceStatus = document.getElementById('resourceStatus');
const resourceRetry = document.getElementById('resourceRetry');
const resourceSource = document.getElementById('resourceSource');
const resourceCache = new Map();
const resourceRequests = new Map();
const resourceDirections = [
  ['Northern Resource', 'Север'], ['Eastern Resource', 'Восток'],
  ['Southern Resource', 'Юг'], ['Western Resource', 'Запад']
];
let resourceDeed = null;

function showResourcesForDeed(deed) {
  if (resourceDeed === deed) return;
  resourceDeed = deed;
  resourceDetails.open = false;
  resourceList.replaceChildren();
  resourceStatus.textContent = '';
  resourceRetry.hidden = true;
  if (deed !== null) resourceSource.href = 'https://oswiki.xyz/otherdeed/' + deed;
}

function readDeedResources(deed, data) {
  if (String(data?.tokenId) !== String(deed) || !Array.isArray(data.attributes) || !data.attributes.length) {
    throw new Error('В OSWiki пока нет данных об участке.');
  }
  const traits = new Map(data.attributes.map(({traitType, value}) => [traitType, value]));
  const rows = [];
  for (const [type, direction] of resourceDirections) {
    const name = traits.get(type);
    if (typeof name !== 'string' || !name.trim()) continue;
    const tier = Number(traits.get(type + ' Tier'));
    rows.push({direction, name, tier: Number.isInteger(tier) && tier > 0 ? tier : null});
  }
  if (!rows.length && Number(traits.get('Resource Count')) !== 0) {
    throw new Error('В OSWiki пока нет данных о ресурсах участка.');
  }
  return rows;
}

async function requestDeedResources(deed) {
  const url = 'https://api.oswiki.xyz/v1/collections/otherdeed/tokens/' + deed + '?chainId=1';
  const response = await fetch(url, {
    headers: {Accept: 'application/json'},
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(8000)
  });
  if (response.status === 404) throw new Error('В OSWiki пока нет данных об участке.');
  if (response.status === 429) throw new Error('OSWiki временно ограничил запросы. Попробуй чуть позже.');
  if (!response.ok) throw new Error('OSWiki временно недоступен. Попробуй ещё раз.');
  const result = await response.json();
  const rows = readDeedResources(deed, result.data);
  resourceCache.set(deed, rows);
  return rows;
}

function renderDeedResources(rows) {
  resourceList.replaceChildren();
  resourceStatus.textContent = rows.length ? '' : 'У этого участка нет ресурсов.';
  for (const row of rows) {
    const direction = document.createElement('dt');
    direction.textContent = row.direction;
    const value = document.createElement('dd');
    value.append(document.createTextNode(row.name));
    if (row.tier !== null) {
      const tier = document.createElement('span');
      tier.className = 'resource-tier';
      tier.textContent = 'ур. ' + row.tier;
      value.append(tier);
    }
    resourceList.append(direction, value);
  }
}

async function loadDeedResources() {
  const deed = resourceDeed;
  if (deed === null || !resourceDetails.open) return;
  resourceRetry.hidden = true;
  const cached = resourceCache.get(deed);
  if (cached) {
    renderDeedResources(cached);
    return;
  }
  resourceStatus.textContent = 'Загрузка…';
  let request = resourceRequests.get(deed);
  if (!request) {
    request = requestDeedResources(deed).finally(() => resourceRequests.delete(deed));
    resourceRequests.set(deed, request);
  }
  try {
    const rows = await request;
    if (deed === resourceDeed && resourceDetails.open) renderDeedResources(rows);
  } catch (error) {
    if (deed !== resourceDeed || !resourceDetails.open) return;
    resourceStatus.textContent = error.name === 'TypeError' || error.name === 'TimeoutError'
      ? 'Не удалось подключиться к OSWiki. Попробуй ещё раз.' : error.message;
    resourceRetry.hidden = false;
  }
}

resourceDetails.addEventListener('toggle', loadDeedResources);
resourceRetry.addEventListener('click', loadDeedResources);
