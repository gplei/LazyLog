import { showAlert } from './pages/apps/appCommon/appAlert.js';
import {
  parseRichTextSegments,
  renderRichTextHtml,
  renderRichTextPreviewHtml,
} from './pages/apps/appCommon/richText.js';
import { formatEntryDate, formatShortDate } from './pages/apps/appCommon/date.js';
import { importLogZip, parseFrontMatterForSave } from './pages/apps/appCommon/zipImport.js';
import { downloadEntriesAsZip } from './pages/apps/appCommon/zipExport.js';


const weekdayLabels = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const state = {
  entries: [],
  entryDates: [],
  currentEntry: null,
  currentGallery: null,
  entryFormMode: 'create',
  entryFormEntryId: null,
  entryFormDirty: false,
  entryTextLastValue: null,
  entryTextUndoHistory: [],
  entrySubmitting: false,
  entryPageSize: 20,
  entryOffset: 0,
  entryLoading: false,
  entryHasMore: true,
  entryTotal: 0,
  selectedDate: null,
  selectedMonth: null,
  historyMonthDay: null,
  idFilter: '',
  dateRangeStart: '',
  dateRangeEnd: '',
  tagFilter: '',
  tagFilterIDs: [],
  tagFilterEntryCount: null,
  tagFilterPinned: false,
  descriptionFilter: '',
  trashMode: false,
  pinFilter: false,
  untaggedFilter: false,
  groupsExpanded: window.localStorage.getItem('lazylog.groupsExpanded') === '1',
  calendarDate: new Date(),
  uploadCatalogByKey: new Map(),
  entrySelectedMediaItems: [],
  entryImageDialogItems: null,
  importQueue: [],
  importBatch: null,
  detailImagesSubmitting: false,
  showLocation: false,
  entryEditDraggedPhotoId: null,
  detailDraggedPhotoId: null,
  quickLinks: [],
  quickLinkGroupExpanded: {},
  quickLinkGroupSettingsLoaded: false,
  quickLinkGroupOrder: [],
  quickLinkGroupVisibility: {},
  editingQuickLinkIndex: null,
  editingQuickLinkGroup: '',
  draggingQuickLinkIndex: null,
  draggingQuickLinkGroup: null,
  activeQuickLinkTooltip: null,
  detailDeletingPhotoId: null,
  detailPhotoDeleteConfirmId: null,
  detailPhotoDeleteConfirmSide: 'left',
  detailPhotoOrderSaving: false,
  detailTagSavePromise: null,
  tagSuggestionRequestId: 0,
  bulkTagSuggestionRequestId: 0,
  entrySelectionMode: false,
  selectedEntryIDs: new Set(),
  bulkTagMode: 'add',
};

const elements = {
  activeFilter: document.querySelector('#active-filter'),
  calendarDays: document.querySelector('#calendar-days'),
  calendarMonth: document.querySelector('#calendar-month'),
  calendarPanel: document.querySelector('#calendar-panel'),
  calendarYear: document.querySelector('#calendar-year'),
  dateRangeStart: document.querySelector('#date-range-start'),
  dateRangeEnd: document.querySelector('#date-range-end'),
  entryBackdrop: document.querySelector('#entry-backdrop'),
  entryForm: document.querySelector('#entry-form'),
  entryFormActions: document.querySelector('#entry-form-actions'),
  entryTitle: document.querySelector('#entry-modal-title'),
  entryHeaderActions: document.querySelector('#entry-header-actions'),
  entryImportNavigation: document.querySelector('#entry-import-navigation'),
  entryImportProgress: document.querySelector('#entry-import-progress'),
  entryImportPrevious: document.querySelector('#entry-import-previous'),
  entryImportNext: document.querySelector('#entry-import-next'),
  entryImportSubmitAll: document.querySelector('#entry-import-submit-all'),
  entryFieldActions: document.querySelector('#entry-field-actions'),
  entryTextLabel: document.querySelector('#entry-raw-text-label'),
  entryText: document.querySelector('#entry-raw-text'),
  entryFormattingToolbar: document.querySelector('#entry-formatting-toolbar'),
  entryInsertImageHolder: document.querySelector('#entry-insert-image-holder'),
  entryEditImages: document.querySelector('#entry-edit-images'),
  entryAddImages: document.querySelector('#entry-add-images'),
  entryTagsField: document.querySelector('#entry-tags-field'),
  entryDateInput: document.querySelector('#entry-date'),
  entryTagInput: document.querySelector('#entry-tags'),
  entryTagSuggestions: document.querySelector('#entry-tag-suggestions'),
  entryEditTagsReadonly: document.querySelector('#entry-edit-tags-readonly'),
  imageBackdrop: document.querySelector('#image-backdrop'),
  imageCancel: document.querySelector('#image-cancel'),
  imagePick: document.querySelector('#image-pick'),
  imageUpload: document.querySelector('#image-upload'),
  imageUploadStatus: document.querySelector('#image-upload-status'),
  imageAdd: document.querySelector('#image-add'),
  favoritePhotoPicker: document.querySelector('#favorite-photo-picker'),
  favoritePhotoOptions: document.querySelector('#favorite-photo-options'),
  entryMediaFiles: document.querySelector('#entry-media-files'),
  entryMediaItems: document.querySelector('#entry-media-items'),
  entryPhotoSelection: document.querySelector('#entry-photo-selection'),
  entrySubmit: document.querySelector('#entry-submit'),
  closeEntry: document.querySelector('#close-entry'),
  accountGroups: document.querySelector('#account-groups'),
  accountGroupsPanel: document.querySelector('#account-groups-panel'),
  quickLinkBackdrop: document.querySelector('#quick-link-backdrop'),
  quickLinkDialogTitle: document.querySelector('#quick-link-dialog-title'),
  quickLinkForm: document.querySelector('#quick-link-form'),
  quickLinkName: document.querySelector('#quick-link-name'),
  quickLinkUrl: document.querySelector('#quick-link-url'),
  quickLinkTip: document.querySelector('#quick-link-tip'),
  quickLinkGroup: document.querySelector('#quick-link-group'),
  quickLinkNewGroup: document.querySelector('#quick-link-new-group'),
  deleteQuickLink: document.querySelector('#delete-quick-link'),
  closeQuickLink: document.querySelector('#close-quick-link'),
  toggleAccountGroups: document.querySelector('#toggle-account-groups'),
  detailBackdrop: document.querySelector('#detail-backdrop'),
  detailContent: document.querySelector('#detail-content'),
  detailDateInput: document.querySelector('#detail-date-input'),
  detailTags: document.querySelector('#detail-tags'),
  detailAddImages: document.querySelector('#detail-add-images'),
  editDetailEntry: document.querySelector('#edit-detail-entry'),
  galleryBackdrop: document.querySelector('#gallery-backdrop'),
  galleryCounter: document.querySelector('#gallery-counter'),
  galleryDate: document.querySelector('#gallery-date'),
  galleryImage: document.querySelector('#gallery-image'),
  galleryNext: document.querySelector('#gallery-next'),
  galleryNextImage: document.querySelector('#gallery-next-image'),
  galleryPrev: document.querySelector('#gallery-prev'),
  galleryPrevImage: document.querySelector('#gallery-prev-image'),
  galleryThumbs: document.querySelector('#gallery-thumbs'),
  galleryTitle: document.querySelector('#gallery-title'),
  closeGallery: document.querySelector('#close-gallery'),
  entries: document.querySelector('#entries'),
  entriesSentinel: document.querySelector('#entries-sentinel'),
  entriesSelectionControls: document.querySelector('#entries-selection-controls'),
  newEntryInline: document.querySelector('#new-entry-inline'),
  newEntryText: document.querySelector('#new-entry-text'),
  newEntrySave: document.querySelector('#new-entry-save'),
  newEntryCancel: document.querySelector('#new-entry-cancel'),
  toggleEntrySelection: document.querySelector('#toggle-entry-selection'),
  bulkEntryActions: document.querySelector('#bulk-entry-actions'),
  bulkSelectionCount: document.querySelector('#bulk-selection-count'),
  bulkSelectAll: document.querySelector('#bulk-select-all'),
  bulkTagHint: document.querySelector('#bulk-tag-hint'),
  bulkTagEditor: document.querySelector('#bulk-tag-editor'),
  bulkTagModes: document.querySelectorAll('input[name="bulk-tag-mode"]'),
  bulkTrashSelected: document.querySelector('#bulk-trash-selected'),
  cancelEntrySelection: document.querySelector('#cancel-entry-selection'),
  bulkTagInput: document.querySelector('#bulk-tag-input'),
  bulkTagSuggestions: document.querySelector('#bulk-tag-suggestions'),
  nextMonth: document.querySelector('#next-month'),
  previousMonth: document.querySelector('#previous-month'),
  status: document.querySelector('#status'),
  tagFilter: document.querySelector('#tag-filter'),
  tagSuggestions: document.querySelector('#tag-suggestions'),
  renameTag: document.querySelector('#rename-tag'),
  deleteTag: document.querySelector('#delete-tag'),
  tagEditBackdrop: document.querySelector('#tag-edit-backdrop'),
  closeTagEdit: document.querySelector('#close-tag-edit'),
  tagEditSave: document.querySelector('#tag-edit-save'),
  tagEditForm: document.querySelector('#tag-edit-form'),
  tagEditName: document.querySelector('#tag-edit-name'),
  tagEditPinned: document.querySelector('#tag-edit-pinned'),
  tagEditPinIcon: document.querySelector('#tag-edit-pin-icon'),
  togglePinFilter: document.querySelector('#toggle-pin-filter'),
  toggleUntaggedFilter: document.querySelector('#toggle-untagged-filter'),
  toggleTrash: document.querySelector('#toggle-trash'),
  moreMenu: document.querySelector('#entry-more-menu'),
  trashControlPanel: document.querySelector('#trash-control-panel'),
  exitTrash: document.querySelector('#exit-trash'),
  openJournal: document.querySelector('#open-journal'),
  importLog: document.querySelector('#import-log'),
  importLogFile: document.querySelector('#import-log-file'),
  exportLogs: document.querySelector('#export-logs'),
  newEntry: document.querySelector('#new-entry'),
  emptyTrash: document.querySelector('#empty-trash'),
  toggleCalendar: document.querySelector('#toggle-calendar'),
};

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatMonth(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function parseMonth(value) {
  if (!value) return null;
  const [year, month] = value.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  if (month < 1 || month > 12) return null;
  return new Date(year, month - 1, 1);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle('error', isError);
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const responseText = await response.text();
  let data = {};
  if (responseText.trim()) {
    try {
      data = JSON.parse(responseText);
    } catch {
      if (response.ok) return {};
      throw new Error('Request failed');
    }
  }

  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }

  return data;
}

function buildEntryUrl() {
  const params = new URLSearchParams();

  if (state.tagFilterIDs.length > 0) params.set('tag_id', state.tagFilterIDs.join(','));
  else if (state.tagFilter) params.set('tag', state.tagFilter);
  if (state.idFilter) params.set('id', state.idFilter);
  if (state.descriptionFilter) params.set('description', state.descriptionFilter);
  if (state.trashMode) params.set('trash', '1');
  if (state.dateRangeStart) params.set('start_date', state.dateRangeStart);
  if (state.dateRangeEnd) params.set('end_date', state.dateRangeEnd);
  if (!state.dateRangeStart && !state.dateRangeEnd) {
    if (state.historyMonthDay) params.set('month_day', state.historyMonthDay);
    else if (state.selectedDate) params.set('date', state.selectedDate);
    else if (state.selectedMonth) params.set('month', state.selectedMonth);
  }
  if (state.pinFilter) params.set('pin', '1');
  if (state.untaggedFilter) params.set('untagged', '1');

  return `/api/entries${params.toString() ? `?${params.toString()}` : ''}`;
}

function hasJournalFilter() {
  const filteredUrl = new URL(buildEntryUrl(), window.location.origin);
  return filteredUrl.searchParams.size > 0;
}

function syncOpenJournalButton() {
  const enabled = hasJournalFilter();
  elements.openJournal.disabled = false;
  elements.openJournal.title = enabled ? 'View Journal' : 'Choose a filter before viewing a Journal';
  elements.openJournal.setAttribute('aria-disabled', 'false');
}

function openFilteredJournal() {
  const filteredUrl = new URL(buildEntryUrl(), window.location.origin);
  if (!hasJournalFilter()) {
    setStatus('No filter is applied. Choose a filter before opening a Journal.', true);
    renderActiveFilter();
    return;
  }

  const filters = filteredUrl.search;
  const journalWindow = window.open(`/pages/apps/journal.html${filters}`, '_blank');
  if (!journalWindow) {
    setStatus('Unable to open Journal. Allow pop-ups and try again.', true);
    return;
  }
  journalWindow.opener = null;
}

function renderTags(tags, asButtons = false) {
  if (!tags || tags.length === 0) return '';

  const tagMarkup = tags
    .map((tag) => {
      const name = typeof tag === 'string' ? tag : tag.name;
      const safeName = escapeHtml(name);
      return asButtons
        ? `<button class="tag" type="button" data-tag="${safeName}">${safeName}</button>`
        : `<span class="tag">${safeName}</span>`;
    })
    .join('');

  return `<div class="tags">${tagMarkup}</div>`;
}

function renderEntryEditImages() {
  if (state.entryFormMode === 'edit') {
    const photos = Array.isArray(state.currentEntry?.photos) ? state.currentEntry.photos : [];
    if (photos.length === 0) {
      elements.entryEditImages.hidden = true;
      elements.entryEditImages.innerHTML = '';
      return;
    }
    elements.entryEditImages.innerHTML = `
      <div class="entry-edit-images-title">Images</div>
      <div class="detail-photo-order-grid detail-photo-order-grid-detail entry-readonly-photo-grid">
        ${renderDetailPhotoCards(photos, { interactive: false, showNumbers: true, draggable: false, showDelete: false })}
      </div>
    `;
    elements.entryEditImages.hidden = false;
    return;
  }
  if (state.entryFormMode === 'create') {
    const items = state.entrySelectedMediaItems;
    elements.entryEditImages.innerHTML = `
      <div class="entry-edit-images-title">Attachments</div>
      ${items.length > 0
        ? `<div class="selected-photo-grid entry-inline-photo-grid">${items.map((item, index) => `
            <article class="selected-photo-card" data-selection-index="${index}">
              <img class="selected-photo-thumb" src="${escapeHtml(item.previewUrl || item.filePath)}" alt="${escapeHtml(item.label || `Image ${index + 1}`)}">
              <span class="entry-inline-photo-number">${index + 1}</span>
              <button class="selected-photo-remove" type="button" data-inline-remove-selection-index="${index}" aria-label="Remove image ${index + 1}">×</button>
            </article>
          `).join('')}</div>`
        : '<div class="entry-empty-photo-strip"><span>No images attached</span><small>Use Add images to attach photos</small></div>'}
    `;
    elements.entryEditImages.hidden = false;
    return;
  }

  const entry = state.currentEntry;
  const photos = Array.isArray(entry?.photos) ? entry.photos : [];
  if (photos.length === 0) {
    elements.entryEditImages.hidden = true;
    elements.entryEditImages.innerHTML = '';
    return;
  }

  elements.entryEditImages.innerHTML = `
    <div class="entry-edit-images-title">Images</div>
    <div class="detail-photo-order-grid detail-photo-order-grid-detail entry-readonly-photo-grid">${renderDetailPhotoCards(photos, { interactive: false, showNumbers: true, draggable: false, showDelete: false })}</div>
  `;
  elements.entryEditImages.hidden = false;
}

function previewImageAttributes(fullPath, thumbnailPath) {
  const safeFullPath = escapeHtml(fullPath);
  const safeThumbnailPath = escapeHtml(thumbnailPath || fullPath);
  return thumbnailPath && thumbnailPath !== fullPath
    ? `src="${safeThumbnailPath}" data-full-image-src="${safeFullPath}"`
    : `src="${safeFullPath}"`;
}

function renderPhotoTiles(photos) {
  return photos
    .map(
      (photo, index) => `
        <button class="photo-frame" type="button" data-photo-index="${index}">
          <img ${previewImageAttributes(photo.file_path, photo.thumbnail_path)} alt="" loading="lazy" decoding="async">
        </button>
      `,
    )
    .join('');
}

function buildAccountGroups(accounts) {
  const groups = [];
  let currentGroup = null;

  accounts.forEach((item, index) => {
    if (item.name === '--') {
      currentGroup = {
        name: item.groupName || 'Other',
        label: item.groupName || '',
        items: [],
      };
      groups.push(currentGroup);
      return;
    }

    if (!currentGroup) {
      currentGroup = { name: 'Other', label: '', items: [] };
      groups.push(currentGroup);
    }

    if (!item.groupName && currentGroup.name !== 'Other') {
      currentGroup = groups.find((group) => group.name === 'Other');
      if (!currentGroup) {
        currentGroup = { name: 'Other', label: '', items: [] };
        groups.push(currentGroup);
      }
    }

    currentGroup.items.push({ ...item, _index: index, _id: item.id });
  });

  return groups;
}

function renderAccountItem(item, isTextGroup = false) {
  if (item.name === '-') {
    return '';
  }

  if (item.name === '|') {
    return '<div class="account-separator"></div>';
  }

  const href = item.url || `http://www.${item.name}.com`;
  const safeHref = escapeHtml(href);
  const safeName = escapeHtml(item.name);
  const safeTip = escapeHtml(item.tip ? `${item.name} — ${item.tip}` : item.name);
  const tooltipTip = item.tip ? `<span class="qlink-tooltip-tip">${escapeHtml(item.tip)}</span>` : '';
  const editTooltip = `<div class="qlink-tooltip" role="tooltip"><button class="qlink-edit-button" type="button" data-edit-qlink="${item._id}" aria-label="Edit ${safeName}" title="Edit qLink">✎</button><span class="qlink-tooltip-copy"><span class="qlink-tooltip-name">${safeName}</span>${tooltipTip}</span></div>`;

  if (isTextGroup) {
    return `
      <span class="qlink-item" draggable="true" data-qlink-index="${item._index}">
        <a class="account-link text-link" draggable="false" href="${safeHref}" target="_blank" rel="noreferrer" aria-label="${safeTip}">
          <span>${safeName}</span>
        </a>
        ${editTooltip}
      </span>
    `;
  }

  const resolvedIconPath = resolveAccountIconPath(item);
  const safeImg = escapeHtml(resolvedIconPath);

  return `
    <span class="qlink-item" draggable="true" data-qlink-index="${item._index}">
      <a class="account-link" draggable="false" href="${safeHref}" target="_blank" rel="noreferrer" aria-label="${safeTip}">
        <img src="${safeImg}" draggable="false" alt="${safeName}">
      </a>
      ${editTooltip}
    </span>
  `;
}

function resolveAccountIconPath(item) {
  const itemName = String(item?.name || '').trim();

  if (itemName.toLowerCase() === 'gcalendar') {
    const dayOfMonth = new Date().getDate();
    return `/favicons/gcalendar/calendar_${dayOfMonth}.ico`;
  }

  const iconPath = String(item?.imgUrl || 'ec.ico').trim();

  if (!iconPath) {
    return '/favicons/ec.ico';
  }

  if (iconPath.startsWith('http://') || iconPath.startsWith('https://')) {
    return iconPath;
  }

  const normalizedPath = iconPath.replace(/^\/+/, '');
  const resolvedPath = normalizedPath
    .replace(/^images\/favicons\//, '')
    .replace(/^favicons\//, '')
    .replace(/^favicon\//, '')
    .replace(/^image\//, '')
    .replace(/^images\//, '');

  return `/favicons/${resolvedPath}`;
}

function renderAccountGroups(accounts) {
  const groupOrder = new Map(state.quickLinkGroupOrder.map((name, index) => [name, index]));
  const grouped = buildAccountGroups(accounts)
    .filter((group) => state.quickLinkGroupVisibility[group.name] !== false)
    .sort((left, right) => {
      const leftIndex = groupOrder.has(left.name) ? groupOrder.get(left.name) : Number.MAX_SAFE_INTEGER;
      const rightIndex = groupOrder.has(right.name) ? groupOrder.get(right.name) : Number.MAX_SAFE_INTEGER;
      if (leftIndex !== rightIndex) return leftIndex - rightIndex;
      return left.name.localeCompare(right.name);
    });
  elements.accountGroups.innerHTML = grouped
    .map((group) => {
      const isTextGroup = false;
      const isExpanded = state.quickLinkGroupSettingsLoaded
        ? state.quickLinkGroupExpanded[group.name] === true
        : state.quickLinkGroupExpanded[group.name] !== false;
      const groupHeading = group.label
        ? `
          <div class="account-group-heading" draggable="true" data-qlink-group-drag="${escapeHtml(group.name)}">
            <button class="qlink-group-toggle" type="button" data-qlink-group="${escapeHtml(group.name)}" aria-expanded="${isExpanded}" aria-label="${isExpanded ? 'Collapse' : 'Expand'} ${escapeHtml(group.label)}" title="${isExpanded ? 'Collapse' : 'Expand'} ${escapeHtml(group.label)}">${isExpanded ? '<' : '>'}</button>
            <span class="account-group-label">${escapeHtml(group.label)}</span>
            <span class="account-group-rule" aria-hidden="true"></span>
          </div>
        `
        : '';
      if (!group.label) {
        return `<div class="account-row">${group.items.map((item) => renderAccountItem(item, false)).join('')}</div>`;
      }
      return `
        <section class="account-group${isExpanded ? '' : ' collapsed'}" data-qlink-group="${escapeHtml(group.name)}" data-qlink-group-drag="${escapeHtml(group.name)}">
          ${groupHeading}
          <div class="account-row${isTextGroup ? ' account-row-text' : ''}">
            ${group.items.map((item) => renderAccountItem(item, isTextGroup)).join('')}
          </div>
        </section>
      `;
    })
    .join('');
  syncAccountGroupScroll();
}

function syncAccountGroupScroll() {
  const container = elements.accountGroups;
  if (!container) return;
  const lastGroup = container.querySelector('.account-group:last-child');
  const containerBottom = container.getBoundingClientRect().bottom;
  const contentBottom = lastGroup?.getBoundingClientRect().bottom ?? containerBottom;
  container.classList.toggle('is-scrollable', contentBottom > containerBottom + 1);
}

function positionQuickLinkTooltip(item) {
  const tooltip = state.activeQuickLinkTooltip?.item === item
    ? state.activeQuickLinkTooltip.tooltip
    : item.querySelector('.qlink-tooltip');
  if (!tooltip) return;

  tooltip.classList.add('qlink-tooltip-floating');
  const itemRect = item.getBoundingClientRect();
  const tooltipRect = tooltip.getBoundingClientRect();
  const edgePadding = 8;
  const left = Math.max(
    edgePadding,
    Math.min(itemRect.left, window.innerWidth - tooltipRect.width - edgePadding),
  );
  const belowTop = itemRect.bottom - 1;
  const top = belowTop + tooltipRect.height <= window.innerHeight - edgePadding
    ? belowTop
    : Math.max(edgePadding, itemRect.top - tooltipRect.height - 4);

  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function clearQuickLinkTooltip(item) {
  const active = state.activeQuickLinkTooltip;
  const tooltip = active?.item === item ? active.tooltip : item.querySelector('.qlink-tooltip');
  if (!tooltip) return;
  if (active?.item === item && tooltip.parentElement !== item) item.append(tooltip);
  tooltip.classList.remove('qlink-tooltip-floating');
  tooltip.style.left = '';
  tooltip.style.top = '';
  if (active?.item === item) state.activeQuickLinkTooltip = null;
}

async function moveQuickLink(draggedIndex, targetIndex = null, append = false, targetGroupName = null) {
  const order = state.quickLinks.map((_item, index) => index);
  const draggedPosition = order.indexOf(draggedIndex);
  order.splice(draggedPosition, 1);
  let targetPosition = targetIndex === null ? order.length : order.indexOf(targetIndex);
  if (targetPosition < 0) return;
  if (targetIndex === null && targetGroupName) {
    const lastGroupItem = order
      .map((index) => state.quickLinks[index])
      .map((item, position) => ({ item, position }))
      .filter(({ item }) => item.name !== '--' && (item.groupName || '') === targetGroupName)
      .pop();
    targetPosition = lastGroupItem ? lastGroupItem.position + 1 : order.length;
  } else if (append) {
    targetPosition += 1;
  }
  order.splice(targetPosition, 0, draggedIndex);

  const nextLinks = order.map((index) => ({ ...state.quickLinks[index] }));
  if (targetGroupName !== null) {
    const movedLink = nextLinks.find((item) => item.id === state.quickLinks[draggedIndex].id);
    if (movedLink) movedLink.groupName = targetGroupName || undefined;
  }
  state.quickLinks = nextLinks;
  renderAccountGroups(state.quickLinks);
  try {
    await requestJson('/api/quick-links/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order: nextLinks
          .filter((item) => item.id)
          .map((item) => ({ id: item.id, groupName: item.groupName || '' })),
      }),
    });
  } catch (error) {
    setStatus(error.message, true);
    await loadAccountGroups();
  }
}

function syncAccountGroupVisibility() {
  const isExpanded = state.groupsExpanded;
  const panel = elements.accountGroups.closest('.calendar-links-card');
  const hasLinks = elements.accountGroups.children.length > 0;
  panel?.classList.toggle('empty', !hasLinks);
  panel?.classList.toggle('collapsed', !isExpanded);
  elements.toggleAccountGroups.setAttribute('aria-expanded', String(isExpanded));
  const label = isExpanded ? 'Collapse qLinks' : 'Expand qLinks';
  elements.toggleAccountGroups.textContent = isExpanded ? '<' : '>';
  elements.toggleAccountGroups.setAttribute('aria-label', label);
  elements.toggleAccountGroups.setAttribute('title', label);
  syncAccountGroupScroll();
}

function toggleAccountGroups() {
  state.groupsExpanded = !state.groupsExpanded;
  syncAccountGroupVisibility();
  void requestJson('/api/tool/quick-link-groups', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ qLink: state.groupsExpanded }),
  }).catch((error) => setStatus(error.message, true));
}

function pinIconMarkup(pinned = false) {
  return `<svg class="entry-pin-icon${pinned ? '' : ' is-horizontal'}" aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M9 3h6l1 7 3 3v1H5v-1l3-3 1-7Z" /><path d="M12 14v7" /></svg>`;
}

function journalIconMarkup() {
  return '<svg class="entry-journal-icon" aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M2.5 5.5A2.5 2.5 0 0 1 5 3h4a3 3 0 0 1 3 3v15a3 3 0 0 0-3-3H5a2.5 2.5 0 0 0-2.5 2.5v-15Z" /><path d="M21.5 5.5A2.5 2.5 0 0 0 19 3h-4a3 3 0 0 0-3 3v15a3 3 0 0 1 3-3h4a2.5 2.5 0 0 1 2.5 2.5v-15Z" /></svg>';
}

function editIconMarkup() {
  return '<svg class="entry-edit-icon" aria-hidden="true" viewBox="0 0 24 24" focusable="false"><path d="M4 20h4l10-10a2.12 2.12 0 0 0-3-3L5 17l-1 3Z" /><path d="m13.5 7.5 3 3" /></svg>';
}

function renderEntryCard(entry) {
  const entryId = Number(entry.id);
  const formattedDate = formatEntryDate(entry.entry_date);
  const trashAction = state.trashMode ? 'restore' : 'trash';
  const trashActionLabel = state.trashMode ? 'Restore Log' : 'Move Log to Trash';
  const pinActionLabel = entry.pin ? 'Unpin entry' : 'Pin entry';
  const pinAction = state.trashMode
    ? ''
    : `<button class="entry-pin-action${entry.pin ? ' is-pinned' : ''}" type="button" data-entry-pin-action="${entryId}" aria-label="${pinActionLabel}" title="${pinActionLabel}">${pinIconMarkup(entry.pin)}</button>`;
  const journalAction = state.trashMode
    ? ''
    : `<button class="entry-journal-action" type="button" data-entry-journal-action="${entryId}" aria-label="Preview Log in Journal" title="Preview Log in Journal">${journalIconMarkup()}</button>`;
  const editAction = state.trashMode
    ? ''
    : `<button class="entry-edit-action" type="button" data-entry-edit-action aria-label="Edit Log" title="Edit Log">${editIconMarkup()}</button>`;
  const permanentDeleteAction = state.trashMode
    ? `<button class="entry-trash-action entry-permanent-delete-action" type="button" data-entry-permanent-delete="${entryId}" aria-label="Permanently delete Log" title="Permanently delete Log">×</button>`
    : '';
  const isSelected = state.selectedEntryIDs.has(entryId);
  const selectionToggle = state.entrySelectionMode
    ? `<button class="entry-selection-toggle" type="button" data-entry-selection-toggle="${entryId}" aria-label="${isSelected ? 'Deselect' : 'Select'} Log" aria-pressed="${isSelected}">${isSelected ? '✓' : ''}</button>`
    : '';
  return `
    <article class="entry-card${isSelected ? ' is-selected' : ''}${state.entrySelectionMode ? ' is-selection-mode' : ''}" data-entry-id="${entry.id}">
      ${selectionToggle}
      ${
        entry.cover_photo_path
          ? `<div class="entry-cover-wrap"><img class="entry-cover-photo" ${previewImageAttributes(entry.cover_photo_path, entry.cover_thumbnail_path)} alt="" loading="lazy" decoding="async">${Number(entry.photo_count ?? 0) > 0 ? `<span class="entry-photo-count" aria-label="${Number(entry.photo_count)} images">${Number(entry.photo_count)}</span>` : ''}</div>`
          : ''
      }
      <div class="entry-body">
        <div class="entry-date-row">
          <button class="entry-date entry-date-link" type="button" data-entry-date="${escapeHtml(String(entry.entry_date ?? ''))}" aria-label="Select ${escapeHtml(formattedDate)} for date range">${escapeHtml(formattedDate)}</button>
          ${editAction}
          ${pinAction}
          ${journalAction}
          <button class="entry-trash-action" type="button" data-entry-trash-action="${trashAction}" data-entry-id="${entryId}" aria-label="${trashActionLabel}" title="${trashActionLabel}">${state.trashMode ? '↩' : '×'}</button>
          ${permanentDeleteAction}
        </div>
        <div class="entry-text is-rich-preview rich-text-rendered">${renderRichTextPreviewHtml(entry.raw_text)}</div>
        ${renderTags(entry.tags, true)}
      </div>
    </article>
  `;
}

function openEntryJournal(entryId) {
  const journalWindow = window.open(`/pages/apps/journal.html?id=${encodeURIComponent(entryId)}`, '_blank');
  if (!journalWindow) {
    setStatus('Unable to open Journal. Allow pop-ups and try again.', true);
    return;
  }
  journalWindow.opener = null;
}

function layoutMobileEntries() {
  const container = elements.entries;
  if (window.innerWidth > 640) {
    container.style.height = '';
    container.querySelectorAll('.entry-card').forEach((card) => {
      card.style.top = '';
      card.style.left = '';
      card.style.width = '';
    });
    return;
  }

  const cards = [...container.querySelectorAll('.entry-card')];
  if (!cards.length) return;
  const columnCount = window.innerWidth >= 480 ? 3 : 2;
  const gap = 8;
  const topPadding = Number.parseFloat(window.getComputedStyle(container).paddingTop) || 0;
  const columnWidth = (container.clientWidth - gap * (columnCount - 1)) / columnCount;
  const columnHeights = Array(columnCount).fill(topPadding);

  cards.forEach((card, index) => {
    card.style.width = `${columnWidth}px`;
    const column = index < columnCount
      ? index
      : columnHeights.indexOf(Math.min(...columnHeights));
    card.style.left = `${column * (columnWidth + gap)}px`;
    card.style.top = `${columnHeights[column]}px`;
    columnHeights[column] += card.offsetHeight + gap;
  });

  container.style.height = `${Math.max(...columnHeights) - gap}px`;
}

function renderEntries(entries, { append = false } = {}) {
  if (!append) {
    elements.entries.innerHTML = '';
  }

  if (entries.length === 0 && !append) {
    elements.entries.insertAdjacentHTML('beforeend', '<p class="empty-state">No Logs yet.</p>');
    return;
  }

  const fragment = entries.map(renderEntryCard).join('');

  if (append) {
    elements.entries.insertAdjacentHTML('beforeend', fragment);
  } else {
    elements.entries.insertAdjacentHTML('beforeend', fragment);
  }
  window.requestAnimationFrame(layoutMobileEntries);
}

function syncEntrySelectionControls() {
  const selectedCount = state.selectedEntryIDs.size;
  const visibleEntryIDs = state.entries.map((entry) => Number(entry.id));
  const selectedVisibleCount = visibleEntryIDs.filter((entryId) => state.selectedEntryIDs.has(entryId)).length;
  elements.toggleEntrySelection.setAttribute('aria-pressed', String(state.entrySelectionMode));
  elements.toggleEntrySelection.textContent = state.entrySelectionMode ? 'Selecting' : 'Select';
  elements.bulkEntryActions.hidden = !state.entrySelectionMode;
  elements.entriesSelectionControls.hidden = !state.entrySelectionMode;
  elements.newEntry.hidden = state.entrySelectionMode;
  elements.moreMenu.hidden = state.entrySelectionMode;
  elements.bulkSelectionCount.textContent = `${selectedCount} selected`;
  elements.bulkSelectAll.checked = visibleEntryIDs.length > 0 && selectedVisibleCount === visibleEntryIDs.length;
  elements.bulkSelectAll.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleEntryIDs.length;
  elements.bulkSelectAll.disabled = visibleEntryIDs.length === 0;
  elements.bulkTagHint.hidden = selectedCount > 0;
  elements.bulkTagEditor.hidden = selectedCount === 0;
  elements.bulkTrashSelected.hidden = selectedCount === 0 || state.trashMode;
}

function toggleEntrySelectionMode() {
  state.entrySelectionMode = !state.entrySelectionMode;
  state.selectedEntryIDs.clear();
  state.bulkTagMode = 'add';
  if (elements.moreMenu) elements.moreMenu.open = false;
  elements.bulkTagInput.value = '';
  elements.bulkTagInput.placeholder = 'Type a tag';
  elements.bulkTagSuggestions.innerHTML = '';
  elements.bulkTagModes.forEach((input) => { input.checked = input.value === state.bulkTagMode; });
  syncEntrySelectionControls();
  renderEntries(state.entries);
}

function cancelEntrySelection() {
  state.entrySelectionMode = false;
  state.selectedEntryIDs.clear();
  state.bulkTagMode = 'add';
  elements.bulkTagInput.value = '';
  elements.bulkTagInput.placeholder = 'Type a tag';
  elements.bulkTagSuggestions.innerHTML = '';
  elements.bulkTagModes.forEach((input) => { input.checked = input.value === state.bulkTagMode; });
  syncEntrySelectionControls();
  renderEntries(state.entries);
}

function toggleSelectedEntry(entryId) {
  if (state.selectedEntryIDs.has(entryId)) state.selectedEntryIDs.delete(entryId);
  else state.selectedEntryIDs.add(entryId);
  syncEntrySelectionControls();
  renderEntries(state.entries);
}

function toggleAllVisibleEntries() {
  const entryIDs = state.entries.map((entry) => Number(entry.id));
  const allSelected = entryIDs.length > 0 && entryIDs.every((entryId) => state.selectedEntryIDs.has(entryId));
  entryIDs.forEach((entryId) => {
    if (allSelected) state.selectedEntryIDs.delete(entryId);
    else state.selectedEntryIDs.add(entryId);
  });
  syncEntrySelectionControls();
  renderEntries(state.entries);
}

async function renderBulkTagSuggestions() {
  const query = elements.bulkTagInput.value.trim();
  const requestId = ++state.bulkTagSuggestionRequestId;

  let suggestions;
  try {
    suggestions = await fetchTagSuggestions(query, { throwOnError: true });
  } catch (error) {
    if (requestId === state.bulkTagSuggestionRequestId) {
      elements.bulkTagSuggestions.innerHTML = '';
      setStatus(error instanceof Error ? error.message : String(error), true);
    }
    return;
  }
  if (requestId !== state.bulkTagSuggestionRequestId || elements.bulkTagInput.value.trim() !== query) return;
  const suggestionNames = [...new Set([...suggestions.map((suggestion) => suggestion.name), query].filter(Boolean))];
  elements.bulkTagSuggestions.innerHTML = suggestionNames
    .map((tag) => `<button class="bulk-tag-suggestion" type="button" data-bulk-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`)
    .join('');
}

async function applyBulkTag(tagValue) {
  const tag = String(tagValue || '').trim();
  const entryIds = Array.from(state.selectedEntryIDs);
  const action = state.bulkTagMode;
  if (entryIds.length === 0) {
    setStatus(`Select at least one Log before ${action === 'remove' ? 'removing' : 'adding'} a tag.`, true);
    return;
  }
  if (!tag) return;

  try {
    const result = await requestJson('/api/entries/tags', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry_ids: entryIds, tag, action }),
    });
    elements.bulkTagInput.value = '';
    elements.bulkTagSuggestions.innerHTML = '';
    await refreshEntries();
    syncEntrySelectionControls();
    elements.bulkTagInput.focus();
    const updatedCount = Number(result.updated_count ?? 0);
    const selectedCount = Number(result.selected_count ?? entryIds.length);
    const skippedCount = Math.max(0, selectedCount - updatedCount);
    const verb = action === 'remove' ? 'Removed' : 'Added';
    const skippedMessage = skippedCount > 0
      ? ` ${skippedCount} selected Logs ${action === 'remove' ? 'did not have this tag' : 'already had this tag'}.`
      : '';
    const message = updatedCount === 0
      ? `No selected Logs changed; ${action === 'remove' ? `none had tag “${tag}”` : `all ${selectedCount} already had tag “${tag}”`}.`
      : `${verb} tag “${tag}” on ${updatedCount} of ${selectedCount} selected Logs.${skippedMessage}`;
    setStatus(message);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
    syncEntrySelectionControls();
  }
}

function updateBulkTagMode(event) {
  state.bulkTagMode = event.target.value === 'remove' ? 'remove' : 'add';
  elements.bulkTagInput.placeholder = state.bulkTagMode === 'remove' ? 'Tag to remove' : 'Type a tag';
  elements.bulkTagInput.focus();
}

async function moveSelectedToTrash() {
  const entryIds = Array.from(state.selectedEntryIDs);
  if (entryIds.length === 0) return;
  if (!window.confirm(`Move ${entryIds.length} selected ${entryIds.length === 1 ? 'Log' : 'Logs'} to Trash?`)) return;

  try {
    await requestJson('/api/entries/trash', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: entryIds }),
    });
    setStatus(`Moved ${entryIds.length} selected ${entryIds.length === 1 ? 'Log' : 'Logs'} to Trash.`);
    cancelEntrySelection();
    await refreshEntries();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
}

async function toggleEntryTrash(entryId, action) {
  const isRestore = action === 'restore';

  try {
    await requestJson(isRestore ? '/api/entries/restore' : '/api/entries/trash', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [entryId] }),
    });
    if (elements.calendarDays) await loadEntryDates();
    await refreshEntries();
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function toggleEntryPinFromList(entryId) {
  const cardBeforeUpdate = elements.entries.querySelector(`[data-entry-id="${entryId}"]`);
  const originalIndex = cardBeforeUpdate
    ? Array.from(elements.entries.children).indexOf(cardBeforeUpdate)
    : -1;

  try {
    const updatedEntry = await requestJson(`/api/entries/${entryId}/pin`, { method: 'PATCH' });
    const pinAction = elements.entries.querySelector(
      `[data-entry-id="${entryId}"] [data-entry-pin-action]`,
    );

    if (pinAction && typeof updatedEntry.pin === 'boolean') {
      const label = updatedEntry.pin ? 'Unpin entry' : 'Pin entry';
      pinAction.innerHTML = pinIconMarkup(updatedEntry.pin);
      pinAction.classList.toggle('is-pinned', updatedEntry.pin);
      pinAction.setAttribute('aria-label', label);
      pinAction.setAttribute('title', label);
    }

    const entry = state.entries.find((item) => Number(item.id) === entryId);
    if (entry && typeof updatedEntry.pin === 'boolean') entry.pin = updatedEntry.pin;

    if (!state.pinFilter && originalIndex >= 0) {
      const card = elements.entries.querySelector(`[data-entry-id="${entryId}"]`);
      const cardAtOriginalPosition = elements.entries.children[originalIndex];
      if (card && cardAtOriginalPosition && card !== cardAtOriginalPosition) {
        elements.entries.insertBefore(card, cardAtOriginalPosition);
      }
    }

    if (state.pinFilter && updatedEntry.pin === false) {
      state.entries = state.entries.filter((item) => Number(item.id) !== entryId);
      state.entryTotal = Math.max(0, state.entryTotal - 1);
      elements.entries.querySelector(`[data-entry-id="${entryId}"]`)?.remove();

      if (state.entries.length === 0) {
        elements.entries.innerHTML = '<p class="empty-state">No pinned Logs yet.</p>';
      }

      const rangeLabel = state.entries.length > 0 ? `1-${state.entries.length}` : '0';
      setStatus(`${rangeLabel} of ${state.entryTotal}`);
    }
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function permanentlyDeleteEntry(entryId) {
  if (!window.confirm('Permanently delete this Log? This cannot be undone.')) return;

  try {
    await requestJson('/api/entries/trash', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [entryId] }),
    });
    if (elements.calendarDays) await loadEntryDates();
    await refreshEntries();
  } catch (error) {
    setStatus(error.message, true);
  }
}

function replaceEntryCard(entry) {
  const entryIndex = state.entries.findIndex((item) => Number(item.id) === Number(entry.id));
  if (entryIndex < 0) return;

  const updatedEntry = { ...state.entries[entryIndex], ...entry };
  state.entries[entryIndex] = updatedEntry;

  const currentCard = elements.entries.querySelector(`[data-entry-id="${Number(entry.id)}"]`);
  if (!currentCard) return;

  const template = document.createElement('template');
  template.innerHTML = renderEntryCard(updatedEntry).trim();
  const updatedCard = template.content.firstElementChild;
  if (updatedCard) currentCard.replaceWith(updatedCard);
}

function renderActiveFilter() {
  syncOpenJournalButton();
  const parts = [];
  if (state.dateRangeStart || state.dateRangeEnd) {
    parts.push(`Date Range: <strong>${escapeHtml(formatShortDate(state.dateRangeStart) || 'Any')} – ${escapeHtml(formatShortDate(state.dateRangeEnd) || 'Any')}</strong>`);
  }
  if (state.tagFilter) parts.push(`Filtered by tag: <strong>${escapeHtml(state.tagFilter)}</strong>`);
  if (state.descriptionFilter) parts.push(`Description contains: <strong>${escapeHtml(state.descriptionFilter)}</strong>`);
  if (state.historyMonthDay) parts.push(`History of date: <strong>${escapeHtml(state.historyMonthDay)}</strong>`);
  else if (state.selectedDate) parts.push(`Filtered by date: <strong>${escapeHtml(state.selectedDate)}</strong>`);
  else if (state.selectedMonth) parts.push(`Filtered by month: <strong>${escapeHtml(state.selectedMonth)}</strong>`);
  if (state.pinFilter) parts.push('Filtered by pinned Logs');
  if (state.untaggedFilter) parts.push('Filtered by untagged Logs');

  if (parts.length === 0) {
    elements.activeFilter.hidden = false;
    elements.activeFilter.classList.remove('no-filter');
    elements.activeFilter.textContent = 'No filter';
    return;
  }

  elements.activeFilter.classList.remove('no-filter');
  elements.activeFilter.hidden = false;
  elements.activeFilter.innerHTML = `${parts.join(' &middot; ')} <button type="button" id="clear-filters">Clear</button>`;
  document.querySelector('#clear-filters').addEventListener('click', clearAllFilters);
}

function resetEntryList() {
  state.entries = [];
  state.entryOffset = 0;
  state.entryHasMore = true;
  elements.entries.innerHTML = '';
}

function refreshEntries() {
  resetEntryList();
  return loadEntries();
}

async function loadAllEntrySummariesForExport() {
  const baseUrl = new URL(buildEntryUrl(), window.location.origin);
  const summaries = [];
  let offset = 0;
  const pageSize = 100;

  while (true) {
    const url = new URL(baseUrl);
    url.searchParams.set('limit', String(pageSize));
    url.searchParams.set('offset', String(offset));
    const result = await requestJson(`${url.pathname}${url.search}`);
    const page = Array.isArray(result.entries) ? result.entries : [];
    summaries.push(...page);
    offset += page.length;
    setStatus(`Preparing export... ${summaries.length} of ${result.total ?? summaries.length}`);
    if (page.length < pageSize || offset >= Number(result.total ?? 0)) break;
  }
  return summaries;
}

async function loadEntryDetailsForExport(summaries) {
  const entries = [];
  for (let index = 0; index < summaries.length; index += 1) {
    const result = await requestJson(`/api/entries/${encodeURIComponent(summaries[index].id)}`);
    entries.push(result.entry);
    setStatus(`Preparing export... ${entries.length} of ${summaries.length}`);
  }
  return entries;
}

async function exportLogsAsZip() {
  elements.moreMenu.open = false;
  try {
    let summaries;
    let fileName;
    if (state.selectedEntryIDs.size > 0) {
      summaries = Array.from(state.selectedEntryIDs)
        .map((id) => state.entries.find((entry) => Number(entry.id) === id))
        .filter(Boolean);
      fileName = 'lazylog-selected.zip';
    } else {
      if (!hasJournalFilter()) {
        setStatus('Choose a filter or select Logs before exporting.', true);
        return;
      }
      summaries = await loadAllEntrySummariesForExport();
      fileName = 'lazylog-filtered.zip';
    }

    const entries = await loadEntryDetailsForExport(summaries);
    await downloadEntriesAsZip(entries, fileName, (completed, total) => {
      setStatus(`Creating ZIP... ${completed} of ${total}`);
    });
    setStatus(`Exported ${entries.length} ${entries.length === 1 ? 'Log' : 'Logs'}.`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
}

function fillCalendarControls() {
  const currentYear = new Date().getFullYear();
  const entryYears = state.entryDates
    .map((date) => Number(String(date).slice(0, 4)))
    .filter((year) => Number.isInteger(year) && year > 0);
  const firstYear = Math.min(currentYear - 5, ...(entryYears.length > 0 ? entryYears : [currentYear - 5]));
  const lastYear = Math.max(currentYear + 5, ...(entryYears.length > 0 ? entryYears : [currentYear + 5]));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index);

  elements.calendarYear.innerHTML = years
    .map((year) => `<option value="${year}">${year}</option>`)
    .join('');

  elements.calendarMonth.innerHTML = monthNames
    .map((name, index) => `<option value="${index}">${name.slice(0, 3)}</option>`)
    .join('');
}

function buildCalendarDays(year, month) {
  const firstDay = new Date(year, month, 1);
  const startingWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const days = [];

  for (let index = 0; index < startingWeekday; index += 1) {
    days.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    days.push(new Date(year, month, day));
  }

  while (days.length % 7 !== 0) {
    days.push(null);
  }

  return days;
}

function renderCalendar() {
  const year = state.calendarDate.getFullYear();
  const month = state.calendarDate.getMonth();
  const today = formatDate(new Date());
  const entryDateSet = new Set(state.entryDates);

  elements.calendarYear.value = String(year);
  elements.calendarMonth.value = String(month);

  elements.calendarDays.innerHTML = buildCalendarDays(year, month)
    .map((date, index) => {
      if (!date) return `<div class="day-empty" aria-hidden="true" data-empty="${index}"></div>`;

      const value = formatDate(date);
      const classes = [
        'day-cell',
        value === today ? 'today' : '',
        value === state.selectedDate || value.slice(5) === state.historyMonthDay ? 'selected' : '',
        entryDateSet.has(value) ? 'has-entry' : '',
      ]
        .filter(Boolean)
        .join(' ');

      return `<button class="${classes}" type="button" data-date="${value}"><span class="day-number">${date.getDate()}</span>${entryDateSet.has(value) ? '<span class="day-entry-dot" aria-hidden="true"></span>' : ''}</button>`;
    })
    .join('');
}

function syncFiltersFromCalendarDate() {
  state.selectedMonth = formatMonth(state.calendarDate);
}

async function loadEntries({ append = false } = {}) {
  if (state.entryLoading || !state.entryHasMore) return;

  state.entryLoading = true;
  setStatus(append ? 'Loading more...' : 'Loading...');

  try {
    const params = new URLSearchParams();
    const url = new URL(buildEntryUrl(), window.location.origin);
    url.searchParams.forEach((value, key) => params.set(key, value));
    params.set('limit', String(state.entryPageSize));
    params.set('offset', String(state.entryOffset));

    const data = await requestJson(`/api/entries?${params.toString()}`);
    const entries = data.entries || [];
    state.entryTotal = Number(data.total ?? 0);

    if (append) {
      state.entries.push(...entries);
      renderEntries(entries, { append: true });
    } else {
      state.entries = entries;
      renderEntries(entries);
    }

    state.entryOffset += entries.length;
    state.entryHasMore = entries.length === state.entryPageSize;
    renderActiveFilter();
    const rangeLabel = state.entries.length > 0
      ? `1-${state.entries.length}`
      : '0';
    setStatus(`${rangeLabel} of ${state.entryTotal}`);
    window.requestAnimationFrame(loadMoreEntriesIfNeeded);
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    state.entryLoading = false;
  }
}

function loadMoreEntriesIfNeeded() {
  if (state.entryLoading || !state.entryHasMore) return;
  const distanceFromBottom = elements.entries.scrollHeight
    - elements.entries.scrollTop
    - elements.entries.clientHeight;
  if (distanceFromBottom < 240) {
    void loadEntries({ append: true });
  }
}

async function loadAccountGroups() {
  try {
    const data = await requestJson('/api/quick-links');
    state.quickLinks = Array.isArray(data) ? data : [];
    try {
      const settings = await requestJson('/api/tool/quick-link-groups');
      state.quickLinkGroupExpanded = settings.group && typeof settings.group === 'object'
        ? Object.fromEntries(Object.entries(settings.group).map(([name, value]) => [name, typeof value === 'object' ? value.expanded !== false : value !== false]))
        : {};
      state.quickLinkGroupSettingsLoaded = true;
      state.quickLinkGroupOrder = settings.group && typeof settings.group === 'object'
        ? Object.entries(settings.group).map(([name, value], index) => ({ name, value, index })).sort((left, right) => (Number(left.value?.order ?? left.index) - Number(right.value?.order ?? right.index))).map(({ name }) => name)
        : [];
      state.quickLinkGroupVisibility = {};
      if (typeof settings.qLink === 'boolean') state.groupsExpanded = settings.qLink;

    } catch {
      state.quickLinkGroupExpanded = {};
      state.quickLinkGroupSettingsLoaded = false;
      state.quickLinkGroupOrder = [];
      state.quickLinkGroupVisibility = {};
    }
    // The settings record may predate some qLink groups, or may contain
    // only groups whose expanded state was changed. Include every rendered
    // group so all groups can participate in drag/drop ordering.
    const renderedGroupNames = buildAccountGroups(state.quickLinks)
      .filter((group) => Boolean(group.label))
      .map((group) => group.name);
    state.quickLinkGroupOrder = [
      ...state.quickLinkGroupOrder,
      ...renderedGroupNames.filter((name) => !state.quickLinkGroupOrder.includes(name)),
    ];
    renderAccountGroups(state.quickLinks);
    if (elements.accountGroupsPanel) elements.accountGroupsPanel.hidden = false;
    syncAccountGroupVisibility();
  } catch {
    state.quickLinks = [];
    renderAccountGroups([]);
    if (elements.accountGroupsPanel) elements.accountGroupsPanel.hidden = false;
    syncAccountGroupVisibility();
  }
}

async function moveQuickLinkGroup(groupName, targetName) {
  const order = [...state.quickLinkGroupOrder];
  const fromIndex = order.indexOf(groupName);
  const targetIndex = order.indexOf(targetName);
  if (fromIndex < 0 || targetIndex < 0 || fromIndex === targetIndex) return;
  order.splice(fromIndex, 1);
  order.splice(order.indexOf(targetName), 0, groupName);
  state.quickLinkGroupOrder = order;
  renderAccountGroups(state.quickLinks);
  try {
    await requestJson('/api/tool/quick-link-groups', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order }),
    });
  } catch (error) {
    setStatus(error.message, true);
    await loadAccountGroups();
  }
}

async function toggleQuickLinkGroup(group) {
  const expanded = state.quickLinkGroupExpanded[group] === false;
  state.quickLinkGroupExpanded[group] = expanded;
  renderAccountGroups(state.quickLinks);
  try {
    await requestJson('/api/tool/quick-link-groups', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ group, expanded }),
    });
  } catch (error) {
    setStatus(error.message, true);
  }
}

function openQuickLinkDialog() {
  elements.quickLinkForm.reset();
  populateQuickLinkGroups();
  state.editingQuickLinkIndex = null;
  state.editingQuickLinkGroup = '';
  elements.quickLinkDialogTitle.textContent = 'Add qLink';
  elements.deleteQuickLink.hidden = true;
  openDialog(elements.quickLinkBackdrop);
  elements.quickLinkName.focus();
}

function openEditQuickLink(index) {
  const link = state.quickLinks[index];
  if (!link || link.name === '--' || link.name === '-' || link.name === '|') return;
  elements.quickLinkName.value = link.name || '';
  elements.quickLinkUrl.value = link.url || '';
  elements.quickLinkTip.value = link.tip || '';
  populateQuickLinkGroups();
  let groupName = '';
  for (let itemIndex = 0; itemIndex <= index; itemIndex += 1) {
    if (state.quickLinks[itemIndex].name === '--') groupName = state.quickLinks[itemIndex].groupName || '';
  }
  state.editingQuickLinkGroup = link.groupName || groupName;
  elements.quickLinkGroup.value = state.editingQuickLinkGroup;
  elements.quickLinkNewGroup.value = '';
  state.editingQuickLinkIndex = index;
  elements.quickLinkDialogTitle.textContent = 'Edit qLink';
  elements.deleteQuickLink.hidden = false;
  openDialog(elements.quickLinkBackdrop);
  elements.quickLinkName.focus();
}

async function deleteCurrentQuickLink() {
  const index = state.editingQuickLinkIndex;
  const id = index === null ? null : state.quickLinks[index]?.id;
  if (!id || !window.confirm('Delete this qLink?')) return;

  try {
    await requestJson(`/api/quick-links/${id}`, { method: 'DELETE' });
    closeDialog(elements.quickLinkBackdrop);
    state.editingQuickLinkIndex = null;
    await loadAccountGroups();
  } catch (error) {
    showAlert('Unable to delete qLink', error instanceof Error ? error.message : String(error));
  }
}

function populateQuickLinkGroups() {
  const groups = [...new Set(
    state.quickLinks
      .filter((item) => item.name === '--' && item.groupName)
      .map((item) => String(item.groupName).trim())
      .filter(Boolean),
  )].sort((left, right) => left.localeCompare(right));
  elements.quickLinkGroup.innerHTML = [
    '<option value="">-- select group --</option>',
    ...groups.map((group) => `<option value="${escapeHtml(group)}">${escapeHtml(group)}</option>`),
  ].join('');
}

async function saveQuickLink(event) {
  event.preventDefault();
  const button = document.querySelector('#save-quick-link');
  const groupName = elements.quickLinkNewGroup.value.trim() || elements.quickLinkGroup.value.trim();
  button.disabled = true;
  try {
    const editingIndex = state.editingQuickLinkIndex;
    const editingId = editingIndex === null ? null : state.quickLinks[editingIndex]?.id;
    await requestJson(editingId === null ? '/api/quick-links' : `/api/quick-links/${editingId}`, {
      method: editingIndex === null ? 'POST' : 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: elements.quickLinkName.value,
        url: elements.quickLinkUrl.value,
        tip: elements.quickLinkTip.value,
        groupName,
      }),
    });
    closeDialog(elements.quickLinkBackdrop);
    state.editingQuickLinkIndex = null;
    await loadAccountGroups();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    showAlert(message.includes('same name or URL') ? 'Duplicate qLink' : 'Unable to add qLink', message);
  } finally {
    button.disabled = false;
  }
}

async function loadEntry(entryId) {
  const data = await requestJson(`/api/entries/${entryId}`);
  return data.entry;
}

async function loadEntryDates() {
  try {
    const data = await requestJson('/api/entries/dates');
    state.entryDates = data.dates || [];
    fillCalendarControls();
    renderCalendar();
  } catch {
    state.entryDates = [];
  }
}

function openDialog(backdrop) {
  backdrop.classList.add('open');
}

function closeDialog(backdrop) {
  backdrop.classList.remove('open');
}

let dialogResizePointerActive = false;
let dialogResizeIgnoreUntil = 0;
let dialogResizeProtectionInstalled = false;

function initializeDialogResizeProtection() {
  if (dialogResizeProtectionInstalled) return;
  dialogResizeProtectionInstalled = true;

  document.addEventListener('pointerdown', (event) => {
    const dialog = event.target.closest?.('.dialog-resizable');
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    const resizeHandleSize = 24;
    dialogResizePointerActive = event.clientX >= rect.right - resizeHandleSize
      && event.clientY >= rect.bottom - resizeHandleSize;
  }, true);

  window.addEventListener('pointerup', () => {
    if (!dialogResizePointerActive) return;
    dialogResizePointerActive = false;
    dialogResizeIgnoreUntil = Date.now() + 500;
  }, true);
}

function isDialogResizeCloseSuppressed() {
  return dialogResizePointerActive || Date.now() < dialogResizeIgnoreUntil;
}

function renderDetailEntryText(entry) {
  const photos = Array.isArray(entry.photos) ? entry.photos : [];
  const segments = parseRichTextSegments(entry.raw_text, photos);
  const output = [];

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (segment.type === 'text') {
      output.push(`<div>${renderRichTextHtml(segment.text)}</div>`);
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

    const imageCountClass = imageSegments.length === 1
      ? 'single'
      : imageSegments.length === 2 ? 'pair'
        : imageSegments.length === 4 ? 'quad' : 'grid';
    const unreferencedClass = isUnreferencedGroup ? ' journal-entry-unreferenced-images' : '';
    const images = imageSegments.map((imageSegment) => {
      const photo = photos[imageSegment.photoIndex];
      if (!photo) return '';
      return `
        <button class="journal-entry-image-link detail-inline-image-button" type="button" data-photo-index="${imageSegment.photoIndex}" aria-label="Open image ${imageSegment.photoIndex + 1}">
          <img class="journal-entry-inline-image" ${previewImageAttributes(photo.file_path, photo.thumbnail_path)} alt="Image ${imageSegment.photoIndex + 1} for ${escapeHtml(entry.entry_date)}" loading="lazy" decoding="async">
        </button>
      `;
    }).join('');
    const unreferencedLabel = isUnreferencedGroup
      ? '<div class="journal-entry-unreferenced-label">more images</div>'
      : '';
    output.push(`${unreferencedLabel}<div class="journal-entry-image-group journal-entry-image-group-${imageCountClass}${unreferencedClass}">${images}</div>`);
  }

  return output.join('');
}

function renderEntryLocation(entry) {
  if (!state.showLocation) return '';
  if (entry.latitude == null || entry.longitude == null) return '';
  const latitude = Number(entry.latitude);
  const longitude = Number(entry.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
  const locationName = typeof entry.location_name === 'string' ? entry.location_name.trim() : '';
  const coordinates = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`;
  return `
    <div class="journal-entry-location detail-location muted">
      <span>Location:</span>
      ${locationName ? `<span>${escapeHtml(locationName)}</span> · ` : ''}
      <a href="${mapUrl}" target="_blank" rel="noopener noreferrer">${coordinates}</a>
    </div>
  `;
}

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

function renderEntryDetail(entry) {
  state.currentEntry = entry;
  elements.detailDateInput.value = entry.entry_date;
  elements.detailTags.innerHTML = renderDetailTagEditor(entry);
  elements.detailContent.innerHTML = `
    <div class="detail-stack${entry.photos?.length > 0 ? ' has-photos' : ''}">
      <div class="detail-text-panel">
        ${renderEntryLocation(entry)}
        <article class="journal-entry detail-journal-entry">
          <div class="journal-entry-text rich-text-rendered">${renderDetailEntryText(entry)}</div>
        </article>
      </div>
      ${entry.photos?.length > 0 ? `
        <section class="detail-photo-order-section">
          <div class="detail-photo-order-title">Images — drag to reorder</div>
          <div class="detail-photo-order-grid detail-photo-order-grid-detail">
            ${renderDetailPhotoCards(entry.photos, { interactive: true, showNumbers: true, draggable: true, showDelete: true, showPin: true })}
          </div>
        </section>
      ` : ''}
    </div>
  `;
  elements.detailContent
    .querySelectorAll('.journal-entry-image-group')
    .forEach(syncJournalImageGroupOrientation);

  openDialog(elements.detailBackdrop);
}

function renderDetailTagEditor(entry) {
  const tags = Array.isArray(entry.tags) ? entry.tags : [];
  return `
    <div class="detail-tag-editor">
      <div class="detail-tag-line">
        <div class="detail-add-tag-row">
          <input id="detail-tag-input" type="text" placeholder="Add tag" autocomplete="off">
        </div>
        <div class="detail-attached-tags">
          ${tags.map((tag) => `
            <span class="tag detail-attached-tag">
              ${escapeHtml(tag.name)}
              <button type="button" data-remove-detail-tag="${escapeHtml(tag.name)}" aria-label="Remove tag ${escapeHtml(tag.name)}">×</button>
            </span>
          `).join('') || '<span class="muted">No tags</span>'}
        </div>
      </div>
      <div id="detail-tag-suggestions" class="chip-row detail-tag-suggestions" aria-live="polite"></div>
    </div>
  `;
}

function detailTagNames() {
  return (state.currentEntry?.tags || []).map((tag) => tag.name);
}

async function saveDetailTags(names) {
  const entry = state.currentEntry;
  if (!entry) return;
  const uniqueNames = Array.from(new Set(names.map((name) => name.trim()).filter(Boolean)));
  if (uniqueNames.join(',') === detailTagNames().join(',')) return;

  const savePromise = (async () => {
    setStatus('Saving tags...');
    const formData = new FormData();
    formData.set('raw_text', entry.raw_text);
    formData.set('entry_date', entry.entry_date);
    formData.set('tags', uniqueNames.join(', '));
    await requestJson(`/api/entries/${entry.id}`, { method: 'PUT', body: formData });
    await refreshEntry(entry.id);
    setStatus('Tags saved');
  })();
  state.detailTagSavePromise = savePromise;
  try {
    await savePromise;
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    if (state.detailTagSavePromise === savePromise) state.detailTagSavePromise = null;
  }
}

async function closeDetailView() {
  if (state.detailTagSavePromise) await state.detailTagSavePromise;
  closeDialog(elements.detailBackdrop);
}

function addDetailTag() {
  const input = elements.detailTags.querySelector('#detail-tag-input');
  const name = input?.value.trim();
  if (!name) return;
  void saveDetailTags([...detailTagNames(), name]);
}

async function renderDetailTagSuggestions(input) {
  const container = elements.detailTags.querySelector('#detail-tag-suggestions');
  if (!container) return;
  const query = input.value.trim();
  const requestId = ++state.tagSuggestionRequestId;

  const suggestions = await fetchTagSuggestions(query);
  if (requestId !== state.tagSuggestionRequestId || input.value.trim() !== query) return;

  const attached = new Set(detailTagNames().map((name) => name.toLowerCase()));
  container.innerHTML = suggestions
    .filter((suggestion) => !attached.has(suggestion.name.toLowerCase()))
    .map((suggestion) => `
      <button class="chip" type="button" data-detail-tag-suggestion="${escapeHtml(suggestion.name)}">
        ${escapeHtml(suggestion.name)}
      </button>
    `)
    .join('');
}


async function refreshEntry(entryId) {
  const entry = await loadEntry(entryId);
  replaceEntryCard(entry);
  renderEntryDetail(entry);
  return entry;
}

async function showEntry(entryId) {
  setStatus('Loading entry...');
  elements.detailDateInput.value = '';
  elements.detailTags.innerHTML = '';
  elements.detailContent.innerHTML = '<p class="muted">Loading entry...</p>';
  openDialog(elements.detailBackdrop);

  try {
    const entry = await loadEntry(entryId);
    renderEntryDetail(entry);
    setStatus('');
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function updateEntryDateFromJournal() {
  const entry = state.currentEntry;
  const entryDate = elements.detailDateInput.value;
  if (!entry || !entryDate || entryDate === entry.entry_date) return;

  elements.detailDateInput.disabled = true;
  try {
    const formData = new FormData();
    formData.set('raw_text', entry.raw_text);
    formData.set('entry_date', entryDate);
    formData.set('tags', (entry.tags || []).map((tag) => tag.name).join(', '));
    setStatus('Saving date...');
    await requestJson(`/api/entries/${entry.id}`, { method: 'PUT', body: formData });
    await refreshEntry(entry.id);
    if (elements.calendarDays) await loadEntryDates();
    setStatus('');
  } catch (error) {
    elements.detailDateInput.value = entry.entry_date;
    setStatus(error.message, true);
  } finally {
    elements.detailDateInput.disabled = false;
  }
}

function renderPhotoGallery(entry, index = 0) {
  const photos = entry.photos || [];
  if (photos.length === 0) return;

  const currentIndex = ((index % photos.length) + photos.length) % photos.length;
  const currentPhoto = photos[currentIndex];

  state.currentGallery = {
    entry,
    index: currentIndex,
  };

  elements.galleryTitle.textContent = 'Photos';
  elements.galleryDate.textContent = entry.entry_date;
  elements.galleryCounter.textContent = `${currentIndex + 1} / ${photos.length}`;
  elements.galleryImage.src = currentPhoto.file_path;
  elements.galleryImage.alt = `Photo ${currentIndex + 1} of ${photos.length}`;
  elements.galleryThumbs.innerHTML = photos
    .map(
      (photo, photoIndex) => `
        <button class="photo-frame gallery-thumb${photoIndex === currentIndex ? ' active' : ''}" type="button" data-photo-index="${photoIndex}">
          <img ${previewImageAttributes(photo.file_path, photo.thumbnail_path)} alt="" loading="lazy" decoding="async">
        </button>
      `,
    )
    .join('');

  openDialog(elements.galleryBackdrop);
}

async function openPhotoGallery(entryId, startIndex = 0) {
  setStatus('Loading photos...');

  try {
    const entry = state.currentEntry && Number(state.currentEntry.id) === Number(entryId)
      ? state.currentEntry
      : await loadEntry(entryId);

    state.currentEntry = entry;
    if (!entry.photos || entry.photos.length === 0) {
      setStatus('');
      return;
    }

    renderPhotoGallery(entry, startIndex);
    setStatus('');
  } catch (error) {
    setStatus(error.message, true);
  }
}

function stepGallery(delta) {
  const gallery = state.currentGallery;
  if (!gallery || !gallery.entry.photos.length) return;

  renderPhotoGallery(gallery.entry, gallery.index + delta);
}

async function fetchTagSuggestions(query, { throwOnError = false } = {}) {
  try {
    const data = await requestJson(`/api/tags?include_ids=1&search=${encodeURIComponent(query)}`);
    return data.tags || [];
  } catch (error) {
    if (throwOnError) throw error;
    return [];
  }
}

async function fetchFilterTagSuggestions(query) {
  try {
    const data = await requestJson(`/api/tags?include_ids=1&search=${encodeURIComponent(query)}`);
    return data.tags || [];
  } catch {
    return [];
  }
}

function currentTagQuery(value) {
  return value.split(',').pop().trim();
}

function replaceCurrentTag(value, suggestion, appendComma = false) {
  const parts = value.split(',');
  const prefix = parts.slice(0, -1).map((part) => part.trim()).filter(Boolean);
  const nextTags = [...prefix, suggestion].join(', ');
  return appendComma ? `${nextTags}, ` : nextTags;
}

function formatEntryTags(tags) {
  const normalizedTags = tags.map((tag) => tag.trim()).filter(Boolean);
  return normalizedTags.length > 0 ? `${normalizedTags.join(', ')}, ` : '';
}

async function renderInlineTagSuggestions(input, container, appendComma = false) {
  const query = currentTagQuery(input.value);
  const requestId = ++state.tagSuggestionRequestId;

  const suggestions = await fetchTagSuggestions(query);
  if (requestId !== state.tagSuggestionRequestId || currentTagQuery(input.value) !== query) return;

  container.innerHTML = suggestions
    .map((suggestion) => `<button class="chip" type="button" data-suggestion="${escapeHtml(suggestion.name)}">${escapeHtml(suggestion.name)}</button>`)
    .join('');

  container.querySelectorAll('[data-suggestion]').forEach((button) => {
    button.addEventListener('click', () => {
      input.value = input === elements.entryTagInput
        ? replaceCurrentTag(input.value, button.dataset.suggestion, true)
        : replaceCurrentTag(input.value, button.dataset.suggestion, appendComma);
      container.innerHTML = '';
      input.focus();
    });
  });
}

async function renderFilterSuggestions() {
  const query = currentTagQuery(elements.tagFilter.value);
  const suggestions = await fetchFilterTagSuggestions(query);

  if (suggestions.length === 0) {
    elements.tagSuggestions.hidden = true;
    elements.tagSuggestions.innerHTML = '';
    return;
  }

  elements.tagSuggestions.hidden = false;
  elements.tagSuggestions.innerHTML = suggestions
    .map((suggestion) => `<button class="suggestion" type="button" data-suggestion="${escapeHtml(suggestion.name)}" data-tag-id="${suggestion.id}" data-entry-count="${suggestion.entry_count}" data-pin="${suggestion.pin ? '1' : '0'}">${escapeHtml(suggestion.name)}</button>`)
    .join('');
}

async function resolveTagIDs(names) {
  const resolved = [];
  let entryCount = null;
  let pinned = false;
  for (const name of names) {
    try {
      const data = await requestJson(`/api/tags?include_ids=1&search=${encodeURIComponent(name)}`);
      const match = (data.tags || []).find((option) => option.name === name);
      if (match) {
        resolved.push(Number(match.id));
        entryCount = Number(match.entry_count);
        pinned = match.pin === true;
      }
    } catch {
      return { ids: [], entryCount: null, pinned: false };
    }
  }
  return { ids: resolved, entryCount, pinned };
}

async function applyTypedTagOrDescription(value) {
  const text = value.trim();
  if (!text) {
    applyDescriptionFilter('');
    return;
  }

  try {
    const data = await requestJson(`/api/tags?include_ids=1&search=${encodeURIComponent(text)}`);
    const match = (data.tags || []).find((option) => option.name.toLowerCase() === text.toLowerCase());
    if (match) {
      applyTagFilter(match.name, [Number(match.id)], Number(match.entry_count), match.pin);
      return;
    }
  } catch {
    // Fall back to the normal description filter when tag lookup fails.
  }

  applyDescriptionFilter(text);
}

function applyTagFilter(tag, tagIDs = [], entryCount = null, pinned = false) {
  state.tagFilter = tag.trim();
  state.tagFilterIDs = [...tagIDs];
  state.tagFilterEntryCount = entryCount;
  state.tagFilterPinned = pinned === true;
  state.descriptionFilter = '';
  elements.tagFilter.value = state.tagFilter;
  elements.tagSuggestions.hidden = true;
  elements.tagSuggestions.innerHTML = '';
  syncRenameTagButton();
  syncOpenJournalButton();
  refreshEntries();

  if (state.tagFilter && state.tagFilterIDs.length === 0) {
    const filterText = state.tagFilter;
    const names = filterText.split(',').map((name) => name.trim()).filter(Boolean);
    void resolveTagIDs(names).then((resolvedIDs) => {
      if (state.tagFilter !== filterText || resolvedIDs.ids.length !== names.length) return;
      state.tagFilterIDs = resolvedIDs.ids;
      state.tagFilterEntryCount = names.length === 1 ? resolvedIDs.entryCount : null;
      state.tagFilterPinned = names.length === 1 ? resolvedIDs.pinned : false;
      syncRenameTagButton();
      refreshEntries();
    });
  }
}

function syncRenameTagButton() {
  const canRename = state.tagFilter.length > 0
    && !state.descriptionFilter
    && !state.tagFilter.includes(',');
  const canDelete = canRename && state.tagFilterIDs.length === 1
    && state.tagFilterEntryCount === 0
    && !state.dateRangeStart && !state.dateRangeEnd
    && !state.historyMonthDay && !state.selectedDate && !state.selectedMonth
    && !state.pinFilter && !state.untaggedFilter && !state.trashMode;
  elements.renameTag.hidden = !canRename;
  elements.renameTag.disabled = false;
  elements.renameTag.title = canRename ? `Rename tag “${state.tagFilter}”` : 'Rename tag';
  elements.deleteTag.hidden = !canDelete;
  elements.deleteTag.disabled = false;
  elements.deleteTag.title = canDelete ? `Delete unused tag “${state.tagFilter}”` : 'Delete unused tag';
}

function openTagEditDialog() {
  const oldName = state.tagFilter.trim();
  if (!oldName || state.descriptionFilter || state.tagFilterIDs.length !== 1) return;
  elements.tagEditName.value = oldName;
  elements.tagEditPinned.checked = state.tagFilterPinned;
  elements.tagEditPinIcon.classList.toggle('is-horizontal', !elements.tagEditPinned.checked);
  openDialog(elements.tagEditBackdrop);
  elements.tagEditName.focus();
  elements.tagEditName.select();
}

async function saveTagEdit(event) {
  event.preventDefault();
  const oldName = state.tagFilter.trim();
  const newName = elements.tagEditName.value.trim();
  if (!oldName || !newName || state.tagFilterIDs.length !== 1) return;

  const tagID = state.tagFilterIDs[0];

  try {
    elements.tagEditSave.disabled = true;
    setStatus('Saving tag...');
    if (newName !== oldName) {
      await requestJson('/api/tags/rename', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old_name: oldName, new_name: newName }),
      });
    }
    await requestJson(`/api/tags/${encodeURIComponent(tagID)}/pin`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: elements.tagEditPinned.checked }),
    });
    closeDialog(elements.tagEditBackdrop);
    state.tagFilter = newName;
    state.tagFilterPinned = elements.tagEditPinned.checked;
    elements.tagFilter.value = newName;
    syncRenameTagButton();
    await refreshEntries();
    setStatus('Tag saved');
  } catch (error) {
    syncRenameTagButton();
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    elements.tagEditSave.disabled = false;
  }
}

async function deleteSelectedTag() {
  const tagID = state.tagFilterIDs.length === 1 ? state.tagFilterIDs[0] : null;
  const tagName = state.tagFilter.trim();
  if (!tagID || !tagName || state.descriptionFilter) return;
  if (!window.confirm(`Delete unused tag “${tagName}”?`)) return;

  try {
    elements.deleteTag.disabled = true;
    setStatus('Deleting tag...');
    await requestJson(`/api/tags/${encodeURIComponent(tagID)}`, { method: 'DELETE' });
    state.tagFilter = '';
    state.tagFilterIDs = [];
    state.tagFilterEntryCount = null;
    state.tagFilterPinned = false;
    elements.tagFilter.value = '';
    syncRenameTagButton();
    await refreshEntries();
    setStatus('Tag deleted');
  } catch (error) {
    syncRenameTagButton();
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
}

function applyDateRangeFilter() {
  const start = elements.dateRangeStart.value;
  const end = elements.dateRangeEnd.value;
  state.dateRangeStart = start;
  state.dateRangeEnd = end;
  state.selectedDate = null;
  state.selectedMonth = null;
  state.historyMonthDay = null;
  renderCalendar();
  refreshEntries();
}

function clearDateRangeFilter() {
  state.dateRangeStart = '';
  state.dateRangeEnd = '';
  elements.dateRangeStart.value = '';
  elements.dateRangeEnd.value = '';
}

function selectEntryDate(date) {
  if (state.dateRangeStart && state.dateRangeEnd) {
    clearDateRangeFilter();
  }

  if (!state.dateRangeStart) {
    state.dateRangeStart = date;
    elements.dateRangeStart.value = date;
  } else if (!state.dateRangeEnd) {
    state.dateRangeEnd = date;
    elements.dateRangeEnd.value = date;
  }

  applyDateRangeFilter();
}

function applyDescriptionFilter(description) {
  state.descriptionFilter = description.trim();
  state.tagFilter = '';
  state.tagFilterIDs = [];
  state.tagFilterEntryCount = null;
  state.tagFilterPinned = false;
  elements.tagFilter.value = state.descriptionFilter;
  elements.tagSuggestions.hidden = true;
  elements.tagSuggestions.innerHTML = '';
  refreshEntries();
}

function clearAllFilters() {
  state.tagFilter = '';
  state.tagFilterIDs = [];
  state.tagFilterEntryCount = null;
  state.tagFilterPinned = false;
  state.descriptionFilter = '';
  state.pinFilter = false;
  state.untaggedFilter = false;
  state.selectedDate = null;
  state.selectedMonth = null;
  state.historyMonthDay = null;
  clearDateRangeFilter();
  elements.tagFilter.value = '';
  syncRenameTagButton();
  syncPinFilterButton();
  syncUntaggedFilterButton();
  renderCalendar();
  refreshEntries();
}

function toggleTrashView() {
  state.trashMode = !state.trashMode;
  document.body.classList.toggle('trash-mode', state.trashMode);
  state.tagFilter = '';
  state.tagFilterIDs = [];
  state.tagFilterEntryCount = null;
  state.descriptionFilter = '';
  elements.tagFilter.value = '';
  syncRenameTagButton();
  elements.tagSuggestions.hidden = true;
  elements.tagSuggestions.innerHTML = '';
  elements.toggleTrash.setAttribute('aria-pressed', String(state.trashMode));
  const trashLabel = state.trashMode ? 'Back to Logs' : 'Trashed Logs';
  elements.toggleTrash.setAttribute('aria-label', trashLabel);
  elements.toggleTrash.title = trashLabel;
  elements.moreMenu.hidden = state.trashMode;
  elements.trashControlPanel.hidden = !state.trashMode;
  elements.newEntry.hidden = state.trashMode;
  elements.emptyTrash.hidden = !state.trashMode;
  refreshEntries();
}

function getFileNameFromPath(filePath) {
  const parts = String(filePath).split('/').filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : String(filePath);
}

function applyInlineTextFormat(prefix, suffix = prefix) {
  const textarea = elements.entryText;
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selectedText = value.slice(start, end);
  const isWrapped = selectedText.length > 0
    && value.slice(start - prefix.length, start) === prefix
    && value.slice(end, end + suffix.length) === suffix;
  let nextStart = start;
  let nextEnd = end;

  if (isWrapped) {
    textarea.value = `${value.slice(0, start - prefix.length)}${selectedText}${value.slice(end + suffix.length)}`;
    nextStart -= prefix.length;
    nextEnd -= prefix.length;
  } else {
    textarea.value = `${value.slice(0, start)}${prefix}${selectedText}${suffix}${value.slice(end)}`;
    if (selectedText) {
      nextStart += prefix.length;
      nextEnd += prefix.length;
    } else {
      nextStart += prefix.length;
      nextEnd = nextStart;
    }
  }

  textarea.focus();
  textarea.setSelectionRange(nextStart, nextEnd);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function applyLineTextFormat(prefixForLine, removePattern, replacePattern = null) {
  const textarea = elements.entryText;
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const firstLineStart = value.lastIndexOf('\n', start - 1) + 1;
  let blockEnd = value.indexOf('\n', end);
  if (start !== end && end > firstLineStart && value[end - 1] === '\n') {
    blockEnd = end - 1;
  }
  if (blockEnd === -1) blockEnd = value.length;

  const originalBlock = value.slice(firstLineStart, blockEnd);
  const lines = originalBlock.split('\n');
  const removeExisting = lines.every((line) => removePattern.test(line));
  const removedPrefixes = lines.map((line) => {
    if (removeExisting) return line.match(removePattern)[0];
    return replacePattern ? line.match(replacePattern)?.[0] ?? '' : '';
  });
  const insertedPrefixes = lines.map((_, index) => (removeExisting ? '' : prefixForLine(index)));
  const formattedLines = lines.map((line, index) => (
    `${insertedPrefixes[index]}${line.slice(removedPrefixes[index].length)}`
  ));
  const formattedBlock = formattedLines.join('\n');

  textarea.value = `${value.slice(0, firstLineStart)}${formattedBlock}${value.slice(blockEnd)}`;
  const lineOffsets = [];
  let offset = firstLineStart;
  for (const line of lines) {
    lineOffsets.push(offset);
    offset += line.length + 1;
  }
  const deltas = insertedPrefixes.map((prefix, index) => prefix.length - removedPrefixes[index].length);
  const adjustPosition = (position, includeLineStart) => position + deltas.reduce((total, delta, index) => {
    if (lineOffsets[index] < position) return total + delta;
    if (includeLineStart && lineOffsets[index] === position) return total + insertedPrefixes[index].length;
    return total;
  }, 0);

  if (start === end) {
    const lineIndex = lineOffsets.reduce((current, lineOffset, index) => (
      lineOffset <= start ? index : current
    ), 0);
    const relativePosition = start - lineOffsets[lineIndex];
    const nextCaret = relativePosition <= removedPrefixes[lineIndex].length
      ? lineOffsets[lineIndex] + insertedPrefixes[lineIndex].length
      : start + deltas[lineIndex];
    textarea.setSelectionRange(nextCaret, nextCaret);
  } else {
    textarea.setSelectionRange(
      adjustPosition(start, true),
      adjustPosition(end, false),
    );
  }

  textarea.focus();
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function applyEntryTextFormat(command) {
  if (command === 'bold') {
    applyInlineTextFormat('**');
  } else if (command === 'italic') {
    applyInlineTextFormat('*');
  } else if (command === 'bullet') {
    applyLineTextFormat(() => '- ', /^[-*] /);
  } else if (command === 'numbered') {
    applyLineTextFormat((index) => `${index + 1}. `, /^\d+\. /);
  } else if (command === 'quote') {
    applyLineTextFormat(() => '> ', /^>\s?/);
  } else if (command === 'code') {
    applyTextBlockFormat();
  } else if (command === 'heading') {
    applyLineTextFormat(() => '### ', /^### /);
  }
}

function applyTextBlockFormat() {
  const textarea = elements.entryText;
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;

  const lines = value.split('\n');
  const fenceLines = [];
  let offset = 0;
  lines.forEach((line, index) => {
    if (/^```(?:text)?$/i.test(line.trim())) {
      fenceLines.push({
        index,
        start: offset,
        end: offset + line.length,
      });
    }
    offset += line.length + 1;
  });

  for (let index = 0; index + 1 < fenceLines.length; index += 2) {
    const opening = fenceLines[index];
    const closing = fenceLines[index + 1];
    const contentStart = opening.end + 1;
    const contentEnd = closing.start;
    // The insertion point is the anchor for the toggle. If it is inside a
    // fenced block, remove that block even when the selection extends beyond
    // the block boundaries.
    if (start < contentStart || start > contentEnd) continue;

    const openingRemoveEnd = Math.min(value.length, opening.end + 1);
    const closingRemoveStart = closing.start > 0 && value[closing.start - 1] === '\n'
      ? closing.start - 1
      : closing.start;
    const closingRemoveEnd = closing.end;
    const removals = [
      { start: closingRemoveStart, end: closingRemoveEnd },
      { start: opening.start, end: openingRemoveEnd },
    ];
    let updated = value;
    let nextStart = start;
    let nextEnd = end;
    removals.forEach(({ start: removeStart, end: removeEnd }) => {
      const amount = removeEnd - removeStart;
      updated = `${updated.slice(0, removeStart)}${updated.slice(removeEnd)}`;
      const adjust = (position) => {
        if (position <= removeStart) return position;
        if (position >= removeEnd) return position - amount;
        return removeStart;
      };
      nextStart = adjust(nextStart);
      nextEnd = adjust(nextEnd);
    });
    textarea.value = updated;
    textarea.focus();
    textarea.setSelectionRange(nextStart, nextEnd);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }

  let wrapStart = start;
  let wrapEnd = end;
  const hadSelection = start !== end;
  if (!hadSelection) {
    wrapStart = value.lastIndexOf('\n', start - 1) + 1;
    wrapEnd = value.indexOf('\n', start);
    if (wrapEnd < 0) wrapEnd = value.length;
  } else {
    wrapStart = value.lastIndexOf('\n', start - 1) + 1;
    wrapEnd = value.indexOf('\n', end);
    if (wrapEnd < 0) wrapEnd = value.length;
  }
  const selectedText = value.slice(wrapStart, wrapEnd);
  const content = selectedText || '';
  const replacement = '```text\n' + content + '\n```';
  textarea.value = `${value.slice(0, wrapStart)}${replacement}${value.slice(wrapEnd)}`;
  const cursor = hadSelection ? wrapStart + replacement.length : wrapStart + '```text\n'.length;
  const selectionStart = hadSelection ? wrapStart + '```text\n'.length : cursor;
  const selectionEnd = hadSelection ? selectionStart + selectedText.length : cursor;
  textarea.focus();
  textarea.setSelectionRange(selectionStart, selectionEnd);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function insertImageHolder() {
  const holder = '[img ]';
  const textarea = elements.entryText;
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  textarea.value = `${value.slice(0, start)}${holder}${value.slice(end)}`;
  const caret = start + holder.length - 1;
  textarea.focus();
  textarea.setSelectionRange(caret, caret);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function normalizeImageHolders(text) {
  let imageNumber = 0;
  return String(text ?? '').replace(/\[img(?:\s+\d*)?\]/gi, () => `[img ${++imageNumber}]`);
}

function getRichEditorSelection() {
  elements.entryPreview.focus();
  const selection = window.getSelection();
  if (state.entryPreviewSelectionRange) {
    selection.removeAllRanges();
    selection.addRange(state.entryPreviewSelectionRange);
    state.entryPreviewSelectionRange = null;
  }

  if (!selection.rangeCount
    || !elements.entryPreview.contains(selection.getRangeAt(0).commonAncestorContainer)) {
    const range = document.createRange();
    range.selectNodeContents(elements.entryPreview);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return selection;
}

function getRichEditorLine(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  const line = element?.closest('[data-rich-line]');
  return line && elements.entryPreview.contains(line) ? line : null;
}

function getRichEditorLineBlock(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  const line = element?.closest('[data-rich-line], [data-rich-blank-line]');
  return line && elements.entryPreview.contains(line) ? line : null;
}

function normalizeRichEditorLines() {
  const editor = elements.entryPreview;
  const looseTextNodes = Array.from(editor.childNodes)
    .filter((node) => node.nodeType === 3 && node.nodeValue.trim());
  if (looseTextNodes.length > 0) {
    const line = document.createElement('p');
    line.className = 'entry-rich-editor-line';
    line.dataset.richLine = '';
    line.dataset.richFormat = 'normal';
    looseTextNodes.forEach((node) => line.append(node));
    editor.append(line);
  }

  let orderedIndex = 0;
  Array.from(editor.children).forEach((line) => {
    if (line.hasAttribute('data-rich-blank-line')
      && (line.textContent.trim() || line.querySelector('[data-image-marker]'))) {
      line.removeAttribute('data-rich-blank-line');
      line.classList.remove('entry-rich-blank-line');
      line.dataset.richLine = '';
      line.dataset.richFormat = 'normal';
    }
    if (!line.hasAttribute('data-rich-line') && !line.hasAttribute('data-rich-blank-line')) {
      line.classList.add('entry-rich-editor-line');
      line.dataset.richLine = '';
      line.dataset.richFormat = 'normal';
    }
    if (line.hasAttribute('data-rich-line')) {
      line.classList.add('entry-rich-editor-line');
      if (!line.dataset.richFormat) line.dataset.richFormat = 'normal';
      if (line.dataset.richFormat === 'numbered') {
        line.dataset.richNumber = String(++orderedIndex);
      } else {
        orderedIndex = 0;
        line.removeAttribute('data-rich-number');
      }
    } else {
      orderedIndex = 0;
    }
  });
}

function mergeRichEditorLineBackward(event) {
  if (event.inputType && event.inputType !== 'deleteContentBackward') return false;

  const selection = window.getSelection();
  if (!selection?.rangeCount || !selection.isCollapsed) return false;
  const selectionRange = selection.getRangeAt(0);
  if (!elements.entryPreview.contains(selectionRange.commonAncestorContainer)) return false;

  const line = getRichEditorLineBlock(selection.anchorNode);
  const previousLine = line?.previousElementSibling;
  if (!line || !previousLine) return false;

  const beforeCaret = document.createRange();
  beforeCaret.selectNodeContents(line);
  beforeCaret.setEnd(selection.anchorNode, selection.anchorOffset);
  if (beforeCaret.toString().length > 0) return false;

  event.preventDefault();
  const undoSnapshot = elements.entryText.value;

  const currentNodes = Array.from(line.childNodes);
  const isEmptyLine = !line.textContent && currentNodes.every((node) => (
    node.nodeType !== 1 || node.tagName.toLowerCase() === 'br'
  ));
  const firstMergedNode = currentNodes.find((node) => (
    node.nodeType === Node.TEXT_NODE || node.nodeType === Node.ELEMENT_NODE
  ));
  const previousWasBlank = previousLine.hasAttribute('data-rich-blank-line')
    || (!previousLine.textContent && previousLine.querySelector('br'));
  if (previousWasBlank) previousLine.replaceChildren();
  if (!isEmptyLine) {
    currentNodes.forEach((node) => previousLine.append(node));
  }
  line.remove();

  previousLine.removeAttribute('data-rich-blank-line');
  previousLine.classList.remove('entry-rich-blank-line');
  previousLine.classList.add('entry-rich-editor-line');
  previousLine.dataset.richLine = '';
  if (!previousLine.dataset.richFormat) previousLine.dataset.richFormat = 'normal';

  const nextSelection = document.createRange();
  if (!isEmptyLine && firstMergedNode) {
    nextSelection.setStart(firstMergedNode, 0);
  } else {
    nextSelection.selectNodeContents(previousLine);
    nextSelection.collapse(false);
  }
  nextSelection.collapse(true);
  const restoreCaret = () => {
    if (!elements.entryPreview.contains(previousLine)) return;
    const currentSelection = window.getSelection();
    currentSelection.removeAllRanges();
    currentSelection.addRange(nextSelection);
  };
  restoreCaret();
  dispatchRichEditorInput();
  if (state.entryTextUndoHistory[state.entryTextUndoHistory.length - 1] !== undoSnapshot) {
    state.entryTextUndoHistory.push(undoSnapshot);
  }
  state.entryTextLastValue = elements.entryText.value;
  window.requestAnimationFrame(restoreCaret);
  updateRichToolbarStatus();
  return true;
}

function mergeRichEditorLineForward(event) {
  if (event.inputType && event.inputType !== 'deleteContentForward') return false;

  const selection = window.getSelection();
  if (!selection?.rangeCount || !selection.isCollapsed) return false;
  const selectionRange = selection.getRangeAt(0);
  if (!elements.entryPreview.contains(selectionRange.commonAncestorContainer)) return false;

  const line = getRichEditorLineBlock(selection.anchorNode);
  const nextLine = line?.nextElementSibling;
  if (!line || !nextLine) return false;

  const afterCaret = document.createRange();
  afterCaret.selectNodeContents(line);
  afterCaret.setStart(selection.anchorNode, selection.anchorOffset);
  if (afterCaret.toString().length > 0) return false;

  event.preventDefault();
  const undoSnapshot = elements.entryText.value;

  const currentNodes = Array.from(line.childNodes);
  const nextNodes = Array.from(nextLine.childNodes);
  const currentWasBlank = !line.textContent && currentNodes.every((node) => (
    node.nodeType !== Node.ELEMENT_NODE || node.tagName.toLowerCase() === 'br'
  ));
  const nextIsEmpty = !nextLine.textContent && nextNodes.every((node) => (
    node.nodeType !== Node.ELEMENT_NODE || node.tagName.toLowerCase() === 'br'
  ));
  const firstNextNode = nextNodes.find((node) => (
    node.nodeType === Node.TEXT_NODE || node.nodeType === Node.ELEMENT_NODE
  ));
  const currentChildCount = currentWasBlank ? 0 : currentNodes.length;

  if (currentWasBlank) line.replaceChildren();
  if (!nextIsEmpty) nextNodes.forEach((node) => line.append(node));
  nextLine.remove();

  line.removeAttribute('data-rich-blank-line');
  line.classList.remove('entry-rich-blank-line');
  line.classList.add('entry-rich-editor-line');
  line.dataset.richLine = '';
  if (!line.dataset.richFormat) line.dataset.richFormat = 'normal';

  const nextSelection = document.createRange();
  if (!nextIsEmpty && firstNextNode) {
    nextSelection.setStart(
      currentWasBlank ? firstNextNode : line,
      currentWasBlank ? 0 : currentChildCount,
    );
  } else {
    nextSelection.selectNodeContents(line);
    nextSelection.collapse(false);
  }
  nextSelection.collapse(true);
  const restoreCaret = () => {
    if (!elements.entryPreview.contains(line)) return;
    const currentSelection = window.getSelection();
    currentSelection.removeAllRanges();
    currentSelection.addRange(nextSelection);
  };
  restoreCaret();
  dispatchRichEditorInput();
  if (state.entryTextUndoHistory[state.entryTextUndoHistory.length - 1] !== undoSnapshot) {
    state.entryTextUndoHistory.push(undoSnapshot);
  }
  state.entryTextLastValue = elements.entryText.value;
  window.requestAnimationFrame(restoreCaret);
  updateRichToolbarStatus();
  return true;
}

function dispatchRichEditorInput() {
  elements.entryPreview.dispatchEvent(new Event('input', { bubbles: true }));
}

function insertRichEditorPlainText(text, selectionRange) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length === 1) {
    selectionRange.deleteContents();
    const textNode = document.createTextNode(lines[0]);
    selectionRange.insertNode(textNode);
    selectionRange.setStartAfter(textNode);
    selectionRange.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(selectionRange);
    return true;
  }

  const getLineBlock = (node) => {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    const line = element?.closest('[data-rich-line], [data-rich-blank-line]');
    return line && elements.entryPreview.contains(line) ? line : null;
  };
  const startLine = getLineBlock(selectionRange.startContainer);
  const endLine = getLineBlock(selectionRange.endContainer);
  if (!startLine || !endLine) return false;

  const prefixRange = document.createRange();
  prefixRange.selectNodeContents(startLine);
  if (startLine.contains(selectionRange.startContainer)) {
    prefixRange.setEnd(selectionRange.startContainer, selectionRange.startOffset);
  } else {
    prefixRange.setEnd(startLine, 0);
  }
  const suffixRange = document.createRange();
  suffixRange.selectNodeContents(endLine);
  if (endLine.contains(selectionRange.endContainer)) {
    suffixRange.setStart(selectionRange.endContainer, selectionRange.endOffset);
  } else {
    suffixRange.setStart(endLine, endLine.childNodes.length);
  }
  const prefix = prefixRange.cloneContents();
  const suffix = endLine.hasAttribute('data-rich-blank-line')
    ? document.createDocumentFragment()
    : suffixRange.cloneContents();

  // When the selection is inside one line, do not remove following editor
  // lines. They are outside the pasted selection and must remain untouched.
  if (startLine !== endLine) {
    let sibling = startLine.nextElementSibling;
    while (sibling) {
      const nextSibling = sibling.nextElementSibling;
      sibling.remove();
      if (sibling === endLine) break;
      sibling = nextSibling;
    }
  }

  startLine.replaceChildren(prefix);
  startLine.removeAttribute('data-rich-blank-line');
  startLine.classList.remove('entry-rich-blank-line');
  startLine.dataset.richLine = '';
  if (!startLine.dataset.richFormat) startLine.dataset.richFormat = 'normal';
  startLine.classList.add('entry-rich-editor-line');

  let currentLine = startLine;
  let caretNode = currentLine;
  let caretOffset = currentLine.childNodes.length;
  lines.forEach((lineText, index) => {
    if (index > 0) {
      const newLine = document.createElement('p');
      newLine.className = 'entry-rich-editor-line';
      newLine.dataset.richLine = '';
      newLine.dataset.richFormat = 'normal';
      currentLine.after(newLine);
      currentLine = newLine;
    }

    if (lineText) {
      const pastedText = document.createTextNode(lineText);
      currentLine.append(pastedText);
      caretNode = pastedText;
      caretOffset = lineText.length;
    } else {
      caretNode = currentLine;
      caretOffset = currentLine.childNodes.length;
    }

    if (index === lines.length - 1) {
      currentLine.append(suffix);
    } else if (!lineText) {
      currentLine.append(document.createElement('br'));
    }
  });

  const range = document.createRange();
  range.setStart(caretNode, caretOffset);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

function applyRichLineListFormat(format) {
  normalizeRichEditorLines();
  const selection = getRichEditorSelection();
  const range = selection.getRangeAt(0);
  let activeLine = getRichEditorLine(selection.anchorNode)
    || getRichEditorLineBlock(selection.anchorNode);
  if (activeLine?.hasAttribute('data-rich-blank-line')) {
    activeLine.removeAttribute('data-rich-blank-line');
    activeLine.classList.remove('entry-rich-blank-line');
    activeLine.dataset.richLine = '';
    activeLine.dataset.richFormat = 'normal';
  }
  const lines = selection.isCollapsed
    ? [activeLine].filter(Boolean)
    : Array.from(elements.entryPreview.children).filter((line) => (
      line.hasAttribute('data-rich-line') && range.intersectsNode(line)
    ));
  if (lines.length === 0) return;

  const removeFormat = lines.every((line) => line.dataset.richFormat === format);
  lines.forEach((line) => {
    line.dataset.richFormat = removeFormat ? 'normal' : format;
  });
  dispatchRichEditorInput();
  updateRichToolbarStatus();
}

function getRichLineSelectionRange(selectionRange, line) {
  if (!selectionRange.intersectsNode(line)) return null;

  const lineRange = document.createRange();
  lineRange.selectNodeContents(line);
  const range = selectionRange.cloneRange();
  if (range.compareBoundaryPoints(Range.START_TO_START, lineRange) < 0) {
    range.setStart(line, 0);
  }
  if (range.compareBoundaryPoints(Range.END_TO_END, lineRange) > 0) {
    range.setEnd(line, line.childNodes.length);
  }
  if (range.collapsed || !range.toString()) return null;

  const getTextOffset = (container, offset) => {
    const prefixRange = document.createRange();
    prefixRange.selectNodeContents(line);
    prefixRange.setEnd(container, offset);
    return prefixRange.toString().length;
  };
  return {
    line,
    range,
    startOffset: getTextOffset(range.startContainer, range.startOffset),
    endOffset: getTextOffset(range.endContainer, range.endOffset),
  };
}

function isRichLineRangeFormatted({ line, startOffset, endOffset }, selector) {
  const textNodes = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let hasText = false;
  let fullyFormatted = true;
  let textOffset = 0;
  let textNode = textNodes.nextNode();
  while (textNode) {
    const nodeStart = textOffset;
    const nodeEnd = nodeStart + textNode.nodeValue.length;
    if (nodeEnd > startOffset && nodeStart < endOffset) {
      hasText = true;
      if (!textNode.parentElement?.closest(selector)) fullyFormatted = false;
    }
    textOffset = nodeEnd;
    textNode = textNodes.nextNode();
  }
  return hasText && fullyFormatted;
}

function unwrapRichFormatElements(container, selector) {
  for (const element of container.querySelectorAll(selector)) {
    const parent = element.parentNode;
    while (element.firstChild) parent.insertBefore(element.firstChild, element);
    element.remove();
  }
}

function getRichLineTextPoint(line, offset) {
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let lastTextNode = null;
  let textNode = walker.nextNode();
  while (textNode) {
    lastTextNode = textNode;
    if (remaining < textNode.nodeValue.length) return [textNode, remaining];
    remaining -= textNode.nodeValue.length;
    textNode = walker.nextNode();
  }
  return lastTextNode
    ? [lastTextNode, lastTextNode.nodeValue.length]
    : [line, line.childNodes.length];
}

function getRichLineTextRange(line, startOffset, endOffset) {
  const [startNode, start] = getRichLineTextPoint(line, startOffset);
  const [endNode, end] = getRichLineTextPoint(line, endOffset);
  const range = document.createRange();
  range.setStart(startNode, start);
  range.setEnd(endNode, end);
  return range;
}

function getRichLineTextOffsetBefore(line, element) {
  const range = document.createRange();
  range.selectNodeContents(line);
  range.setEndBefore(element);
  return range.toString().length;
}

function removeRichFormatFromRange(line, startOffset, endOffset, selector) {
  const wrappers = Array.from(line.querySelectorAll(selector)).filter((wrapper) => (
    !wrapper.parentElement.closest(selector)
  ));
  const hasContent = (fragment) => (
    fragment.textContent.length > 0 || fragment.querySelector('br, [data-image-marker]')
  );
  wrappers.forEach((wrapper) => {
    const wrapperStart = getRichLineTextOffsetBefore(line, wrapper);
    const wrapperEnd = wrapperStart + wrapper.textContent.length;
    const overlapStart = Math.max(startOffset, wrapperStart);
    const overlapEnd = Math.min(endOffset, wrapperEnd);
    if (overlapStart >= overlapEnd) return;
    const [startNode, start] = getRichLineTextPoint(wrapper, overlapStart - wrapperStart);
    const [endNode, end] = getRichLineTextPoint(wrapper, overlapEnd - wrapperStart);
    const overlap = document.createRange();
    overlap.setStart(startNode, start);
    overlap.setEnd(endNode, end);

    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(wrapper);
    beforeRange.setEnd(startNode, start);
    const afterRange = document.createRange();
    afterRange.selectNodeContents(wrapper);
    afterRange.setStart(endNode, end);
    const before = beforeRange.cloneContents();
    const selected = overlap.cloneContents();
    const after = afterRange.cloneContents();
    unwrapRichFormatElements(selected, selector);

    const replacement = document.createDocumentFragment();
    if (hasContent(before)) {
      const beforeWrapper = wrapper.cloneNode(false);
      beforeWrapper.append(before);
      replacement.append(beforeWrapper);
    }
    replacement.append(selected);
    if (hasContent(after)) {
      const afterWrapper = wrapper.cloneNode(false);
      afterWrapper.append(after);
      replacement.append(afterWrapper);
    }
    wrapper.replaceWith(replacement);
  });
}

function applyRichInlineFormat(format) {
  const selection = getRichEditorSelection();
  if (selection.isCollapsed
    || !elements.entryPreview.contains(selection.getRangeAt(0).commonAncestorContainer)) return;

  const selector = format === 'bold' ? 'strong, b' : 'em, i';
  const selectionRange = selection.getRangeAt(0);
  const selectedLines = Array.from(elements.entryPreview.children)
    .map((line) => getRichLineSelectionRange(selectionRange, line))
    .filter(Boolean);
  if (selectedLines.length === 0) return;

  const removeFormat = selectedLines.every((selectedLine) => (
    isRichLineRangeFormatted(selectedLine, selector)
  ));
  selectedLines.reverse().forEach(({ line, startOffset, endOffset }) => {
    if (removeFormat) {
      removeRichFormatFromRange(line, startOffset, endOffset, selector);
    } else {
      removeRichFormatFromRange(line, startOffset, endOffset, selector);
      const textRange = getRichLineTextRange(line, startOffset, endOffset);
      if (textRange.collapsed) return;
      const fragment = textRange.extractContents();
      const formatted = document.createElement(format === 'bold' ? 'strong' : 'em');
      formatted.append(fragment);
      textRange.insertNode(formatted);
    }
  });
  const firstLine = selectedLines[selectedLines.length - 1];
  const lastLine = selectedLines[0];
  const [startNode, startOffset] = getRichLineTextPoint(firstLine.line, firstLine.startOffset);
  const [endNode, endOffset] = getRichLineTextPoint(lastLine.line, lastLine.endOffset);
  const updatedRange = document.createRange();
  updatedRange.setStart(startNode, startOffset);
  updatedRange.setEnd(endNode, endOffset);
  selection.removeAllRanges();
  selection.addRange(updatedRange);
  dispatchRichEditorInput();
  updateRichToolbarStatus();
}

function updateRichToolbarStatus() {
  const buttons = elements.entryFormattingToolbar.querySelectorAll('button[data-format-command]');
  if (!state.entryPreviewMode) {
    buttons.forEach((button) => button.setAttribute('aria-pressed', 'false'));
    return;
  }
  if (elements.entryFormattingToolbar.contains(document.activeElement)) return;

  const selection = window.getSelection();
  const selectionInEditor = selection?.rangeCount
    && elements.entryPreview.contains(selection.getRangeAt(0).commonAncestorContainer);
  const line = selectionInEditor ? getRichEditorLine(selection.anchorNode) : null;
  const lineFormat = line?.dataset.richFormat || 'normal';
  const anchorElement = selection?.anchorNode?.nodeType === 1
    ? selection.anchorNode
    : selection?.anchorNode?.parentElement;
  const inlineFormats = {
    bold: Boolean(anchorElement?.closest('strong, b')),
    italic: Boolean(anchorElement?.closest('em, i')),
    bullet: lineFormat === 'bullet',
    numbered: lineFormat === 'numbered',
    quote: lineFormat === 'quote',
  };
  buttons.forEach((button) => {
    button.setAttribute(
      'aria-pressed',
      String(inlineFormats[button.dataset.formatCommand] || false),
    );
  });
}

function setEntryPreviewMode(isPreview, focusEditor = true, syncVisualText = true) {
  const activeEditor = state.entryPreviewMode ? elements.entryPreview : elements.entryText;
  const synchronizedHeight = focusEditor
    ? `${Math.ceil(activeEditor.getBoundingClientRect().height)}px`
    : '';
  if (isPreview) {
    state.entryPreviewTextDirty = false;
    state.entryPreviewSelectionRange = null;
  } else if (state.entryPreviewMode && syncVisualText && state.entryPreviewTextDirty) {
    elements.entryText.value = serializeRichTextEditor(elements.entryPreview);
  }

  state.entryPreviewMode = isPreview;
  elements.entryText.hidden = isPreview;
  elements.entryText.required = !isPreview;
  elements.entryPreview.hidden = !isPreview;
  elements.entryFormattingToolbar.hidden = isPreview;
  elements.entryPreview.contentEditable = 'false';
  elements.entryText.style.height = isPreview ? '' : synchronizedHeight;
  elements.entryPreview.style.height = isPreview ? synchronizedHeight : '';
  elements.entryPreviewToggle.textContent = isPreview ? 'Raw text' : 'Preview';
  elements.entryPreviewToggle.setAttribute('aria-pressed', String(isPreview));

  if (isPreview) {
    elements.entryPreview.innerHTML = renderRichTextHtml(elements.entryText.value);
    elements.entrySubmit.disabled = elements.entryText.value.length === 0;
    elements.entryPreview.scrollTop = 0;
    return;
  }

  elements.entryPreview.innerHTML = '';
  updateRichToolbarStatus();
  if (focusEditor) {
    elements.entryText.focus();
    elements.entryText.setSelectionRange(0, 0);
  }
  elements.entryText.scrollTop = 0;
  state.entryPreviewTextDirty = false;
  if (!state.entrySubmitting) elements.entrySubmit.disabled = false;
}

function resetEntryTextUndoHistory() {
  state.entryTextLastValue = elements.entryText.value;
  state.entryTextUndoHistory = [];
}

function recordEntryTextInput(value) {
  if (state.entryTextLastValue === null) {
    state.entryTextLastValue = value;
    return;
  }
  if (value === state.entryTextLastValue) return;
  state.entryTextUndoHistory.push(state.entryTextLastValue);
  if (state.entryTextUndoHistory.length > 100) state.entryTextUndoHistory.shift();
  state.entryTextLastValue = value;
}

function undoLastEntryTextInput() {
  if (state.entryTextUndoHistory.length === 0) return false;

  const previousValue = state.entryTextUndoHistory.pop();
  state.entryTextLastValue = previousValue;
  elements.entryText.value = previousValue;

  elements.entryText.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

function undoRichEditorChange() {
  const beforeValue = elements.entryText.value;
  const nativeUndoApplied = document.execCommand?.('undo') === true;
  if (nativeUndoApplied && elements.entryText.value !== beforeValue) return true;
  return elements.entryText.value !== beforeValue || undoLastEntryTextInput();
}

function undoFromOptionZ() {
  if (!undoLastEntryTextInput()) undoRichEditorChange();
}

function isOptionZKey(event) {
  const isZ = event.code === 'KeyZ'
    || event.key === 'z'
    || event.key === 'Z'
    || event.key === 'Ω';
  return isZ
    && (event.altKey || event.key === 'Ω')
    && !event.ctrlKey
    && !event.metaKey;
}

function syncEntryFormMode() {
  const isEdit = state.entryFormMode === 'edit';
  elements.entryTitle.textContent = isEdit ? 'Edit Log' : 'New Log';
  elements.entryAddImages.hidden = isEdit || Boolean(state.importBatch);
  elements.entryTagsField.hidden = false;
  elements.entryTagInput.hidden = isEdit;
  elements.entryTagSuggestions.hidden = isEdit;
  elements.entryEditTagsReadonly.hidden = !isEdit;
  elements.entryEditImages.hidden = state.entryFormMode === 'create';
  elements.entrySubmit.textContent = isEdit ? 'Save' : 'Submit';
  syncImportNavigation();

  if (isEdit) {
    elements.entryHeaderActions.append(elements.entryAddImages, elements.entrySubmit, elements.closeEntry);
    elements.entryHeaderActions.hidden = false;
    elements.entryFormActions.hidden = true;
    return;
  }

  elements.entryAddImages.hidden = false;
  elements.entryHeaderActions.append(elements.entryAddImages, elements.closeEntry);
  elements.entryFormActions.append(elements.entrySubmit);
  elements.entryHeaderActions.hidden = false;
  elements.entryFormActions.hidden = false;
}

function clearSelectedMediaItems() {
  for (const item of state.entrySelectedMediaItems) {
    if (item.previewUrl) {
      URL.revokeObjectURL(item.previewUrl);
    }
  }

  state.entrySelectedMediaItems = [];
}

function clearImportQueue() {
  state.importQueue = [];
  state.importBatch = null;
  syncImportNavigation();
}

function syncImportNavigation() {
  const active = state.entryFormMode === 'create' && state.importBatch;
  elements.entryImportNavigation.hidden = !active;
  elements.entryImportSubmitAll.hidden = !active;
  if (!active) return;
  elements.entryImportProgress.textContent = `Import ${state.importBatch.index + 1} of ${state.importBatch.total}`;
  elements.entryImportPrevious.disabled = state.importBatch.index <= 0;
  elements.entryImportNext.disabled = state.importBatch.index >= state.importBatch.total - 1;
  elements.entryImportSubmitAll.disabled = state.entrySubmitting;
}

function saveCurrentImportDraft() {
  if (!state.importBatch || !state.importBatch.loaded || state.entryFormMode !== 'create') return;
  const imported = state.importQueue[state.importBatch.index];
  if (!imported) return;
  imported.markdown = elements.entryText.value;
  imported.date = elements.entryDateInput.value;
  imported.tags = elements.entryTagInput.value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function loadImportedLogAt(index) {
  const imported = state.importQueue[index];
  if (!imported) return false;
  saveCurrentImportDraft();
  state.importBatch.index = index;
  state.importBatch.loaded = true;
  const importedTags = Array.isArray(imported.tags)
    ? imported.tags.map((tag) => String(tag).trim()).filter(Boolean)
    : [];

  resetEntryForm('create');
  elements.entryText.value = imported.markdown;
  resetEntryTextUndoHistory();
  elements.entryDateInput.value = imported.date || formatDate(new Date());
  elements.entryTagInput.value = importedTags.join(', ');
  const currentNumber = state.importBatch
    ? state.importBatch.index + 1
    : null;
  if (state.importBatch) {
    elements.entryTitle.textContent = 'Imported Log';
  }
  appendSelectedMediaFiles(imported.attachments);
  state.entryFormDirty = true;
  openDialog(elements.entryBackdrop);
  elements.entryTagInput.value = importedTags.join(', ');
  setStatus(state.importBatch
    ? `Reviewing imported Log ${currentNumber} of ${state.importBatch.total}. Submit to save or Cancel to skip.`
    : 'Review the imported Log before saving.');
  syncImportNavigation();
  return true;
}

function loadNextImportedLog() {
  if (!state.importBatch) return false;
  return loadImportedLogAt(state.importBatch.index + 1);
}

function clearImageDialogItems() {
  if (Array.isArray(state.entryImageDialogItems)) {
    for (const item of state.entryImageDialogItems) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
  }
  state.entryImageDialogItems = null;
}

function resetEntryForm(mode = 'create') {
  elements.entryForm.reset();
  resetEntryTextUndoHistory();
  state.entryFormMode = mode;
  state.entryFormEntryId = null;
  elements.entryTagSuggestions.innerHTML = '';
  clearImageDialogItems();
  clearSelectedMediaItems();
  elements.entryMediaItems.value = '[]';
  elements.entryMediaFiles.value = '';
  syncEntryFormMode();

  if (mode === 'create') {
    elements.entryDateInput.value = formatDate(new Date());
  }

  elements.entryEditImages.hidden = true;
  elements.entryEditImages.innerHTML = '';
  renderPhotoSelectionQueue();
  state.entryFormDirty = false;
}

function closeEntryDialogWithConfirmation(confirmChanges = true) {
  if (confirmChanges
    && state.entryFormMode === 'edit'
    && state.entryFormDirty
    && !window.confirm('Discard unsaved changes to this Log?')) {
    return false;
  }
  closeDialog(elements.entryBackdrop);
  if (state.importBatch && state.importBatch.index < state.importBatch.total - 1) {
    resetEntryForm('create');
    loadNextImportedLog();
    return true;
  }
  clearImportQueue();
  resetEntryForm('create');
  return true;
}

function syncSelectedMediaItems() {
  elements.entryMediaItems.value = JSON.stringify(
    state.entrySelectedMediaItems.map((item) =>
      item.kind === 'existing'
        ? { type: 'existing', file_path: item.filePath }
        : { type: 'upload' },
    ),
  );
}

function getEntryPhotoSelection() {
  return {
    items: state.entryImageDialogItems ?? state.entrySelectedMediaItems,
    mediaInput: elements.entryMediaItems,
    selection: elements.entryPhotoSelection,
  };
}

function renderPhotoSelectionQueue() {
  const { items, selection } = getEntryPhotoSelection();
  if (!selection) return;

  const hasSelection = items.length > 0;
  elements.imageAdd.hidden = !hasSelection;
  elements.imageAdd.disabled = !hasSelection || state.detailImagesSubmitting;
  if (items.length === 0) {
    selection.innerHTML = '';
    renderEntryEditImages();
    return;
  }

  selection.innerHTML = items
    .map((item, index) => {
      const safePath = escapeHtml(item.previewUrl || item.filePath);
      return `
        <article class="selected-photo-card" data-selection-index="${index}">
          <img class="selected-photo-thumb" src="${safePath}" alt="">
          <button class="selected-photo-remove" type="button" data-remove-selection-index="${index}" aria-label="Remove selected image"${state.detailImagesSubmitting ? ' disabled' : ''}>×</button>
        </article>
      `;
    })
    .join('');
  renderEntryEditImages();
}

function syncPhotoSelectionQueue() {
  syncSelectedMediaItems();
  renderPhotoSelectionQueue();
}

function createSelectedMediaItem(file) {
  return {
    kind: 'pending',
    file,
    previewUrl: URL.createObjectURL(file),
    label: file.name,
  };
}

function appendSelectedMediaFiles(files) {
  if (files.length > 0) {
    elements.favoritePhotoPicker.hidden = true;
    elements.imagePick.setAttribute('aria-expanded', 'false');
  }

  const items = getEntryPhotoSelection().items;
  const existingKeys = new Set();
  const uploadKeys = new Set();

  for (const item of items) {
    if (item.kind === 'existing') {
      existingKeys.add(item.filePath);
    } else {
      uploadKeys.add(`${item.file.name}::${item.file.size}::${item.file.lastModified}`);
    }
  }

  for (const file of files) {
    const item = createSelectedMediaItem(file);
    if (item.kind === 'existing') {
      if (existingKeys.has(item.filePath)) continue;
      existingKeys.add(item.filePath);
    } else {
      const uploadKey = `${item.file.name}::${item.file.size}::${item.file.lastModified}`;
      if (uploadKeys.has(uploadKey)) {
        URL.revokeObjectURL(item.previewUrl);
        continue;
      }
      uploadKeys.add(uploadKey);
    }

    items.push(item);
    state.entryFormDirty = true;
  }

  syncPhotoSelectionQueue();
}

function removePhotoSelectionIndex(index) {
  if (state.detailImagesSubmitting) return;
  const items = getEntryPhotoSelection().items;
  const item = items[index];
  if (!item) return;
  if (item.previewUrl) {
    URL.revokeObjectURL(item.previewUrl);
  }
  items.splice(index, 1);
  state.entryFormDirty = true;
  syncPhotoSelectionQueue();
  if (!elements.favoritePhotoPicker.hidden) {
    renderFavoritePhotoOptions();
  }
}

function setupPhotoSelectionQueue() {
  const { selection } = getEntryPhotoSelection();
  if (!selection) return;

  selection.addEventListener('click', (event) => {
    const removeButton = event.target.closest('[data-remove-selection-index]');
    if (!removeButton) return;

    removePhotoSelectionIndex(Number(removeButton.dataset.removeSelectionIndex));
  });

  elements.entryEditImages.addEventListener('click', (event) => {
    const confirmDeleteButton = event.target.closest('[data-confirm-delete-photo]');
    if (confirmDeleteButton) {
      event.stopPropagation();
      void deleteDetailPhoto(Number(confirmDeleteButton.dataset.confirmDeletePhoto));
      return;
    }
    const cancelDeleteButton = event.target.closest('[data-cancel-delete-photo]');
    if (cancelDeleteButton) {
      event.stopPropagation();
      cancelDeleteDetailPhoto();
      return;
    }
    const deleteButton = event.target.closest('[data-delete-photo-id]');
    if (deleteButton) {
      event.stopPropagation();
      requestDeleteDetailPhoto(Number(deleteButton.dataset.deletePhotoId), deleteButton);
      return;
    }
    const removeButton = event.target.closest('[data-inline-remove-selection-index]');
    if (!removeButton) return;

    removePhotoSelectionIndex(Number(removeButton.dataset.inlineRemoveSelectionIndex));
  });
}

async function loadUploadCatalog(forceRefresh = false) {
  if (!forceRefresh && state.uploadCatalogByKey.size > 0) {
    return;
  }

  const data = await requestJson('/api/uploads');
  const files = Array.isArray(data.files) ? data.files : [];
  state.uploadCatalogByKey = new Map(
    files.map((file) => [
      file.file_path,
      file,
    ]),
  );
}

function renderDetailPhotoCards(photos, { interactive = true, showNumbers = false, draggable = interactive, showDelete = interactive, showPin = !interactive } = {}) {
  if (!photos || photos.length === 0) return '';

  return photos
    .map((photo, index) => {
      const imageAttributes = previewImageAttributes(photo.file_path, photo.thumbnail_path);
      const isDeleting = interactive && state.detailDeletingPhotoId === photo.id;
      const isConfirmingDelete = state.detailPhotoDeleteConfirmId === photo.id;
      const imageDragAttribute = draggable ? '' : ' draggable="false"';
      const deleteButton = showDelete
        ? `<button class="detail-photo-delete" type="button" data-delete-photo-id="${photo.id}" aria-label="Delete photo" ${isDeleting ? 'disabled' : ''}>&times;</button>`
        : '';
      const pinButton = showPin
        ? `<button class="detail-photo-pin-action" type="button" data-detail-photo-pin="${photo.id}" aria-label="${photo.pin ? 'Unpin photo' : 'Pin photo'}" title="${photo.pin ? 'Unpin photo' : 'Pin photo'}">${pinIconMarkup(photo.pin)}</button>`
        : '';
      const orderNumber = showNumbers
        ? `<span class="entry-photo-order-number" aria-label="Image ${index + 1}">${index + 1}</span>`
        : '';
      const deleteConfirmation = isConfirmingDelete
        ? `<div class="detail-photo-delete-confirm detail-photo-delete-confirm-${state.detailPhotoDeleteConfirmSide}" role="dialog" aria-label="Confirm photo deletion">
            <span>Delete this photo?</span>
            <div class="detail-photo-delete-confirm-actions">
              <button type="button" data-cancel-delete-photo="${photo.id}">Cancel</button>
              <button type="button" class="danger" data-confirm-delete-photo="${photo.id}">Delete</button>
            </div>
          </div>`
        : '';
      return `
        <article class="detail-photo-card${index === 0 ? ' is-cover' : ''}${interactive ? '' : ' entry-edit-photo-card'}"${draggable ? ' draggable="true"' : ''} data-media-id="${photo.id}">
          <div class="detail-photo-card-topline">${orderNumber}<span class="detail-photo-card-actions">${pinButton}${deleteButton}</span></div>
          <img class="detail-photo-image" ${imageAttributes} alt="" data-photo-index="${index}"${imageDragAttribute} loading="lazy" decoding="async">
          ${deleteConfirmation}
        </article>
      `;
    })
    .join('');
}

async function toggleDetailPhotoPin(mediaId, button) {
  if (!state.currentEntry) return;
  button.disabled = true;
  try {
    const result = await requestJson(`/api/entries/${state.currentEntry.id}/media/${mediaId}/pin`, { method: 'PATCH' });
    const photo = state.currentEntry.photos?.find((item) => item.id === mediaId);
    if (photo) photo.pin = result.pin === true;
    button.innerHTML = pinIconMarkup(result.pin === true);
    const label = result.pin === true ? 'Unpin photo' : 'Pin photo';
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    button.disabled = false;
  }
}

function moveEntryEditPhotoCard(draggedCard, targetCard, clientY) {
  if (!draggedCard || !targetCard || draggedCard === targetCard) return;

  const targetRect = targetCard.getBoundingClientRect();
  const shouldInsertBefore = clientY < targetRect.top + targetRect.height / 2;
  const referenceNode = shouldInsertBefore ? targetCard : targetCard.nextElementSibling;
  elements.entryEditImages.querySelector('.detail-photo-order-grid')?.insertBefore(draggedCard, referenceNode);
  syncEntryEditPhotoOrderNumbers();
  state.entryFormDirty = true;
}

function getEntryEditPhotoCards() {
  return Array.from(elements.entryEditImages.querySelectorAll('.detail-photo-card'));
}

function syncEntryEditPhotoOrderNumbers() {
  getEntryEditPhotoCards().forEach((card, index) => {
    card.classList.toggle('is-cover', index === 0);
    const orderNumber = card.querySelector('.entry-photo-order-number');
    if (orderNumber) {
      orderNumber.textContent = String(index + 1);
      orderNumber.setAttribute('aria-label', `Image ${index + 1}`);
    }
  });
}

function syncDetailPhotoOrderNumbers() {
  elements.detailContent.querySelectorAll('.detail-photo-order-grid-detail .detail-photo-card').forEach((card, index) => {
    card.classList.toggle('is-cover', index === 0);
    const orderNumber = card.querySelector('.entry-photo-order-number');
    if (orderNumber) {
      orderNumber.textContent = String(index + 1);
      orderNumber.setAttribute('aria-label', `Image ${index + 1}`);
    }
  });
}

function moveDetailPhotoCard(draggedCard, targetCard, clientY) {
  if (!draggedCard || !targetCard || draggedCard === targetCard) return;
  const targetRect = targetCard.getBoundingClientRect();
  const shouldInsertBefore = clientY < targetRect.top + targetRect.height / 2;
  const referenceNode = shouldInsertBefore ? targetCard : targetCard.nextElementSibling;
  elements.detailContent.querySelector('.detail-photo-order-grid-detail')?.insertBefore(draggedCard, referenceNode);
  syncDetailPhotoOrderNumbers();
}

async function saveDetailPhotoOrder() {
  const entry = state.currentEntry;
  if (!entry || state.detailPhotoOrderSaving) return;
  const orderedMediaIds = Array.from(
    elements.detailContent.querySelectorAll('.detail-photo-order-grid-detail .detail-photo-card'),
  ).map((card) => Number(card.dataset.mediaId));
  if (orderedMediaIds.length === 0 || orderedMediaIds.every((id, index) => id === entry.photos[index]?.id)) return;

  state.detailPhotoOrderSaving = true;
  try {
    setStatus('Saving image order...');
    await requestJson(`/api/entries/${entry.id}/media-order`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ordered_media_ids: orderedMediaIds }),
    });
    // refreshEntry redraws both the list card and the currently open detail view.
    await refreshEntry(entry.id);
    setStatus('Image order saved');
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    state.detailPhotoOrderSaving = false;
  }
}

function requestDeleteDetailPhoto(entryMediaId, trigger) {
  const card = trigger?.closest('.detail-photo-card');
  const rect = card?.getBoundingClientRect();
  state.detailPhotoDeleteConfirmSide = rect && rect.left < window.innerWidth / 2 ? 'left' : 'right';
  state.detailPhotoDeleteConfirmId = entryMediaId;
  if (state.entryFormMode === 'edit') renderEntryEditImages();
  else if (state.currentEntry) renderEntryDetail(state.currentEntry);
}

function cancelDeleteDetailPhoto() {
  state.detailPhotoDeleteConfirmId = null;
  if (state.entryFormMode === 'edit') renderEntryEditImages();
  else if (state.currentEntry) renderEntryDetail(state.currentEntry);
}

async function deleteDetailPhoto(entryMediaId) {
  const entry = state.currentEntry;
  if (!entry) return;

  try {
    state.detailPhotoDeleteConfirmId = null;
    state.detailDeletingPhotoId = entryMediaId;
    setStatus('Deleting photo...');

    await requestJson(`/api/entries/${entry.id}/media/${entryMediaId}`, {
      method: 'DELETE',
    });

    await refreshEntry(entry.id);
    if (state.entryFormMode === 'edit') renderEntryEditImages();
    setStatus('');
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    state.detailDeletingPhotoId = null;
  }
}

function syncPinFilterButton() {
  elements.togglePinFilter.setAttribute('aria-pressed', String(state.pinFilter));
  const label = state.pinFilter ? 'Pinned only' : 'Pinned';
  elements.togglePinFilter.setAttribute('aria-label', label);
  elements.togglePinFilter.title = label;
}

function togglePinFilter() {
  state.pinFilter = !state.pinFilter;
  syncPinFilterButton();
  refreshEntries();
}

function syncUntaggedFilterButton() {
  elements.toggleUntaggedFilter.setAttribute('aria-pressed', String(state.untaggedFilter));
  const label = state.untaggedFilter ? 'Untagged only' : 'Untagged';
  elements.toggleUntaggedFilter.setAttribute('aria-label', label);
  elements.toggleUntaggedFilter.title = label;
}

function toggleUntaggedFilter() {
  state.untaggedFilter = !state.untaggedFilter;
  syncUntaggedFilterButton();
  refreshEntries();
}

function openCreate() {
  elements.newEntryInline.hidden = false;
  elements.newEntryText.value = '';
  elements.newEntryText.focus();
}

async function handleImportLogFileChange(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  elements.importLog.disabled = true;
  setStatus('Reading Log package...');
  try {
    const imported = await importLogZip(file);
    state.importQueue = imported.entries.slice();
    state.importBatch = { total: imported.entries.length, index: -1, loaded: false };
    loadImportedLogAt(0);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    elements.importLog.disabled = false;
  }
}

function closeInlineNewEntry() {
  elements.newEntryInline.hidden = true;
  elements.newEntryText.value = '';
}

async function submitInlineNewEntry(event) {
  event.preventDefault();
  const rawText = elements.newEntryText.value.trim();
  if (!rawText || elements.newEntrySave.disabled) return;

  elements.newEntrySave.disabled = true;
  try {
    const frontMatter = parseFrontMatterForSave(rawText);
    const formData = new FormData();
    formData.set('raw_text', frontMatter?.markdown ?? rawText);
    formData.set('entry_date', frontMatter?.hasDate ? (frontMatter.date || formatDate(new Date())) : formatDate(new Date()));
    if (frontMatter?.hasTags) formData.set('tags', frontMatter.tags.join(', '));
    setStatus('Saving new entry...');
    await requestJson('/api/entry', { method: 'POST', body: formData });
    closeInlineNewEntry();
    await refreshEntries();
    if (elements.calendarDays) await loadEntryDates();
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    elements.newEntrySave.disabled = false;
  }
}

function openEdit() {
  const entry = state.currentEntry;
  if (!entry) return;

  resetEntryForm('edit');
  state.entryFormEntryId = entry.id;
  elements.entryText.value = entry.raw_text;
  resetEntryTextUndoHistory();
  const entryTags = (entry.tags || []).map((tag) => tag.name);
  elements.entryTagInput.value = formatEntryTags(entryTags);
  elements.entryEditTagsReadonly.innerHTML = entryTags.length > 0
    ? entryTags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')
    : '<span class="muted">No tags</span>';
  elements.entryDateInput.value = entry.entry_date;
  renderEntryEditImages();
  closeDialog(elements.detailBackdrop);
  openDialog(elements.entryBackdrop);
  state.entryFormDirty = false;
}

async function editEntryFromCard(entryId) {
  try {
    state.currentEntry = await loadEntry(entryId);
    openEdit();
  } catch (error) {
    setStatus(error.message, true);
  }
}

function openImageDialog() {
  if (state.entryFormMode !== 'create' && !state.currentEntry) return;
  const isDetailMode = elements.detailBackdrop.classList.contains('open') && Boolean(state.currentEntry);
  if (state.entryFormMode === 'create' && !isDetailMode) {
    state.entryImageDialogItems = [];
  } else {
    state.entryImageDialogItems = null;
    clearSelectedMediaItems();
    elements.entryMediaItems.value = '[]';
    elements.entryMediaFiles.value = '';
  }
  elements.imageUploadStatus.textContent = '';
  elements.imageUploadStatus.classList.remove('error');
  elements.favoritePhotoPicker.hidden = true;
  elements.imagePick.setAttribute('aria-expanded', 'false');
  renderPhotoSelectionQueue();
  openDialog(elements.imageBackdrop);
}

function closeImageDialog() {
  const isDetailMode = elements.detailBackdrop.classList.contains('open') && Boolean(state.currentEntry);
  if (state.entryFormMode === 'create' && !isDetailMode) {
    clearImageDialogItems();
    renderPhotoSelectionQueue();
  } else {
    clearSelectedMediaItems();
  }
  closeDialog(elements.imageBackdrop);
}

function renderFavoritePhotoOptions() {
  const favoriteFiles = Array.from(state.uploadCatalogByKey.values()).filter((file) => (
    file.pin === true
  ));

  if (favoriteFiles.length === 0) {
    elements.favoritePhotoOptions.innerHTML = '<p class="muted favorite-photo-empty">No pinned images available.</p>';
    return;
  }

  elements.favoritePhotoOptions.innerHTML = favoriteFiles.map((file) => {
    const isSelected = getEntryPhotoSelection().items.some((item) => (
      item.kind === 'existing' && item.filePath === file.file_path
    ));
    const filePath = escapeHtml(file.file_path);
    return `
      <div class="favorite-photo-item">
        <button class="favorite-photo-option${isSelected ? ' selected' : ''}" type="button" data-favorite-file-path="${filePath}" aria-label="${escapeHtml(file.name)}" title="${escapeHtml(file.name)}" aria-pressed="${isSelected}"${state.detailImagesSubmitting ? ' disabled' : ''}>
          <img src="${filePath}" alt="" loading="lazy" decoding="async">
        </button>
        <button class="favorite-photo-pin" type="button" data-toggle-pin-file-path="${filePath}" aria-label="Unpin image ${escapeHtml(file.name)}" title="Unpin image"${state.detailImagesSubmitting ? ' disabled' : ''}>
          ${pinIconMarkup(true)}
        </button>
      </div>
    `;
  }).join('');

  elements.favoritePhotoOptions.querySelectorAll('[data-toggle-pin-file-path]').forEach((pinButton) => {
    pinButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      void togglePinnedPhoto(pinButton.dataset.togglePinFilePath, pinButton);
    });
  });
  elements.favoritePhotoOptions.querySelectorAll('[data-favorite-file-path]').forEach((option) => {
    option.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleFavoritePhotoSelection(option.dataset.favoriteFilePath);
    });
  });
}

async function openFavoriteImagePicker() {
  if (!elements.favoritePhotoPicker.hidden) {
    elements.favoritePhotoPicker.hidden = true;
    elements.imagePick.setAttribute('aria-expanded', 'false');
    return;
  }

  try {
    await loadUploadCatalog(true);
    renderFavoritePhotoOptions();
    elements.favoritePhotoPicker.hidden = false;
    elements.imagePick.setAttribute('aria-expanded', 'true');
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
}

async function openUploadFilePicker() {
  try {
    if (typeof window.showOpenFilePicker === 'function') {
      const handles = await window.showOpenFilePicker({
        id: 'lazylog-image-upload',
        startIn: 'downloads',
        multiple: true,
        types: [{
          description: 'Images',
          accept: {
            'image/avif': ['.avif'],
            'image/bmp': ['.bmp'],
            'image/gif': ['.gif'],
            'image/heic': ['.heic'],
            'image/heif': ['.heif'],
            'image/jpeg': ['.jpg', '.jpeg'],
            'image/png': ['.png'],
            'image/tiff': ['.tif', '.tiff'],
            'image/webp': ['.webp'],
          },
        }],
      });
      appendSelectedMediaFiles(await Promise.all(handles.map((handle) => handle.getFile())));
      return;
    }

    elements.entryMediaFiles.click();
  } catch (error) {
    if (error?.name === 'AbortError') return;
    setStatus(error instanceof Error ? error.message : String(error), true);
  }
}

function toggleFavoritePhotoSelection(filePath) {
  if (state.detailImagesSubmitting) return;
  const file = state.uploadCatalogByKey.get(filePath);
  if (!file) return;
  const items = getEntryPhotoSelection().items;

  const selectedIndex = items.findIndex((item) => (
    item.kind === 'existing' && item.filePath === filePath
  ));
  if (selectedIndex >= 0) {
    removePhotoSelectionIndex(selectedIndex);
  } else {
    items.push({
      kind: 'existing',
      filePath: file.file_path,
      label: file.name,
    });
    state.entryFormDirty = true;
  }

  syncPhotoSelectionQueue();
  renderFavoritePhotoOptions();
}

async function togglePinnedPhoto(filePath, button) {
  const file = state.uploadCatalogByKey.get(filePath);
  const photoCard = button.closest('.favorite-photo-item');
  state.uploadCatalogByKey.delete(filePath);
  photoCard?.remove();
  const selectedIndex = getEntryPhotoSelection().items.findIndex((item) => (
    item.kind === 'existing' && item.filePath === filePath
  ));
  if (selectedIndex >= 0) removePhotoSelectionIndex(selectedIndex);
  renderFavoritePhotoOptions();

  try {
    const result = await requestJson(`/api/uploads/pin?file_path=${encodeURIComponent(filePath)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: false }),
    });
    elements.imageUploadStatus.classList.remove('error');
    elements.imageUploadStatus.textContent = result.pin === false ? 'Image unpinned.' : 'Unable to unpin image.';
  } catch (error) {
    if (file) state.uploadCatalogByKey.set(filePath, file);
    await loadUploadCatalog(true);
    renderFavoritePhotoOptions();
    window.alert(error instanceof Error ? error.message : String(error));
  }
}

async function submitDetailImages() {
  const isDetailMode = elements.detailBackdrop.classList.contains('open') && Boolean(state.currentEntry);
  const entry = state.entryFormMode === 'create' && !isDetailMode ? null : state.currentEntry;
  const selectedItems = getEntryPhotoSelection().items;
  if (selectedItems.length === 0 || state.detailImagesSubmitting) return;
  if (!entry && state.entryFormMode === 'create') {
    state.entrySelectedMediaItems.push(...selectedItems);
    state.entryImageDialogItems = null;
    closeDialog(elements.imageBackdrop);
    renderEntryEditImages();
    return;
  }
  if (!entry) return;

  state.detailImagesSubmitting = true;
  renderPhotoSelectionQueue();
  renderFavoritePhotoOptions();
  elements.imageAdd.disabled = true;
  elements.imagePick.disabled = true;
  elements.imageUpload.disabled = true;
  elements.imageUploadStatus.classList.remove('error');
  elements.imageUploadStatus.textContent = 'Adding selected images to the entry...';
  try {
    state.entrySelectedMediaItems = state.entrySelectedMediaItems.map((item) => (
      item.kind === 'pending' ? { ...item, kind: 'upload' } : item
    ));

    const formData = new FormData();
    formData.set('raw_text', entry.raw_text);
    formData.set('entry_date', entry.entry_date);
    formData.set('tags', (entry.tags || []).map((tag) => tag.name).join(', '));
    syncSelectedMediaItems();
    formData.set('media_items', elements.entryMediaItems.value);
    for (const item of state.entrySelectedMediaItems) {
      if (item.kind === 'upload') formData.append('photos', item.file);
    }
    await requestJson(`/api/entries/${entry.id}`, { method: 'PUT', body: formData });
    closeDialog(elements.imageBackdrop);
    clearSelectedMediaItems();
    if (isDetailMode) {
      await refreshEntry(entry.id);
    } else if (state.entryFormMode === 'edit') {
      const updatedEntry = await loadEntry(entry.id);
      state.currentEntry = updatedEntry;
      replaceEntryCard(updatedEntry);
      renderEntryEditImages();
    } else {
      await refreshEntry(entry.id);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    elements.imageUploadStatus.textContent = message;
    elements.imageUploadStatus.classList.add('error');
    setStatus(message, true);
  } finally {
    state.detailImagesSubmitting = false;
    elements.imagePick.disabled = false;
    elements.imageUpload.disabled = false;
    renderPhotoSelectionQueue();
  }
}

async function submitEntry(event) {
  event.preventDefault();
  if (state.entrySubmitting) return;

  const form = event.currentTarget;
  state.entrySubmitting = true;
  elements.entrySubmit.disabled = true;
  const entryId = state.entryFormEntryId;

  try {
    const isEdit = state.entryFormMode === 'edit';
    const formData = new FormData(form);
    const normalizedRawText = normalizeImageHolders(elements.entryText.value);
    const frontMatter = parseFrontMatterForSave(normalizedRawText);
    const savedRawText = frontMatter && frontMatter.markdown !== normalizedRawText
      ? frontMatter.markdown
      : normalizedRawText;
    elements.entryText.value = savedRawText;
    formData.set('raw_text', savedRawText);
    if (frontMatter && frontMatter.markdown !== normalizedRawText) {
      if (frontMatter.hasDate) formData.set('entry_date', frontMatter.date || formatDate(new Date()));
      if (frontMatter.hasTags) formData.set('tags', frontMatter.tags.join(', '));
    }
    if (!isEdit) {
      syncSelectedMediaItems();
      formData.set('media_items', elements.entryMediaItems.value);
      state.entrySelectedMediaItems
        .filter((item) => item.kind === 'pending' || item.kind === 'upload')
        .forEach((item) => formData.append('photos', item.file));
    }
    const orderedMediaIds = getEntryEditPhotoCards()
      .map((card) => Number(card.dataset.mediaId))
      .filter((mediaId) => Number.isInteger(mediaId) && mediaId > 0);
    if (orderedMediaIds.length > 0) {
      formData.set('ordered_media_ids', JSON.stringify(orderedMediaIds));
    }

    setStatus(isEdit ? 'Saving...' : 'Submitting...');
    const url = isEdit && state.entryFormEntryId
      ? `/api/entries/${state.entryFormEntryId}`
      : '/api/entry';
    const method = isEdit ? 'PUT' : 'POST';
    await requestJson(url, { method, body: formData });
    if (!isEdit && state.importBatch) {
      state.importQueue[state.importBatch.index].submitted = true;
    }
    const hasNextImportedLog = !isEdit
      && state.importBatch
      && state.importBatch.index < state.importBatch.total - 1;
    if (hasNextImportedLog) {
      resetEntryForm('create');
      loadNextImportedLog();
    } else {
      closeDialog(elements.entryBackdrop);
      clearImportQueue();
      resetEntryForm('create');
    }
    if (isEdit && entryId) {
      await refreshEntry(entryId);
    } else {
      await refreshEntries();
    }
    if (elements.calendarDays) await loadEntryDates();
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    state.entrySubmitting = false;
    elements.entrySubmit.disabled = false;
  }
}

function importedLogFormData(imported) {
  const formData = new FormData();
  const rawText = normalizeImageHolders(String(imported.markdown ?? ''));
  const attachments = Array.isArray(imported.attachments) ? imported.attachments : [];
  formData.set('raw_text', rawText);
  formData.set('entry_date', imported.date || formatDate(new Date()));
  formData.set('tags', (Array.isArray(imported.tags) ? imported.tags : []).join(', '));
  formData.set('media_items', JSON.stringify(attachments.map(() => ({ type: 'upload' }))));
  attachments.forEach((file) => formData.append('photos', file));
  return formData;
}

async function submitAllImportedLogs() {
  if (!state.importBatch || state.entrySubmitting) return;
  saveCurrentImportDraft();
  const pendingImports = state.importQueue
    .map((imported, index) => ({ imported, index }))
    .filter(({ imported }) => !imported.submitted);
  if (pendingImports.length === 0) return;
  if (!window.confirm(`Submit all ${pendingImports.length} remaining imported Logs without reviewing each one?`)) return;

  state.entrySubmitting = true;
  elements.entrySubmit.disabled = true;
  elements.entryImportSubmitAll.disabled = true;
  try {
    for (let position = 0; position < pendingImports.length; position += 1) {
      const { imported, index } = pendingImports[position];
      state.importBatch.index = index;
      setStatus(`Submitting imported Log ${position + 1} of ${pendingImports.length}...`);
      await requestJson('/api/entry', { method: 'POST', body: importedLogFormData(imported) });
      imported.submitted = true;
    }
    closeDialog(elements.entryBackdrop);
    clearImportQueue();
    resetEntryForm('create');
    await refreshEntries();
    if (elements.calendarDays) await loadEntryDates();
    setStatus(`Submitted ${pendingImports.length} imported Logs.`);
  } catch (error) {
    const failed = pendingImports.find(({ imported }) => !imported.submitted);
    if (failed) loadImportedLogAt(failed.index);
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    state.entrySubmitting = false;
    elements.entrySubmit.disabled = false;
    syncImportNavigation();
  }
}

function moveCalendar(delta) {
  state.calendarDate = new Date(
    state.calendarDate.getFullYear(),
    state.calendarDate.getMonth() + delta,
    1,
  );
  state.selectedDate = null;
  state.historyMonthDay = null;
  clearDateRangeFilter();
  syncFiltersFromCalendarDate();
  renderCalendar();
  refreshEntries();
}

async function deleteCurrentEntry() {
  const entry = state.currentEntry;
  if (!entry) return;

  if (!window.confirm('Move this Log to Trash?')) return;

  try {
    await requestJson(`/api/entries/${entry.id}`, { method: 'DELETE' });
    state.currentEntry = null;
    closeDialog(elements.detailBackdrop);
    if (elements.calendarDays) await loadEntryDates();
    await refreshEntries();
  } catch (error) {
    setStatus(error.message, true);
  }
}

function initializeEvents() {
  setupPhotoSelectionQueue();
  initializeDialogResizeProtection();
  window.addEventListener('resize', syncAccountGroupScroll);

  document.addEventListener('error', (event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.dataset.fullImageSrc) return;
    image.src = image.dataset.fullImageSrc;
    delete image.dataset.fullImageSrc;
  }, true);

  elements.entries.addEventListener('click', (event) => {
    if (state.entrySelectionMode) {
      const selectionToggle = event.target.closest('[data-entry-selection-toggle]');
      const card = event.target.closest('[data-entry-id]');
      if (selectionToggle || card) {
        event.stopPropagation();
        toggleSelectedEntry(Number((selectionToggle || card).dataset.entrySelectionToggle || card.dataset.entryId));
        return;
      }
    }

    const journalAction = event.target.closest('[data-entry-journal-action]');
    if (journalAction) {
      event.stopPropagation();
      openEntryJournal(Number(journalAction.dataset.entryJournalAction));
      return;
    }

    const pinAction = event.target.closest('[data-entry-pin-action]');
    if (pinAction) {
      event.stopPropagation();
      void toggleEntryPinFromList(Number(pinAction.dataset.entryPinAction));
      return;
    }

    const editAction = event.target.closest('[data-entry-edit-action]');
    if (editAction) {
      event.stopPropagation();
      const card = editAction.closest('[data-entry-id]');
      if (card) void editEntryFromCard(Number(card.dataset.entryId));
      return;
    }

    const permanentDeleteAction = event.target.closest('[data-entry-permanent-delete]');
    if (permanentDeleteAction) {
      event.stopPropagation();
      void permanentlyDeleteEntry(Number(permanentDeleteAction.dataset.entryPermanentDelete));
      return;
    }

    const trashAction = event.target.closest('[data-entry-trash-action]');
    if (trashAction) {
      event.stopPropagation();
      void toggleEntryTrash(Number(trashAction.dataset.entryId), trashAction.dataset.entryTrashAction);
      return;
    }

    if (event.target.closest('a')) {
      event.stopPropagation();
      return;
    }

    const tag = event.target.closest('[data-tag]');
    if (tag) {
      event.stopPropagation();
      applyTagFilter(tag.dataset.tag);
      return;
    }

    const entryDate = event.target.closest('[data-entry-date]');
    if (entryDate) {
      event.stopPropagation();
      selectEntryDate(entryDate.dataset.entryDate);
      return;
    }

    const coverPhoto = event.target.closest('.entry-cover-photo');
    if (coverPhoto) {
      const card = coverPhoto.closest('[data-entry-id]');
      if (card) openPhotoGallery(card.dataset.entryId, 0);
      return;
    }

    const card = event.target.closest('[data-entry-id]');
    if (card) showEntry(card.dataset.entryId);
  });

  elements.detailContent.addEventListener('click', (event) => {
    const pinButton = event.target.closest('[data-detail-photo-pin]');
    if (pinButton) {
      event.stopPropagation();
      void toggleDetailPhotoPin(Number(pinButton.dataset.detailPhotoPin), pinButton);
      return;
    }
    const confirmDeleteButton = event.target.closest('[data-confirm-delete-photo]');
    if (confirmDeleteButton) {
      event.stopPropagation();
      void deleteDetailPhoto(Number(confirmDeleteButton.dataset.confirmDeletePhoto));
      return;
    }
    const cancelDeleteButton = event.target.closest('[data-cancel-delete-photo]');
    if (cancelDeleteButton) {
      event.stopPropagation();
      cancelDeleteDetailPhoto();
      return;
    }
    const deleteButton = event.target.closest('[data-delete-photo-id]');
    if (deleteButton) {
      requestDeleteDetailPhoto(Number(deleteButton.dataset.deletePhotoId), deleteButton);
      return;
    }

    const photo = event.target.closest('[data-photo-index]');
    if (photo && state.currentEntry) {
      openPhotoGallery(state.currentEntry.id, Number(photo.dataset.photoIndex));
      return;
    }

    const tag = event.target.closest('[data-tag]');
    if (tag) applyTagFilter(tag.dataset.tag);
  });

  elements.detailTags.addEventListener('click', (event) => {
    const suggestion = event.target.closest('[data-detail-tag-suggestion]');
    if (suggestion) {
      const name = suggestion.dataset.detailTagSuggestion;
      const input = elements.detailTags.querySelector('#detail-tag-input');
      if (name && input) {
        input.value = '';
        void saveDetailTags([...detailTagNames(), name]);
      }
      return;
    }
    const removeButton = event.target.closest('[data-remove-detail-tag]');
    if (removeButton) {
      const removedName = removeButton.dataset.removeDetailTag;
      void saveDetailTags(detailTagNames().filter((name) => name !== removedName));
      return;
    }
  });
  elements.detailTags.addEventListener('input', (event) => {
    if (event.target.id === 'detail-tag-input') {
      void renderDetailTagSuggestions(event.target);
    }
  });
  elements.detailTags.addEventListener('focusin', (event) => {
    if (event.target.id === 'detail-tag-input') void renderDetailTagSuggestions(event.target);
  });
  elements.detailTags.addEventListener('keydown', (event) => {
    if (event.target.id === 'detail-tag-input' && event.key === 'Enter') {
      event.preventDefault();
      addDetailTag();
    }
  });
  elements.detailAddImages.addEventListener('click', openImageDialog);
  elements.detailContent.addEventListener('dragstart', (event) => {
    const card = event.target.closest('.detail-photo-order-grid-detail .detail-photo-card');
    if (!card) return;
    state.detailDraggedPhotoId = Number(card.dataset.mediaId);
    card.classList.add('dragging');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', card.dataset.mediaId);
    }
  });
  elements.detailContent.addEventListener('dragover', (event) => {
    const draggedCard = state.detailDraggedPhotoId
      ? elements.detailContent.querySelector(`.detail-photo-order-grid-detail .detail-photo-card[data-media-id="${state.detailDraggedPhotoId}"]`)
      : null;
    const targetCard = event.target.closest('.detail-photo-order-grid-detail .detail-photo-card');
    if (!draggedCard || !targetCard || draggedCard === targetCard) return;
    event.preventDefault();
    moveDetailPhotoCard(draggedCard, targetCard, event.clientY);
  });
  elements.detailContent.addEventListener('drop', (event) => {
    const draggedCard = event.target.closest('.detail-photo-order-grid-detail .detail-photo-card');
    if (!draggedCard || !state.detailDraggedPhotoId) return;
    event.preventDefault();
  });
  elements.detailContent.addEventListener('dragend', () => {
    if (state.detailDraggedPhotoId) void saveDetailPhotoOrder();
    state.detailDraggedPhotoId = null;
    elements.detailContent.querySelectorAll('.dragging').forEach((card) => card.classList.remove('dragging'));
  });

  elements.entryEditImages.addEventListener('dragstart', (event) => {
    const card = event.target.closest('.entry-edit-photo-card');
    if (!card) return;

    state.entryEditDraggedPhotoId = Number(card.dataset.mediaId);
    card.classList.add('dragging');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', card.dataset.mediaId);
    }
  });

  elements.entryEditImages.addEventListener('dragover', (event) => {
    const draggedCard = state.entryEditDraggedPhotoId
      ? elements.entryEditImages.querySelector(`.entry-edit-photo-card[data-media-id="${state.entryEditDraggedPhotoId}"]`)
      : null;
    const targetCard = event.target.closest('.entry-edit-photo-card');
    if (!draggedCard || !targetCard || draggedCard === targetCard) return;

    event.preventDefault();
    moveEntryEditPhotoCard(draggedCard, targetCard, event.clientY);
  });

  elements.entryEditImages.addEventListener('drop', (event) => {
    const draggedCard = state.entryEditDraggedPhotoId
      ? elements.entryEditImages.querySelector(`.entry-edit-photo-card[data-media-id="${state.entryEditDraggedPhotoId}"]`)
      : null;
    const targetCard = event.target.closest('.entry-edit-photo-card');
    if (!draggedCard || !targetCard) return;

    event.preventDefault();
    moveEntryEditPhotoCard(draggedCard, targetCard, event.clientY);
  });

  elements.entryEditImages.addEventListener('dragend', () => {
    state.entryEditDraggedPhotoId = null;
    elements.entryEditImages.querySelectorAll('.dragging').forEach((card) => {
      card.classList.remove('dragging');
    });
  });

  elements.calendarDays.addEventListener('click', (event) => {
    const day = event.target.closest('[data-date]');
    if (!day) return;

    state.selectedDate = null;
    state.selectedMonth = null;
    state.historyMonthDay = day.dataset.date.slice(5);
    clearDateRangeFilter();
    state.calendarDate = parseMonth(day.dataset.date.slice(0, 7)) || state.calendarDate;
    renderCalendar();
    refreshEntries();
  });

  elements.previousMonth.addEventListener('click', () => moveCalendar(-1));
  elements.nextMonth.addEventListener('click', () => moveCalendar(1));
  elements.calendarYear.addEventListener('change', () => {
    state.calendarDate = new Date(Number(elements.calendarYear.value), state.calendarDate.getMonth(), 1);
    state.selectedDate = null;
    state.historyMonthDay = null;
    clearDateRangeFilter();
    syncFiltersFromCalendarDate();
    renderCalendar();
    refreshEntries();
  });

  elements.calendarMonth.addEventListener('change', () => {
    state.calendarDate = new Date(state.calendarDate.getFullYear(), Number(elements.calendarMonth.value), 1);
    state.selectedDate = null;
    state.historyMonthDay = null;
    clearDateRangeFilter();
    syncFiltersFromCalendarDate();
    renderCalendar();
    refreshEntries();
  });

  elements.dateRangeStart.addEventListener('change', applyDateRangeFilter);
  elements.dateRangeEnd.addEventListener('change', applyDateRangeFilter);
  elements.tagFilter.addEventListener('input', renderFilterSuggestions);
  elements.tagFilter.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void applyTypedTagOrDescription(elements.tagFilter.value);
    }
  });
  elements.tagSuggestions.addEventListener('click', (event) => {
    const suggestion = event.target.closest('[data-suggestion]');
    if (suggestion) {
      const nextValue = replaceCurrentTag(elements.tagFilter.value, suggestion.dataset.suggestion, true);
      const nextNames = nextValue.split(',').map((name) => name.trim()).filter(Boolean);
      const prefixIDs = state.tagFilterIDs.slice(0, Math.max(0, nextNames.length - 1));
      const nextIDs = [...prefixIDs, Number(suggestion.dataset.tagId)]
        .filter((id) => Number.isInteger(id) && id > 0);
      elements.tagFilter.value = nextValue;
      applyTagFilter(
        nextNames.join(', '),
        nextIDs,
        nextNames.length === 1 ? Number(suggestion.dataset.entryCount) : null,
        nextNames.length === 1 && suggestion.dataset.pin === '1',
      );
    }
  });
  elements.tagFilter.addEventListener('focus', () => void renderFilterSuggestions());
  elements.renameTag.addEventListener('click', openTagEditDialog);
  elements.deleteTag.addEventListener('click', deleteSelectedTag);
  elements.closeTagEdit.addEventListener('click', () => closeDialog(elements.tagEditBackdrop));
  elements.tagEditForm.addEventListener('submit', saveTagEdit);
  elements.tagEditPinned.addEventListener('change', () => {
    elements.tagEditPinIcon.classList.toggle('is-horizontal', !elements.tagEditPinned.checked);
  });

  elements.entryTagInput.addEventListener('input', () => {
    renderInlineTagSuggestions(
      elements.entryTagInput,
      elements.entryTagSuggestions,
      state.entryFormMode === 'edit',
    );
  });
  elements.entryTagInput.addEventListener('focus', () => {
    void renderInlineTagSuggestions(elements.entryTagInput, elements.entryTagSuggestions, state.entryFormMode === 'edit');
  });
  elements.entryTagInput.addEventListener('keydown', (event) => {
    if (state.entryFormMode !== 'edit' || event.key !== ',') return;

    event.preventDefault();
    const value = elements.entryTagInput.value;
    elements.entryTagInput.value = /,\s*$/.test(value)
      ? `${value.replace(/,\s*$/, '')}, `
      : `${value.trimEnd()}, `;
    state.entryFormDirty = true;
  });
  elements.entryMediaFiles.addEventListener('change', async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length > 0) {
      try {
        appendSelectedMediaFiles(files);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : String(error), true);
      } finally {
        event.target.value = '';
      }
    }
  });
  elements.newEntry.addEventListener('click', openCreate);
  elements.newEntryInline.addEventListener('submit', submitInlineNewEntry);
  elements.newEntryCancel.addEventListener('click', closeInlineNewEntry);
  elements.toggleEntrySelection.addEventListener('click', toggleEntrySelectionMode);
  elements.cancelEntrySelection.addEventListener('click', cancelEntrySelection);
  elements.bulkSelectAll.addEventListener('change', toggleAllVisibleEntries);
  elements.bulkTagModes.forEach((input) => input.addEventListener('change', updateBulkTagMode));
  elements.bulkTagInput.addEventListener('input', () => void renderBulkTagSuggestions());
  elements.bulkTagInput.addEventListener('focus', () => void renderBulkTagSuggestions());
  elements.bulkTagInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void applyBulkTag(elements.bulkTagInput.value);
    }
  });
  elements.bulkTagSuggestions.addEventListener('click', (event) => {
    const suggestion = event.target.closest('[data-bulk-tag]');
    if (suggestion) void applyBulkTag(suggestion.dataset.bulkTag);
  });
  elements.entryImportPrevious.addEventListener('click', () => {
    if (state.importBatch && state.importBatch.index > 0) {
      loadImportedLogAt(state.importBatch.index - 1);
    }
  });
  elements.entryImportNext.addEventListener('click', () => {
    if (state.importBatch && state.importBatch.index < state.importBatch.total - 1) {
      loadImportedLogAt(state.importBatch.index + 1);
    }
  });
  document.querySelector('#add-quick-link').addEventListener('click', openQuickLinkDialog);
  elements.quickLinkForm.addEventListener('submit', saveQuickLink);
  elements.closeQuickLink.addEventListener('click', () => closeDialog(elements.quickLinkBackdrop));
  document.querySelector('#close-detail').addEventListener('click', () => void closeDetailView());
  elements.detailDateInput.addEventListener('change', () => void updateEntryDateFromJournal());
  elements.editDetailEntry.addEventListener('click', openEdit);
  elements.closeEntry.addEventListener('click', () => closeEntryDialogWithConfirmation(false));
  elements.closeGallery.addEventListener('click', () => closeDialog(elements.galleryBackdrop));
  elements.galleryPrev.addEventListener('click', () => stepGallery(-1));
  elements.galleryNext.addEventListener('click', () => stepGallery(1));
  elements.galleryPrevImage.addEventListener('click', () => stepGallery(-1));
  elements.galleryNextImage.addEventListener('click', () => stepGallery(1));
  elements.galleryThumbs.addEventListener('click', (event) => {
    const thumb = event.target.closest('[data-photo-index]');
    if (!thumb || !state.currentGallery) return;
    renderPhotoGallery(state.currentGallery.entry, Number(thumb.dataset.photoIndex));
  });
  elements.entryForm.addEventListener('submit', submitEntry);
  elements.entryAddImages.addEventListener('click', openImageDialog);
  elements.entryFormattingToolbar.addEventListener('mousedown', (event) => {
    if (event.target.closest('button')) event.preventDefault();
  });
  elements.entryFormattingToolbar.addEventListener('click', (event) => {
    if (event.target.closest('#entry-insert-image-holder')) {
      insertImageHolder();
      return;
    }
    const button = event.target.closest('button[data-format-command]');
    if (button) applyEntryTextFormat(button.dataset.formatCommand);
  });
  const handleAltUndo = (event) => {
    const editorHasFocus = event.target === elements.entryText;
    if (!editorHasFocus || !isOptionZKey(event)) return;
    event.preventDefault();
    undoFromOptionZ();
  };
  elements.entryText.addEventListener('input', () => {
    recordEntryTextInput(elements.entryText.value);
  });
  elements.entryText.addEventListener('beforeinput', (event) => {
    if (event.inputType === 'insertText' && event.data === 'Ω') {
      event.preventDefault();
      undoFromOptionZ();
    }
  });
  document.addEventListener('keydown', handleAltUndo, true);
  elements.entryForm.addEventListener('input', () => {
    if (state.entryFormMode === 'edit') state.entryFormDirty = true;
  });
  elements.entryForm.addEventListener('change', () => {
    if (state.entryFormMode === 'edit') state.entryFormDirty = true;
  });

  elements.toggleCalendar.addEventListener('click', () => {
    const isOpen = elements.calendarPanel.classList.toggle('open');
    elements.toggleCalendar.textContent = isOpen ? 'Hide calendar' : 'Show calendar';
  });
  elements.togglePinFilter.addEventListener('click', togglePinFilter);
  elements.toggleUntaggedFilter.addEventListener('click', toggleUntaggedFilter);
  elements.toggleTrash.addEventListener('click', () => {
    elements.moreMenu.open = false;
    toggleTrashView();
  });
  elements.exitTrash.addEventListener('click', toggleTrashView);
  elements.openJournal.addEventListener('click', () => {
    elements.moreMenu.open = false;
    openFilteredJournal();
  });
  elements.importLog.addEventListener('click', () => {
    elements.moreMenu.open = false;
    elements.importLogFile.click();
  });
  elements.importLogFile.addEventListener('change', (event) => void handleImportLogFileChange(event));
  elements.exportLogs.addEventListener('click', () => void exportLogsAsZip());
  elements.entryImportSubmitAll.addEventListener('click', () => void submitAllImportedLogs());
  elements.bulkTrashSelected.addEventListener('click', () => void moveSelectedToTrash());
  elements.imageCancel.addEventListener('click', closeImageDialog);
  elements.imagePick.addEventListener('click', () => void openFavoriteImagePicker());
  elements.imageUpload.addEventListener('click', () => void openUploadFilePicker());
  elements.imageAdd.addEventListener('click', () => void submitDetailImages());
  elements.emptyTrash.addEventListener('click', async () => {
    if (!window.confirm('Permanently delete every Log in Trash? This cannot be undone.')) return;
    try {
      await requestJson('/api/entries/trash/all', { method: 'DELETE' });
      if (elements.calendarDays) await loadEntryDates();
      await refreshEntries();
    } catch (error) {
      setStatus(error.message, true);
    }
  });
  elements.toggleAccountGroups.addEventListener('click', toggleAccountGroups);
  document.addEventListener('click', (event) => {
    const editButton = event.target.closest('[data-edit-qlink]');
    if (!editButton) return;
    event.stopPropagation();
    if (state.activeQuickLinkTooltip) clearQuickLinkTooltip(state.activeQuickLinkTooltip.item);
    const editId = Number(editButton.dataset.editQlink);
    const editIndex = state.quickLinks.findIndex((item) => item.id === editId);
    if (editIndex >= 0) openEditQuickLink(editIndex);
  });
  elements.accountGroups.addEventListener('mouseover', (event) => {
    const item = event.target.closest('.qlink-item');
    if (!item || !elements.accountGroups.contains(item)) return;
    if (state.activeQuickLinkTooltip?.item !== item) {
      if (state.activeQuickLinkTooltip) clearQuickLinkTooltip(state.activeQuickLinkTooltip.item);
      const tooltip = item.querySelector('.qlink-tooltip');
      if (!tooltip) return;
      state.activeQuickLinkTooltip = { item, tooltip };
      if (!tooltip.dataset.dismissBound) {
        tooltip.addEventListener('mouseleave', () => {
          if (state.activeQuickLinkTooltip?.tooltip === tooltip) clearQuickLinkTooltip(item);
        });
        tooltip.dataset.dismissBound = 'true';
      }
      document.body.append(tooltip);
      tooltip.classList.add('qlink-tooltip-floating');
    }
    window.requestAnimationFrame(() => positionQuickLinkTooltip(item));
  });
  elements.accountGroups.addEventListener('mouseout', (event) => {
    const item = event.target.closest('.qlink-item');
    if (!item || !elements.accountGroups.contains(item)) return;
    if (event.relatedTarget && item.contains(event.relatedTarget)) return;
    const tooltip = state.activeQuickLinkTooltip?.item === item
      ? state.activeQuickLinkTooltip.tooltip
      : null;
    if (event.relatedTarget && tooltip?.contains(event.relatedTarget)) return;
    clearQuickLinkTooltip(item);
  });
  elements.accountGroups.addEventListener('dragstart', (event) => {
    const heading = event.target.closest('[data-qlink-group-drag]');
    if (!heading || event.target.closest('.qlink-group-toggle')) return;
    state.draggingQuickLinkGroup = heading.dataset.qlinkGroupDrag;
    heading.classList.add('qlink-group-dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', state.draggingQuickLinkGroup);
  });
  elements.accountGroups.addEventListener('dragover', (event) => {
    const target = event.target.closest('[data-qlink-group-drag]');
    if (!target || !state.draggingQuickLinkGroup || target.dataset.qlinkGroupDrag === state.draggingQuickLinkGroup) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    target.classList.add('qlink-group-drop-target');
  });
  elements.accountGroups.addEventListener('dragenter', (event) => {
    const target = event.target.closest('[data-qlink-group-drag]');
    if (target && state.draggingQuickLinkGroup && target.dataset.qlinkGroupDrag !== state.draggingQuickLinkGroup) {
      event.preventDefault();
    }
  });
  elements.accountGroups.addEventListener('drop', (event) => {
    const target = event.target.closest('[data-qlink-group-drag]');
    if (!target || !state.draggingQuickLinkGroup) return;
    event.preventDefault();
    const draggedGroup = state.draggingQuickLinkGroup;
    state.draggingQuickLinkGroup = null;
    if (target.dataset.qlinkGroupDrag !== draggedGroup) {
      void moveQuickLinkGroup(draggedGroup, target.dataset.qlinkGroupDrag);
    }
  });
  elements.accountGroups.addEventListener('dragend', () => {
    state.draggingQuickLinkGroup = null;
    elements.accountGroups.querySelectorAll('.qlink-group-dragging, .qlink-group-drop-target').forEach((node) => node.classList.remove('qlink-group-dragging', 'qlink-group-drop-target'));
  });
  elements.accountGroups.addEventListener('dragstart', (event) => {
    const item = event.target.closest('[data-qlink-index]');
    if (!item) return;
    state.draggingQuickLinkIndex = Number(item.dataset.qlinkIndex);
    item.classList.add('qlink-dragging');
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(state.draggingQuickLinkIndex));
  });
  elements.accountGroups.addEventListener('dragover', (event) => {
    const target = event.target.closest('[data-qlink-index], .account-row, .account-group');
    if (!target || state.draggingQuickLinkIndex === null) return;
    const draggedItem = elements.accountGroups.querySelector(`[data-qlink-index="${state.draggingQuickLinkIndex}"]`);
    const targetRow = target.closest('.account-row');
    const targetGroup = target.closest('.account-group');
    if (!draggedItem || (!targetRow && !targetGroup)) return;
    if (targetRow && targetRow !== draggedItem.parentElement && !targetGroup) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    elements.accountGroups.querySelectorAll('.qlink-drop-target').forEach((node) => node.classList.remove('qlink-drop-target'));
    target.classList.add('qlink-drop-target');
  });
  elements.accountGroups.addEventListener('drop', (event) => {
    const targetItem = event.target.closest('[data-qlink-index]');
    const row = event.target.closest('.account-row');
    const group = event.target.closest('.account-group');
    if (state.draggingQuickLinkIndex === null || (!targetItem && !row && !group)) return;
    event.preventDefault();
    const draggedIndex = state.draggingQuickLinkIndex;
    state.draggingQuickLinkIndex = null;
    const draggedItem = elements.accountGroups.querySelector(`[data-qlink-index="${draggedIndex}"]`);
    if (!draggedItem) return;
    const targetGroup = group?.dataset.qlinkGroup ?? '';
    const draggedGroup = draggedItem.closest('.account-group')?.dataset.qlinkGroup ?? '';
    if (targetGroup !== draggedGroup && !targetGroup) return;
    if (targetGroup === draggedGroup && targetItem?.parentElement !== draggedItem.parentElement) return;
    const rowItems = row ? row.querySelectorAll('[data-qlink-index]') : [];
    const targetIndex = targetItem
      ? Number(targetItem.dataset.qlinkIndex)
      : (rowItems.length > 0 && targetGroup === draggedGroup
        ? Number(rowItems[rowItems.length - 1]?.dataset.qlinkIndex)
        : null);
    if (targetIndex === draggedIndex) return;
    void moveQuickLink(draggedIndex, targetIndex, !targetItem && targetGroup === draggedGroup, targetGroup);
  });
  elements.accountGroups.addEventListener('dragend', (event) => {
    event.target.closest('[data-qlink-index]')?.classList.remove('qlink-dragging');
    elements.accountGroups.querySelectorAll('.qlink-drop-target').forEach((node) => node.classList.remove('qlink-drop-target'));
    state.draggingQuickLinkIndex = null;
  });
  elements.accountGroups.addEventListener('click', (event) => {
    const groupToggle = event.target.closest('.qlink-group-toggle');
    if (!groupToggle) return;
    event.stopPropagation();
    void toggleQuickLinkGroup(groupToggle.dataset.qlinkGroup);
  });
  elements.deleteQuickLink.addEventListener('click', () => void deleteCurrentQuickLink());

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        loadEntries({ append: true });
      }
    }, { root: elements.entries, rootMargin: '240px' });

    observer.observe(elements.entriesSentinel);
  }
  elements.entries.addEventListener('scroll', loadMoreEntriesIfNeeded, { passive: true });
  window.addEventListener('resize', layoutMobileEntries);

  [elements.quickLinkBackdrop, elements.entryBackdrop, elements.detailBackdrop, elements.imageBackdrop, elements.galleryBackdrop, elements.tagEditBackdrop].forEach((backdrop) => {
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) {
        if (isDialogResizeCloseSuppressed()) return;
        if (backdrop === elements.entryBackdrop) {
          closeEntryDialogWithConfirmation();
        } else if (backdrop === elements.imageBackdrop) {
          closeImageDialog();
        } else if (backdrop === elements.detailBackdrop) {
          void closeDetailView();
        } else {
          closeDialog(backdrop);
        }
      }
    });
  });
}

// The Journal page uses the same Log detail/editor runtime without loading the
// Log list. The dialog markup is mounted by logDialogHost.js on both pages.
function initializeDetailRuntime() {
  setupPhotoSelectionQueue();
  initializeDialogResizeProtection();

  [elements.entryBackdrop, elements.detailBackdrop, elements.imageBackdrop, elements.galleryBackdrop]
    .forEach((backdrop) => {
      backdrop.addEventListener('click', (event) => {
        if (event.target !== backdrop || isDialogResizeCloseSuppressed()) return;
        if (backdrop === elements.entryBackdrop) closeEntryDialogWithConfirmation();
        else if (backdrop === elements.imageBackdrop) closeImageDialog();
        else if (backdrop === elements.detailBackdrop) void closeDetailView();
        else closeDialog(backdrop);
      });
    });

  elements.detailContent.addEventListener('click', (event) => {
    const confirmDeleteButton = event.target.closest('[data-confirm-delete-photo]');
    if (confirmDeleteButton) {
      event.stopPropagation();
      void deleteDetailPhoto(Number(confirmDeleteButton.dataset.confirmDeletePhoto));
      return;
    }
    const cancelDeleteButton = event.target.closest('[data-cancel-delete-photo]');
    if (cancelDeleteButton) {
      event.stopPropagation();
      cancelDeleteDetailPhoto();
      return;
    }
    const deleteButton = event.target.closest('[data-delete-photo-id]');
    if (deleteButton) {
      requestDeleteDetailPhoto(Number(deleteButton.dataset.deletePhotoId), deleteButton);
      return;
    }
    const photo = event.target.closest('[data-photo-index]');
    if (photo && state.currentEntry) {
      openPhotoGallery(state.currentEntry.id, Number(photo.dataset.photoIndex));
    }
  });
  elements.detailTags.addEventListener('click', (event) => {
    const suggestion = event.target.closest('[data-detail-tag-suggestion]');
    if (suggestion) {
      const input = elements.detailTags.querySelector('#detail-tag-input');
      if (input) {
        input.value = '';
        void saveDetailTags([...detailTagNames(), suggestion.dataset.detailTagSuggestion]);
      }
      return;
    }
    const removeButton = event.target.closest('[data-remove-detail-tag]');
    if (removeButton) void saveDetailTags(detailTagNames().filter((name) => name !== removeButton.dataset.removeDetailTag));
  });
  elements.detailTags.addEventListener('input', (event) => {
    if (event.target.id === 'detail-tag-input') void renderDetailTagSuggestions(event.target);
  });
  elements.detailTags.addEventListener('focusin', (event) => {
    if (event.target.id === 'detail-tag-input') void renderDetailTagSuggestions(event.target);
  });
  elements.detailTags.addEventListener('keydown', (event) => {
    if (event.target.id === 'detail-tag-input' && event.key === 'Enter') {
      event.preventDefault();
      addDetailTag();
    }
  });

  elements.detailContent.addEventListener('dragstart', (event) => {
    const card = event.target.closest('.detail-photo-order-grid-detail .detail-photo-card');
    if (!card) return;
    state.detailDraggedPhotoId = Number(card.dataset.mediaId);
    card.classList.add('dragging');
  });
  elements.detailContent.addEventListener('dragover', (event) => {
    const draggedCard = state.detailDraggedPhotoId
      ? elements.detailContent.querySelector(`.detail-photo-order-grid-detail .detail-photo-card[data-media-id="${state.detailDraggedPhotoId}"]`)
      : null;
    const targetCard = event.target.closest('.detail-photo-order-grid-detail .detail-photo-card');
    if (!draggedCard || !targetCard || draggedCard === targetCard) return;
    event.preventDefault();
    moveDetailPhotoCard(draggedCard, targetCard, event.clientY);
  });
  elements.detailContent.addEventListener('dragend', () => {
    if (state.detailDraggedPhotoId) void saveDetailPhotoOrder();
    state.detailDraggedPhotoId = null;
    elements.detailContent.querySelectorAll('.dragging').forEach((card) => card.classList.remove('dragging'));
  });

  elements.entryEditImages.addEventListener('dragstart', (event) => {
    const card = event.target.closest('.entry-edit-photo-card');
    if (!card) return;
    state.entryEditDraggedPhotoId = Number(card.dataset.mediaId);
    card.classList.add('dragging');
  });
  elements.entryEditImages.addEventListener('dragover', (event) => {
    const draggedCard = state.entryEditDraggedPhotoId
      ? elements.entryEditImages.querySelector(`.entry-edit-photo-card[data-media-id="${state.entryEditDraggedPhotoId}"]`)
      : null;
    const targetCard = event.target.closest('.entry-edit-photo-card');
    if (!draggedCard || !targetCard || draggedCard === targetCard) return;
    event.preventDefault();
    moveEntryEditPhotoCard(draggedCard, targetCard, event.clientY);
  });
  elements.entryEditImages.addEventListener('drop', (event) => {
    const targetCard = event.target.closest('.entry-edit-photo-card');
    const draggedCard = state.entryEditDraggedPhotoId
      ? elements.entryEditImages.querySelector(`.entry-edit-photo-card[data-media-id="${state.entryEditDraggedPhotoId}"]`)
      : null;
    if (!draggedCard || !targetCard) return;
    event.preventDefault();
    moveEntryEditPhotoCard(draggedCard, targetCard, event.clientY);
  });
  elements.entryEditImages.addEventListener('dragend', () => {
    state.entryEditDraggedPhotoId = null;
    elements.entryEditImages.querySelectorAll('.dragging').forEach((card) => card.classList.remove('dragging'));
  });

  document.querySelector('#close-detail').addEventListener('click', () => void closeDetailView());
  elements.detailDateInput.addEventListener('change', () => void updateEntryDateFromJournal());
  elements.editDetailEntry.addEventListener('click', openEdit);
  elements.closeEntry.addEventListener('click', () => closeEntryDialogWithConfirmation(false));
  elements.closeGallery.addEventListener('click', () => closeDialog(elements.galleryBackdrop));
  elements.galleryPrev.addEventListener('click', () => stepGallery(-1));
  elements.galleryNext.addEventListener('click', () => stepGallery(1));
  elements.galleryPrevImage.addEventListener('click', () => stepGallery(-1));
  elements.galleryNextImage.addEventListener('click', () => stepGallery(1));
  elements.galleryThumbs.addEventListener('click', (event) => {
    const thumb = event.target.closest('[data-photo-index]');
    if (thumb && state.currentGallery) renderPhotoGallery(state.currentGallery.entry, Number(thumb.dataset.photoIndex));
  });
  elements.detailAddImages.addEventListener('click', openImageDialog);
  elements.entryForm.addEventListener('submit', submitEntry);
  elements.entryFormattingToolbar.addEventListener('mousedown', (event) => {
    if (event.target.closest('button')) event.preventDefault();
  });
  elements.entryFormattingToolbar.addEventListener('click', (event) => {
    if (event.target.closest('#entry-insert-image-holder')) {
      insertImageHolder();
      return;
    }
    const button = event.target.closest('button[data-format-command]');
    if (button) applyEntryTextFormat(button.dataset.formatCommand);
  });
  elements.entryText.addEventListener('input', () => recordEntryTextInput(elements.entryText.value));
  elements.entryText.addEventListener('beforeinput', (event) => {
    if (event.inputType === 'insertText' && event.data === 'Ω') {
      event.preventDefault();
      undoFromOptionZ();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.target === elements.entryText && isOptionZKey(event)) {
      event.preventDefault();
      undoFromOptionZ();
    }
  }, true);
  elements.entryForm.addEventListener('input', () => {
    if (state.entryFormMode === 'edit') state.entryFormDirty = true;
  });
  elements.entryForm.addEventListener('change', () => {
    if (state.entryFormMode === 'edit') state.entryFormDirty = true;
  });
  elements.entryMediaFiles.addEventListener('change', (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length > 0) appendSelectedMediaFiles(files);
    event.target.value = '';
  });
  elements.imageCancel.addEventListener('click', closeImageDialog);
  elements.imagePick.addEventListener('click', () => void openFavoriteImagePicker());
  elements.imageUpload.addEventListener('click', () => void openUploadFilePicker());
  elements.imageAdd.addEventListener('click', () => void submitDetailImages());
}

function initialize() {
  applyUrlFilters();
  fillCalendarControls();
  renderCalendar();
  initializeEvents();
  syncEntrySelectionControls();
  syncPinFilterButton();
  syncUntaggedFilterButton();
  syncRenameTagButton();
  syncOpenJournalButton();
  syncAccountGroupVisibility();
  loadAccountGroups();
  loadEntryDates();
  refreshEntries();
}

function applyUrlFilters() {
  const query = new URLSearchParams(window.location.search);
  applyFilterValues(query);
}

function applyFilterValues(values) {
  const query = values instanceof URLSearchParams ? values : new URLSearchParams(values);
  state.idFilter = query.get('id')?.trim() || '';
  state.tagFilter = query.get('tag')?.trim() || '';
  state.tagFilterIDs = (query.get('tag_id') || '')
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value > 0);
  state.descriptionFilter = query.get('description')?.trim() || '';
  state.dateRangeStart = query.get('start_date')?.trim() || '';
  state.dateRangeEnd = query.get('end_date')?.trim() || '';
  state.historyMonthDay = query.get('month_day')?.trim() || null;
  state.selectedDate = query.get('date')?.trim() || null;
  state.selectedMonth = query.get('month')?.trim() || null;
  state.trashMode = ['1', 'true'].includes((query.get('trash') || '').toLowerCase());
  state.pinFilter = ['1', 'true'].includes((query.get('pin') || '').toLowerCase());
  state.untaggedFilter = ['1', 'true'].includes((query.get('untagged') || '').toLowerCase());
  if (state.tagFilter) elements.tagFilter.value = state.tagFilter;
  if (state.descriptionFilter) elements.tagFilter.value = state.descriptionFilter;
}

function applyModuleSettings(settings = {}) {
  state.showLocation = settings.showLocation === true;
  if (state.currentEntry && elements.detailBackdrop.classList.contains('open')) {
    renderEntryDetail(state.currentEntry);
  }
}

window.addEventListener('lazylog:module-settings-changed', (event) => {
  applyModuleSettings(event.detail);
});

fetch('/api/tool/module-settings')
  .then((response) => response.ok ? response.json() : Promise.reject(new Error('Unable to load module settings.')))
  .then((settings) => applyModuleSettings(settings))
  .catch(() => {
    // Keep location hidden if module settings cannot be loaded.
  });

window.lazyLogOpenEntry = showEntry;

if (elements.entries) {
  initialize();
} else if (elements.detailBackdrop) {
  initializeDetailRuntime();
}
