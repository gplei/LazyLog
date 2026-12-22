import { parseRichTextSegments, renderRichTextHtml } from './appCommon/richText.js';
import { formatEntryDate, formatShortDate } from './appCommon/date.js';
import { downloadEntriesAsZip } from './appCommon/zipExport.js';

const statusElement = document.querySelector('#journal-status');
const filterDescriptionElement = document.querySelector('#journal-filter-description');
const tableOfContentsElement = document.querySelector('#journal-toc');
const journalElement = document.querySelector('#journal-entries');
const titleInput = document.querySelector('#journal-title');
const dateInput = document.querySelector('#journal-date');
const printButton = document.querySelector('#journal-print');
const exportButton = document.querySelector('#journal-export');
const saveButton = document.querySelector('#journal-save');
let loadedSavedJournal = null;
let activeFilters = null;
let activeTagNames = [];
let showLocation = false;
let renderedEntries = [];

const pageSize = 100;
const detailBatchSize = 8;
const printImageBatchSize = 12;
const filterKeys = [
  'id',
  'tag_id',
  'description',
  'trash',
  'start_date',
  'end_date',
  'month_day',
  'date',
  'month',
  'pin',
  'untagged',
];

function syncJournalImageGroupOrientation(imageGroup) {
  const images = Array.from(imageGroup.querySelectorAll('img'));
  const update = () => {
    const hasLandscapeImage = images.some((image) => (
      image.naturalWidth > image.naturalHeight && image.naturalWidth > 0
    ));
    imageGroup.classList.toggle('journal-entry-image-group-landscape-frame', hasLandscapeImage);
  };
  images.forEach((image) => {
    if (image.complete) update();
    else image.addEventListener('load', update, { once: true });
  });
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Unable to load Journal Logs');
  }

  return data;
}

async function loadSavedJournal() {
  const journalId = new URLSearchParams(window.location.search).get('journal_id');
  if (!journalId) return;

  const result = await requestJson(`/api/saved-journals/${encodeURIComponent(journalId)}`);
  loadedSavedJournal = result.savedJournal;
  const rawFilters = typeof loadedSavedJournal.filter === 'string'
    ? JSON.parse(loadedSavedJournal.filter)
    : loadedSavedJournal.filter;
  activeFilters = Object.fromEntries(
    filterKeys
      .filter((key) => typeof rawFilters?.[key] === 'string' && rawFilters[key].trim())
      .map((key) => [key, rawFilters[key].trim()]),
  );
  await loadActiveTagNames();
}

async function loadActiveTagNames() {
  activeTagNames = [];
  const filters = activeFilters ? new URLSearchParams(activeFilters) : getFilters();
  const tagIDs = filters.get('tag_id');
  if (!tagIDs) return;

  try {
    const data = await requestJson(`/api/tags?include_ids=1&ids=${encodeURIComponent(tagIDs)}`);
    const namesByID = new Map((data.tags || []).map((tag) => [String(tag.id), tag.name]));
    activeTagNames = tagIDs
      .split(',')
      .map((id) => namesByID.get(id.trim()))
      .filter(Boolean);
  } catch {
    activeTagNames = [];
  }
}

async function saveCurrentFilter() {
  const title = titleInput.value.trim();
  if (!title) {
    statusElement.textContent = 'Enter a title before saving.';
    statusElement.classList.add('error');
    titleInput.focus();
    return;
  }

  saveButton.disabled = true;
  statusElement.classList.remove('error');
  statusElement.textContent = 'Saving filter...';

  try {
    const data = await requestJson('/api/saved-journals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, filters: Object.fromEntries(getFilters()) }),
    });
    const query = new URLSearchParams(window.location.search);
    query.set('journal_id', String(data.savedJournal.id));
    window.history.replaceState(null, '', `${window.location.pathname}?${query.toString()}`);
    loadedSavedJournal = data.savedJournal;
    activeFilters = data.savedJournal.filter;
    dateInput.value = data.savedJournal.date;
    dateInput.disabled = false;
    statusElement.textContent = `${data.created ? 'Saved' : 'Updated'} Journal Preset "${data.savedJournal.title}".`;
  } catch (error) {
    statusElement.textContent = error instanceof Error ? error.message : String(error);
    statusElement.classList.add('error');
  } finally {
    saveButton.disabled = false;
  }
}

async function updateSavedJournalDate() {
  const query = new URLSearchParams(window.location.search);
  const journalId = query.get('journal_id');
  if (!journalId || !dateInput.value) return;

  dateInput.disabled = true;
  try {
    await requestJson(`/api/saved-journals/${encodeURIComponent(journalId)}/date`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: dateInput.value }),
    });
    query.set('journal_date', dateInput.value);
    window.history.replaceState(null, '', `${window.location.pathname}?${query.toString()}`);
    statusElement.textContent = 'Journal date saved.';
  } catch (error) {
    statusElement.textContent = error instanceof Error ? error.message : String(error);
    statusElement.classList.add('error');
  } finally {
    dateInput.disabled = false;
  }
}

function getFilters() {
  if (activeFilters) {
    return new URLSearchParams(activeFilters);
  }

  const query = new URLSearchParams(window.location.search);
  const filters = new URLSearchParams();
  filterKeys.forEach((key) => {
    if (query.has(key)) filters.set(key, query.get(key));
  });
  return filters;
}

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function renderFilterDescription(entryCount) {
  const filters = getFilters();
  const parts = [];
  const startDate = filters.get('start_date');
  const endDate = filters.get('end_date');

  if (startDate || endDate) {
    parts.push(`date range ${formatShortDate(startDate) || 'Any'} to ${formatShortDate(endDate) || 'Any'}`);
  } else if (filters.has('month_day')) {
    parts.push(`history of date ${filters.get('month_day')}`);
  } else if (filters.has('date')) {
    parts.push(`date ${filters.get('date')}`);
  } else if (filters.has('month')) {
    parts.push(`month ${filters.get('month')}`);
  }

  if (filters.has('tag_id')) parts.push(`tag ${activeTagNames.join(', ') || filters.get('tag_id')}`);
  if (filters.has('id')) parts.push(`Log ID ${filters.get('id')}`);
  if (filters.has('description')) parts.push(`description containing ${filters.get('description')}`);
  if (filters.has('trash')) parts.push('trash');
  if (filters.has('pin')) parts.push('pinned');
  if (filters.has('untagged')) parts.push('untagged');

  const entryLabel = `${entryCount} ${entryCount === 1 ? 'Log' : 'Logs'}`;
  filterDescriptionElement.textContent = parts.length > 0
    ? `${entryLabel} filtered by - ${parts.join(' · ')}`
    : entryLabel;
}

function generateJournalTitle() {
  const filters = getFilters();
  const parts = [];
  const startDate = filters.get('start_date');
  const endDate = filters.get('end_date');

  if (startDate || endDate) {
    parts.push(`Date range ${formatShortDate(startDate) || 'Any'} to ${formatShortDate(endDate) || 'Any'}`);
  }

  if (filters.has('month_day')) parts.push(`History of ${filters.get('month_day')}`);
  if (filters.has('date')) parts.push(`Date ${filters.get('date')}`);
  if (filters.has('month')) parts.push(`Month ${filters.get('month')}`);
  if (filters.has('tag_id')) parts.push(`Tags ${activeTagNames.join(', ') || filters.get('tag_id')}`);
  if (filters.has('description')) parts.push(`Description: ${filters.get('description')}`);
  if (filters.has('id')) parts.push(`Log ${filters.get('id')}`);
  if (filters.has('pin')) parts.push('Pinned Logs');
  if (filters.has('untagged')) parts.push('Untagged Logs');
  if (filters.has('trash')) parts.push('Trash');

  return parts.length > 0 ? parts.join(' · ') : 'Journal';
}

async function loadMatchingEntries() {
  const filters = getFilters();
  if (filters.size === 0) return [];
  const entries = [];
  let offset = 0;

  while (true) {
    const query = new URLSearchParams(filters);
    query.set('limit', String(pageSize));
    query.set('offset', String(offset));
    const result = await requestJson(`/api/entries?${query.toString()}`);
    const page = Array.isArray(result.entries) ? result.entries : [];
    entries.push(...page);
    offset += page.length;
    statusElement.textContent = `Loading Logs... ${entries.length}`;

    if (page.length < pageSize || entries.length >= Number(result.total ?? 0)) {
      return entries;
    }
  }
}

async function loadEntryDetails(entries) {
  const detailedEntries = [];

  for (let index = 0; index < entries.length; index += detailBatchSize) {
    const batch = entries.slice(index, index + detailBatchSize);
    const results = await Promise.all(
      batch.map((entry) => requestJson(`/api/entries/${encodeURIComponent(entry.id)}`)),
    );
    detailedEntries.push(...results.map((result) => result.entry));
    statusElement.textContent = `Loading Journal... ${detailedEntries.length} of ${entries.length}`;
  }

  return detailedEntries;
}

function journalDateAnchorId(date) {
  return `journal-date-${date}`;
}

function renderTableOfContents(entries) {
  const datesByMonth = new Map();
  entries.forEach((entry) => {
    const month = entry.entry_date.slice(0, 7);
    if (!datesByMonth.has(month)) datesByMonth.set(month, new Set());
    datesByMonth.get(month).add(entry.entry_date);
  });

  const dateCount = Array.from(datesByMonth.values()).reduce((count, dates) => count + dates.size, 0);
  tableOfContentsElement.hidden = dateCount < 2;
  if (dateCount < 2) {
    tableOfContentsElement.replaceChildren();
    return;
  }

  const details = document.createElement('details');
  details.className = 'journal-toc-details';
  const summary = document.createElement('summary');
  summary.textContent = `Jump to date (${dateCount})`;
  details.append(summary);

  const monthList = document.createElement('div');
  monthList.className = 'journal-toc-month-list';
  datesByMonth.forEach((dates, month) => {
    const section = document.createElement('section');
    section.className = 'journal-toc-month';
    const heading = document.createElement('h3');
    heading.textContent = month;
    section.append(heading);

    const list = document.createElement('ul');
    dates.forEach((date) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = `#${journalDateAnchorId(date)}`;
      link.textContent = formatEntryDate(date);
      item.append(link);
      list.append(item);
    });
    section.append(list);
    monthList.append(section);
  });

  details.append(monthList);
  tableOfContentsElement.replaceChildren(details);
}

function updateJournalContentHeader() {
  const title = journalElement.querySelector('#journal-content-title');
  const date = journalElement.querySelector('#journal-content-date');
  if (title) title.textContent = titleInput.value.trim() || generateJournalTitle();
  if (date) {
    date.textContent = dateInput.value ? formatEntryDate(dateInput.value) : '';
    date.hidden = !dateInput.value;
  }
}

function createJournalContentHeader() {
  const header = document.createElement('header');
  header.className = 'journal-content-header';

  const title = document.createElement('h1');
  title.id = 'journal-content-title';
  header.append(title);

  const date = document.createElement('time');
  date.id = 'journal-content-date';
  date.className = 'journal-content-date';
  header.append(date);
  return header;
}

function renderEntry(entry, addDateAnchor) {
  const article = document.createElement('article');
  article.className = 'journal-entry';
  article.dataset.entryId = String(entry.id);
  article.tabIndex = 0;
  article.setAttribute('aria-label', `Open Log from ${formatEntryDate(entry.entry_date)}`);
  if (addDateAnchor) article.id = journalDateAnchorId(entry.entry_date);

  const date = document.createElement('time');
  date.className = 'journal-entry-date';
  date.dateTime = entry.entry_date;
  date.textContent = formatEntryDate(entry.entry_date);
  article.append(date);

  if (showLocation && entry.latitude != null && entry.longitude != null) {
    const latitude = Number(entry.latitude);
    const longitude = Number(entry.longitude);
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      const location = document.createElement('div');
      location.className = 'journal-entry-location muted';

      const label = document.createElement('span');
      label.textContent = 'Location: ';
      location.append(label);

      const locationName = typeof entry.location_name === 'string' ? entry.location_name.trim() : '';
      if (locationName) {
        const name = document.createElement('span');
        name.textContent = locationName;
        location.append(name, document.createTextNode(' · '));
      }

      const coordinates = document.createElement('a');
      coordinates.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
      coordinates.target = '_blank';
      coordinates.rel = 'noopener noreferrer';
      coordinates.textContent = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
      location.append(coordinates);
      article.append(location);
    }
  }

  const photos = Array.isArray(entry.photos) ? entry.photos : [];
  const text = document.createElement('div');
  text.className = 'journal-entry-text rich-text-rendered';
  const segments = parseRichTextSegments(entry.raw_text, photos);
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (segment.type === 'text') {
      const textPart = document.createElement('div');
      textPart.innerHTML = renderRichTextHtml(segment.text);
      text.append(textPart);
      continue;
    }

    const imageSegments = [];
    const isUnreferencedGroup = Boolean(segments[index]?.unreferenced);
    while (
      segments[index]?.type === 'image'
      && Boolean(segments[index]?.unreferenced) === isUnreferencedGroup
    ) {
      imageSegments.push(segments[index]);
      index += 1;
    }
    index -= 1;

    const imageGroup = document.createElement('div');
    const imageCountClass = imageSegments.length === 1
      ? 'single'
      : imageSegments.length === 2 ? 'pair'
        : imageSegments.length === 4 ? 'quad' : 'grid';
    if (isUnreferencedGroup) {
      const label = document.createElement('div');
      label.className = 'journal-entry-unreferenced-label';
      label.textContent = 'more images';
      text.append(label);
    }
    imageGroup.className = `journal-entry-image-group journal-entry-image-group-${imageCountClass}`;
    if (isUnreferencedGroup) imageGroup.classList.add('journal-entry-unreferenced-images');
    imageSegments.forEach((imageSegment) => {
      const photo = photos[imageSegment.photoIndex];
      const link = document.createElement('a');
      link.className = 'journal-entry-image-link';
      link.href = photo.file_path;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.title = 'Open full-size image';

      const image = document.createElement('img');
      image.className = 'journal-entry-inline-image';
      image.src = photo.file_path;
      image.dataset.thumbnailSrc = photo.thumbnail_path || '';
      image.alt = `Image ${imageSegment.photoIndex + 1} for ${entry.entry_date}`;
      image.loading = 'lazy';
      image.decoding = 'async';
      link.append(image);
      imageGroup.append(link);
    });
    syncJournalImageGroupOrientation(imageGroup);
    text.append(imageGroup);
  }
  article.append(text);

  return article;
}

function renderJournal(entries) {
  const sortedEntries = [...entries].sort((left, right) => left.entry_date.localeCompare(right.entry_date));
  renderedEntries = sortedEntries;
  renderTableOfContents(sortedEntries);
  journalElement.replaceChildren(createJournalContentHeader());
  updateJournalContentHeader();
  if (sortedEntries.length === 0) {
    const emptyMessage = document.createElement('p');
    emptyMessage.className = 'journal-empty';
    emptyMessage.textContent = 'No Logs match the current filters.';
    journalElement.append(emptyMessage);
    statusElement.textContent = '';
    return;
  }

  const fragment = document.createDocumentFragment();
  const seenDates = new Set();
  sortedEntries.forEach((entry) => {
    const addDateAnchor = !seenDates.has(entry.entry_date);
    seenDates.add(entry.entry_date);
    fragment.append(renderEntry(entry, addDateAnchor));
  });
  journalElement.append(fragment);
  statusElement.textContent = '';
}

function waitForJournalImage(image, source) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      image.removeEventListener('load', onLoad);
      image.removeEventListener('error', onError);
      if (error) reject(error);
      else resolve();
    };
    const onLoad = () => {
      if (image.naturalWidth === 0) {
        finish(new Error(`Unable to load journal image "${image.alt}".`));
        return;
      }
      finish();
    };
    const onError = () => finish(new Error(`Unable to load journal image "${image.alt}".`));

    image.loading = 'eager';
    image.addEventListener('load', onLoad);
    image.addEventListener('error', onError);
    image.src = source;
    if (image.complete) onLoad();
  });
}

async function loadJournalImageForPdf(image) {
  const originalSource = image.src;
  if (!image.dataset.thumbnailSrc) {
    await waitForJournalImage(image, originalSource);
    return;
  }

  try {
    await waitForJournalImage(image, image.dataset.thumbnailSrc);
  } catch {
    await waitForJournalImage(image, originalSource);
  }
}

async function saveJournalAsPdf() {
  printButton.disabled = true;
  statusElement.classList.remove('error');
  const imageStates = Array.from(journalElement.querySelectorAll('img'), (image) => ({
    image,
    source: image.src,
    loading: image.loading,
  }));

  try {
    for (let index = 0; index < imageStates.length; index += printImageBatchSize) {
      const batch = imageStates.slice(index, index + printImageBatchSize);
      statusElement.textContent = `Preparing PDF images... ${Math.min(index + batch.length, imageStates.length)} of ${imageStates.length}`;
      await Promise.all(batch.map(({ image }) => loadJournalImageForPdf(image)));
    }
    window.print();
  } catch (error) {
    statusElement.textContent = error instanceof Error ? error.message : String(error);
    statusElement.classList.add('error');
  } finally {
    imageStates.forEach(({ image, source, loading }) => {
      image.loading = loading;
      if (image.src !== source) image.src = source;
    });
    printButton.disabled = false;
    if (!statusElement.classList.contains('error')) statusElement.textContent = '';
  }
}

async function exportJournalAsZip() {
  exportButton.disabled = true;
  statusElement.classList.remove('error');
  try {
    await downloadEntriesAsZip(
      renderedEntries,
      'lazylog-journal.zip',
      (completed, total) => { statusElement.textContent = `Creating ZIP... ${completed} of ${total}`; },
    );
    statusElement.textContent = `Exported ${renderedEntries.length} ${renderedEntries.length === 1 ? 'Log' : 'Logs'}.`;
  } catch (error) {
    statusElement.textContent = error instanceof Error ? error.message : String(error);
    statusElement.classList.add('error');
  } finally {
    exportButton.disabled = false;
  }
}

function openJournalEntry(entryId) {
  if (typeof window.lazyLogOpenEntry !== 'function') {
    statusElement.textContent = 'Unable to open Log details.';
    statusElement.classList.add('error');
    return;
  }
  void window.lazyLogOpenEntry(entryId);
}

async function initializeJournal() {
  saveButton.addEventListener('click', saveCurrentFilter);
  printButton.addEventListener('click', saveJournalAsPdf);
  exportButton.addEventListener('click', exportJournalAsZip);
  journalElement.addEventListener('click', (event) => {
    if (event.target.closest('a')) return;
    const entry = event.target.closest('[data-entry-id]');
    if (entry) openJournalEntry(Number(entry.dataset.entryId));
  });
  journalElement.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.target.closest('a')) return;
    const entry = event.target.closest('[data-entry-id]');
    if (!entry) return;
    event.preventDefault();
    openJournalEntry(Number(entry.dataset.entryId));
  });
  titleInput.addEventListener('input', updateJournalContentHeader);
  dateInput.addEventListener('change', () => {
    updateJournalContentHeader();
    void updateSavedJournalDate();
  });
  try {
    try {
      const settings = await requestJson('/api/tool/module-settings');
      showLocation = settings.showLocation === true;
    } catch {
      showLocation = false;
    }
    await loadSavedJournal();
    if (!loadedSavedJournal) await loadActiveTagNames();
    dateInput.value = loadedSavedJournal?.date || formatLocalDate(new Date());
    dateInput.disabled = !loadedSavedJournal;
    titleInput.value = loadedSavedJournal?.title?.trim() || generateJournalTitle();
    if (getFilters().size === 0) {
      statusElement.textContent = 'No filter is applied. Choose a filter before opening a Journal.';
      statusElement.classList.add('error');
      filterDescriptionElement.textContent = 'No filter.';
      const warning = document.createElement('div');
      warning.className = 'journal-filter-warning';
      warning.textContent = 'No filter is applied. Choose a filter before opening a Journal.';
      journalElement.replaceChildren(warning);
      saveButton.disabled = true;
      printButton.disabled = true;
      return;
    }
    const entries = await loadMatchingEntries();
    const detailedEntries = await loadEntryDetails(entries);
    renderJournal(detailedEntries);
    renderFilterDescription(detailedEntries.length);
    saveButton.disabled = false;
    printButton.disabled = false;
    exportButton.disabled = false;
  } catch (error) {
    statusElement.textContent = error instanceof Error ? error.message : String(error);
    statusElement.classList.add('error');
  }
}

window.addEventListener('lazylog:module-settings-changed', (event) => {
  showLocation = event.detail?.showLocation === true;
  if (renderedEntries.length > 0) renderJournal(renderedEntries);
});

void initializeJournal();
