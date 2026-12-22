const statusElement = document.querySelector('#saved-journals-status');
const tableBody = document.querySelector('#saved-journals-body');
let loadedSavedJournals = [];
const supportedJournalFilterKeys = new Set([
  'id', 'tag_id', 'description', 'trash', 'start_date', 'end_date',
  'month_day', 'date', 'month', 'pin', 'untagged',
]);

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const data = response.status === 204 ? null : await response.json();

  if (!response.ok) {
    throw new Error(data?.error || 'Unable to load Journals');
  }

  return data;
}

function createActionButton(label, className, action, savedId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.dataset[action] = String(savedId);
  button.textContent = label;
  return button;
}

function createPinButton(savedJournal) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'saved-journal-icon-button saved-journal-pin-button';
  button.dataset.pinSavedJournal = String(savedJournal.id);
  button.setAttribute('aria-label', savedJournal.pin ? 'Unpin Journal' : 'Pin Journal');
  button.title = savedJournal.pin ? 'Unpin Journal' : 'Pin Journal';
  button.innerHTML = `<svg class="saved-journal-pin-icon${savedJournal.pin ? '' : ' is-horizontal'}" aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M9 3h6l1 7 3 3v1H5v-1l3-3 1-7Z" /><path d="M12 14v7" /></svg>`;
  return button;
}

function hasSavedJournalFilter(savedJournal) {
  try {
    const filter = typeof savedJournal.filter === 'string'
      ? JSON.parse(savedJournal.filter)
      : savedJournal.filter;
    return filter && typeof filter === 'object'
      && Object.entries(filter).some(([key, value]) => (
        supportedJournalFilterKeys.has(key)
        && typeof value === 'string'
        && value.trim().length > 0
      ));
  } catch {
    return false;
  }
}

function renderSavedJournal(savedJournal) {
  const card = document.createElement('article');
  card.className = 'saved-journal-card';
  card.dataset.openSavedJournal = String(savedJournal.id);
  card.tabIndex = 0;
  card.setAttribute('role', 'link');
  card.setAttribute('aria-label', `Open ${savedJournal.title}`);
  const heading = document.createElement('div');
  heading.className = 'saved-journal-card-heading';
  const actions = document.createElement('div');
  actions.className = 'saved-journal-actions';
  const title = document.createElement('h3');
  title.className = 'saved-journal-title';
  title.append(document.createTextNode(savedJournal.title));
  const deleteButton = createActionButton('×', 'saved-journal-icon-button saved-journal-delete-button', 'deleteSavedJournal', savedJournal.id);
  deleteButton.setAttribute('aria-label', 'Delete Preset');
  deleteButton.title = 'Delete Preset';

  const filterDescription = document.createElement('p');
  filterDescription.className = 'saved-journal-filter';
  filterDescription.textContent = hasSavedJournalFilter(savedJournal)
    ? (savedJournal.filter_description || '')
    : 'No filter.';
  if (!hasSavedJournalFilter(savedJournal)) filterDescription.classList.add('error');
  const date = document.createElement('time');
  date.className = 'saved-journal-date';
  date.textContent = savedJournal.date;
  const meta = document.createElement('div');
  meta.className = 'saved-journal-card-meta';
  const count = document.createElement('span');
  count.className = 'saved-journal-count';
  const cover = document.createElement('div');
  cover.className = 'saved-journal-cover';
  cover.append(createJournalPlaceholder());

  actions.append(createPinButton(savedJournal), deleteButton);
  heading.append(title, actions);
  meta.append(count, date);
  card.append(cover, heading, filterDescription, meta);
  void loadJournalCover(savedJournal, cover, filterDescription, count);
  return card;
}

function createJournalPlaceholder() {
  const placeholder = document.createElement('div');
  placeholder.className = 'saved-journal-cover-placeholder';
  placeholder.textContent = 'No cover image';
  return placeholder;
}

async function loadJournalCover(savedJournal, cover, filterDescription, countElement) {
  if (!hasSavedJournalFilter(savedJournal)) return;
  try {
    let filter = savedJournal.filter;
    if (typeof filter === 'string') filter = JSON.parse(filter);
    const pageSize = 100;
    let offset = 0;
    let count = 0;
    let imagePath = '';
    const matchingEntries = [];

    while (true) {
      const query = new URLSearchParams(filter);
      query.set('limit', String(pageSize));
      query.set('offset', String(offset));
      const result = await requestJson(`/api/entries?${query.toString()}`);
      const entries = Array.isArray(result.entries) ? result.entries : [];
      matchingEntries.push(...entries);
      count = Number(result.total ?? count);
      if (entries.length === 0 || offset + entries.length >= count) break;
      offset += entries.length;
    }

    matchingEntries.sort((left, right) => {
      if (left.entry_date !== right.entry_date) return left.entry_date.localeCompare(right.entry_date);
      if ((left.created_at || '') !== (right.created_at || '')) {
        return (left.created_at || '').localeCompare(right.created_at || '');
      }
      return Number(left.id) - Number(right.id);
    });
    const entryWithImage = matchingEntries.find((entry) => entry.cover_thumbnail_path || entry.cover_photo_path);
    imagePath = entryWithImage?.cover_thumbnail_path || entryWithImage?.cover_photo_path || '';

    const countLabel = `${count} ${count === 1 ? 'Log' : 'Logs'}`;
    countElement.textContent = countLabel;
    if (!imagePath) return;

    const image = document.createElement('img');
    image.className = 'saved-journal-cover-image';
    image.src = imagePath;
    image.alt = '';
    image.loading = 'lazy';
    cover.replaceChildren(image);
  } catch {
    // Keep the Journal placeholder when a cover is unavailable.
  }
}

async function loadSavedJournals() {
  statusElement.classList.remove('error');
  statusElement.textContent = 'Loading Journals...';
  const result = await requestJson('/api/saved-journals');
  loadedSavedJournals = Array.isArray(result.savedJournals) ? result.savedJournals : [];

  if (loadedSavedJournals.length === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'saved-journals-empty';
    emptyMessage.textContent = 'No Journals yet. Save the current filter as a Preset to see it here.';
    tableBody.replaceChildren(emptyMessage);
  } else {
    const pinnedJournals = loadedSavedJournals.filter((journal) => journal.pin === true);
    const unpinnedJournals = loadedSavedJournals.filter((journal) => journal.pin !== true);
    const cards = pinnedJournals.map(renderSavedJournal);
    if (pinnedJournals.length > 0 && unpinnedJournals.length > 0) {
      const divider = document.createElement('hr');
      divider.className = 'saved-journal-divider';
      cards.push(divider);
    }
    cards.push(...unpinnedJournals.map(renderSavedJournal));
    tableBody.replaceChildren(...cards);
  }

  statusElement.textContent = `${loadedSavedJournals.length} Journal${loadedSavedJournals.length === 1 ? '' : 's'}`;
}

function openSavedJournal(savedId) {
  const savedJournal = loadedSavedJournals.find((item) => String(item.id) === savedId);
  if (!savedJournal) return;

  const journalWindow = window.open(`/pages/apps/journal.html?journal_id=${encodeURIComponent(savedJournal.id)}`, '_blank');
  if (!journalWindow) {
    statusElement.textContent = 'Unable to open Journal. Allow pop-ups and try again.';
    statusElement.classList.add('error');
    return;
  }
  journalWindow.opener = null;
}

async function handleTableClick(event) {
  const pinButton = event.target.closest('[data-pin-saved-journal]');
  if (pinButton) {
    const savedId = pinButton.dataset.pinSavedJournal;
    const savedJournal = loadedSavedJournals.find((item) => String(item.id) === savedId);
    if (!savedJournal) return;
    try {
      await requestJson(`/api/saved-journals/${encodeURIComponent(savedId)}/pin`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: savedJournal.pin !== true }),
      });
      await loadSavedJournals();
    } catch (error) {
      statusElement.textContent = error instanceof Error ? error.message : String(error);
      statusElement.classList.add('error');
    }
    return;
  }
  const deleteButton = event.target.closest('[data-delete-saved-journal]');
  if (!deleteButton) {
    const card = event.target.closest('[data-open-saved-journal]');
    if (card && !event.target.closest('button')) {
      openSavedJournal(card.dataset.openSavedJournal);
    }
    return;
  }

  const savedId = deleteButton.dataset.deleteSavedJournal;
  if (!window.confirm('Delete this Journal Preset?')) return;

  try {
    await requestJson(`/api/saved-journals/${encodeURIComponent(savedId)}`, { method: 'DELETE' });
    await loadSavedJournals();
  } catch (error) {
    statusElement.textContent = error instanceof Error ? error.message : String(error);
    statusElement.classList.add('error');
  }
}

tableBody.addEventListener('click', handleTableClick);
tableBody.addEventListener('keydown', (event) => {
  const card = event.target.closest('[data-open-saved-journal]');
  if (!card || event.target.closest('button') || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  openSavedJournal(card.dataset.openSavedJournal);
});
void loadSavedJournals().catch((error) => {
  statusElement.textContent = error instanceof Error ? error.message : String(error);
  statusElement.classList.add('error');
});
