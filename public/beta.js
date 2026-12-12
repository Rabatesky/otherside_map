'use strict';

const betaDeeds = new Map();
let betaMatches = null;
const betaFields = [
  ['environment', 'betaEnvironment'],
  ['size', 'betaSize'],
  ['landType', 'betaLandType'],
  ['sediment', 'betaSediment'],
  ['sedimentTier', 'betaSedimentTier'],
  ['resourceCount', 'betaResourceCount'],
  ['artifact', 'betaArtifact'],
  ['artifactType', 'betaArtifactType'],
  ['location', 'betaLocation'],
  ['resourceTier', 'betaResourceTier'],
  ['resourceType', 'betaResourceType']
];
const betaElement = id => document.getElementById(id);
const betaOnly = betaElement('betaOnly');
const betaForm = betaElement('betaFilters');
const betaResourceList = betaElement('betaResourceList');

const betaCatalogReady = fetch('/beta-deeds.json')
  .then(response => {
    if (!response.ok) throw new Error('Missing beta catalog');
    return response.json();
  })
  .then(({deeds}) => {
    for (const deed of deeds) betaDeeds.set(deed.id, deed);
  })
  .catch(() => setMapStatus('betaStatus', new MapMessage('betaLoadError')));

function matchesBetaDeed(deed, criteria, names, mode) {
  for (const [field, value] of Object.entries(criteria)) {
    if (!value || field === 'resourceTier' || field === 'resourceType') continue;
    if (value !== String(deed[field] ?? 'none')) return false;
  }
  const eligible = deed.resources.filter(resource =>
    (!criteria.resourceTier || String(resource.tier) === criteria.resourceTier) &&
    (!criteria.resourceType || resource.category === criteria.resourceType)
  );
  if (!names.length) return !criteria.resourceTier && !criteria.resourceType || eligible.length > 0;
  const hasResource = name => eligible.some(resource => resource.name === name);
  return mode === 'all' ? names.every(hasResource) : names.some(hasResource);
}

function isBetaMapVisible(id) {
  return betaMatches === null || betaMatches.has(id);
}

function selectedBetaResources() {
  return Array.from(betaResourceList.querySelectorAll('input:checked'), option => option.value);
}

function refreshBetaSummary() {
  betaElement('betaResourceSummary').textContent = mapText('betaResourceSummary', selectedBetaResources().length);
}

function applyBetaFilters() {
  if (betaOnly.checked) {
    const criteria = Object.fromEntries(betaFields.map(([key, id]) => [key, betaElement(id).value]));
    const names = selectedBetaResources();
    const mode = betaElement('betaResourceMode').value;
    betaMatches = new Set([...betaDeeds.values()]
      .filter(deed => matchesBetaDeed(deed, criteria, names, mode)).map(deed => deed.id));
  } else {
    betaMatches = null;
  }
  betaForm.hidden = betaMatches === null;
  if (active !== null && !isBetaMapVisible(active)) $('closeEditor').click();
  hovered = null;
  $('tooltip').hidden = true;
  resetSharedHover();
  page = 0;
  refreshList();
  refreshBetaSummary();
  requestDraw();
}

function addBetaOptions(id, values, decorate = null) {
  const select = betaElement(id);
  for (const value of [...new Set(values)].sort((a, b) => String(a).localeCompare(String(b), 'en', {numeric: true}))) {
    const option = document.createElement('option');
    option.value = value;
    if (decorate) {
      const key = value === 'none' ? 'betaNone' : decorate;
      option.dataset.betaOption = key;
      option.textContent = mapText(key, value);
    } else {
      option.textContent = value;
    }
    select.append(option);
  }
}

async function initBetaFilters() {
  await betaCatalogReady;
  if (!betaDeeds.size) return;
  const deeds = [...betaDeeds.values()];
  const resources = deeds.flatMap(deed => deed.resources);
  for (const [key, id] of betaFields) {
    if (key === 'resourceTier' || key === 'resourceType') continue;
    const decorate = key === 'size' || key === 'sedimentTier' ? 'betaTier' :
      ['artifact', 'artifactType', 'location'].includes(key) ? 'betaOptional' : null;
    addBetaOptions(id, deeds.map(deed => deed[key] ?? 'none'), decorate);
  }
  addBetaOptions('betaResourceTier', resources.map(resource => resource.tier), 'betaTier');
  addBetaOptions('betaResourceType', resources.map(resource => resource.category));
  for (const name of [...new Set(resources.map(resource => resource.name))].sort()) {
    const label = document.createElement('label');
    label.className = 'row';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = name;
    label.append(input, name);
    betaResourceList.append(label);
  }

  betaOnly.disabled = false;
  betaOnly.addEventListener('change', () => {
    applyBetaFilters();
    if (betaOnly.checked) fit();
  });
  betaForm.addEventListener('change', applyBetaFilters);
  betaElement('betaReset').addEventListener('click', () => {
    betaForm.reset();
    applyBetaFilters();
  });
  document.addEventListener('maplanguagechange', () => {
    for (const option of betaForm.querySelectorAll('[data-beta-option]')) {
      option.textContent = mapText(option.dataset.betaOption, option.value);
    }
    refreshBetaSummary();
  });
  refreshBetaSummary();
}
