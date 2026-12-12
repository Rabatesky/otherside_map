'use strict';

const resourceDetails = document.getElementById('deedResources');
const resourceList = document.getElementById('resourceList');
const betaDeedTraits = document.getElementById('betaDeedTraits');
const resourceRetry = document.getElementById('resourceRetry');
const resourceSource = document.getElementById('resourceSource');
const resourceCache = new Map();
const resourceRequests = new Map();
const resourceDirections = [
  ['Northern Resource', 'north'], ['Eastern Resource', 'east'],
  ['Southern Resource', 'south'], ['Western Resource', 'west']
];
let resourceDeed = null;

function showResourcesForDeed(deed) {
  if (resourceDeed === deed) return;
  resourceDeed = deed;
  resourceDetails.open = false;
  resourceList.replaceChildren();
  betaDeedTraits.hidden = true;
  setMapStatus('resourceStatus');
  resourceRetry.hidden = true;
  if (deed !== null) resourceSource.href = 'https://oswiki.xyz/otherdeed/' + deed;
}

function readDeedResources(deed, data) {
  if (String(data?.tokenId) !== String(deed) || !Array.isArray(data.attributes) || !data.attributes.length) {
    throw new MapMessage('noOswikiDeed');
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
    throw new MapMessage('noOswikiResources');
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
  if (response.status === 404) throw new MapMessage('noOswikiDeed');
  if (response.status === 429) throw new MapMessage('oswikiRateLimit');
  if (!response.ok) throw new MapMessage('oswikiUnavailable');
  const result = await response.json();
  const rows = readDeedResources(deed, result.data);
  resourceCache.set(deed, rows);
  return rows;
}

function renderDeedResources(rows, betaDeed = null) {
  resourceList.replaceChildren();
  setMapStatus('resourceStatus', rows.length
    ? (betaDeed ? new MapMessage('betaLocalSource') : null) : new MapMessage('noResources'));
  betaDeedTraits.hidden = !betaDeed;
  if (betaDeed) {
    betaDeedTraits.replaceChildren();
    for (const [label, content] of [
      ['betaEnvironment', betaDeed.environment],
      ['betaSize', mapText('betaTier', betaDeed.size)],
      ['betaLandType', betaDeed.landType],
      ['betaSediment', betaDeed.sediment],
      ['betaSedimentTier', mapText('betaTier', betaDeed.sedimentTier)],
      ['betaResourceCount', formatNumber(betaDeed.resourceCount)],
      ['betaArtifact', betaDeed.artifact],
      ['betaArtifactType', betaDeed.artifactType],
      ['betaLocation', betaDeed.location]
    ]) {
      if (content === null) continue;
      const title = document.createElement('dt');
      title.textContent = mapText(label);
      const value = document.createElement('dd');
      value.textContent = content;
      betaDeedTraits.append(title, value);
    }
  }
  for (const row of rows) {
    const direction = document.createElement('dt');
    direction.textContent = mapText(row.direction);
    const value = document.createElement('dd');
    value.append(document.createTextNode(row.name));
    if (row.tier !== null) {
      const tier = document.createElement('span');
      tier.className = 'resource-tier';
      tier.textContent = mapText('tier', row.tier);
      value.append(tier);
    }
    if (row.category) {
      const category = document.createElement('span');
      category.className = 'resource-tier';
      category.textContent = row.category;
      value.append(category);
    }
    resourceList.append(direction, value);
  }
}

async function loadDeedResources() {
  const deed = resourceDeed;
  if (deed === null || !resourceDetails.open) return;
  resourceRetry.hidden = true;
  await betaCatalogReady;
  if (deed !== resourceDeed || !resourceDetails.open) return;
  const betaDeed = betaDeeds.get(deed);
  if (betaDeed) {
    renderDeedResources(betaDeed.resources, betaDeed);
    return;
  }
  const cached = resourceCache.get(deed);
  if (cached) {
    renderDeedResources(cached);
    return;
  }
  setMapStatus('resourceStatus', new MapMessage('loading'));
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
    setMapStatus('resourceStatus', error instanceof MapMessage ? error : new MapMessage('oswikiNetworkError'));
    resourceRetry.hidden = false;
  }
}

document.addEventListener('maplanguagechange', () => {
  const betaDeed = betaDeeds.get(resourceDeed);
  const cached = betaDeed?.resources ?? resourceCache.get(resourceDeed);
  if (resourceDetails.open && cached) renderDeedResources(cached, betaDeed);
});
resourceDetails.addEventListener('toggle', loadDeedResources);
resourceRetry.addEventListener('click', loadDeedResources);
