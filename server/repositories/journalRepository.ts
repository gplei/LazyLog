import { db } from '../db/pool';
import type { JournalEntryDetail, JournalTag } from '../types/journal';
import { parseTagNames } from '../utils/tags';
import { normalizeUploadFilePath, resolveThumbnailPublicPath, resolveUploadPublicPath } from '../utils/uploads';

type DbRow = Record<string, unknown>;

export type EntryLocation = {
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
};

function placeholders(count: number) {
  return Array.from({ length: count }, () => '?').join(', ');
}

function uniqueStrings(values: string[]) {
  const seen = new Set<string>();
  const uniqueValues: string[] = [];

  for (const value of values) {
    if (seen.has(value)) continue;
    seen.add(value);
    uniqueValues.push(value);
  }

  return uniqueValues;
}

function allRows<T extends DbRow = DbRow>(sql: string, params: unknown[] = []) {
  return db.prepare(sql).all(...params) as T[];
}

function getRow<T extends DbRow = DbRow>(sql: string, params: unknown[] = []) {
  return db.prepare(sql).get(...params) as T | undefined;
}

export function getJournalEntryIdByClientUUID(clientUUID: string) {
  const row = getRow<{ id: number }>('select id from entry where client_uuid = ?', [clientUUID]);
  return row ? Number(row.id) : null;
}

function formatEntry(row: DbRow) {
  return {
    id: Number(row.id),
    entry_date: String(row.entry_date),
    raw_text: String(row.raw_text),
    latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude),
    location_name: row.location_name ? String(row.location_name) : null,
    created_at: String(row.created_at),
    updated_at_iso: String(row.updated_at_iso),
    pin: Number(row.pin) === 1,
    deleted: Number(row.deleted) === 1,
    photo_count: Number(row.photo_count ?? 0),
    cover_photo_path: row.cover_photo_path ? resolveUploadPublicPath(String(row.cover_photo_path)) : null,
    cover_thumbnail_path: row.cover_photo_path ? resolveThumbnailPublicPath(String(row.cover_photo_path)) : null,
  };
}

function getMediaRowsByPaths(filePaths: string[]) {
  const normalizedFilePaths = uniqueStrings(
    filePaths
      .map((filePath) => normalizeUploadFilePath(filePath))
      .filter((filePath) => filePath.trim().length > 0),
  );

  if (normalizedFilePaths.length === 0) {
    return [] as Array<{ id: number; file_path: string }>;
  }

  const insertMedia = db.prepare('insert or ignore into media (file_path) values (?)');
  for (const filePath of normalizedFilePaths) {
    insertMedia.run(filePath);
  }

  const rows = allRows<{ id: number; file_path: string }>(
    `select id, file_path
     from media
     where file_path in (${placeholders(normalizedFilePaths.length)})`,
    normalizedFilePaths,
  );

  const rowByPath = new Map(rows.map((row) => [String(row.file_path), row]));
  return normalizedFilePaths
    .map((filePath) => rowByPath.get(filePath))
    .filter((row): row is { id: number; file_path: string } => Boolean(row));
}

export function ensureMediaPin(filePath: string, pinIfMissing = false) {
  const normalizedFilePath = normalizeUploadFilePath(filePath);
  if (!normalizedFilePath) return false;
  db.prepare('insert or ignore into media (file_path, pin) values (?, ?)').run(normalizedFilePath, pinIfMissing ? 1 : 0);
  if (pinIfMissing) {
    db.prepare('update media set pin = 1 where file_path = ?').run(normalizedFilePath);
  }
  const row = getRow<{ pin: number }>('select pin from media where file_path = ?', [normalizedFilePath]);
  return Number(row?.pin) === 1;
}

export function setMediaPin(filePath: string, pin: boolean) {
  const normalizedFilePath = normalizeUploadFilePath(filePath);
  if (!normalizedFilePath) return false;
  const result = db.prepare(
    `update media
     set pin = ?, updated_at = CURRENT_TIMESTAMP,
         updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     where file_path = ?`,
  ).run(pin ? 1 : 0, normalizedFilePath);
  return result.changes > 0;
}

export function toggleMediaPin(filePath: string) {
  const normalizedFilePath = normalizeUploadFilePath(filePath);
  if (!normalizedFilePath) return null;
  const row = getRow<{ pin: number }>('select pin from media where file_path = ?', [normalizedFilePath]);
  if (!row) return null;

  const pin = Number(row.pin) !== 1;
  setMediaPin(normalizedFilePath, pin);
  return { pin };
}

export function toggleEntryMediaPin(entryId: number, entryMediaId: number) {
  const row = getRow<{ pin: number }>(
    `select m.pin
     from entry_media em
     join media m on m.id = em.media_id
     where em.entry_id = ? and em.id = ?`,
    [entryId, entryMediaId],
  );
  if (!row) return null;

  const pin = Number(row.pin) !== 1;
  db.prepare(
    `update media
     set pin = ?, updated_at = CURRENT_TIMESTAMP,
         updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     where id = (select media_id from entry_media where entry_id = ? and id = ?)`,
  ).run(pin ? 1 : 0, entryId, entryMediaId);
  return { pin };
}

export function getMediaPin(filePath: string) {
  const normalizedFilePath = normalizeUploadFilePath(filePath);
  if (!normalizedFilePath) return false;
  const row = getRow<{ pin: number }>('select pin from media where file_path = ?', [normalizedFilePath]);
  return Number(row?.pin) === 1;
}

export function deleteUnreferencedMedia(filePath: string) {
  const normalizedFilePath = normalizeUploadFilePath(filePath);
  if (!normalizedFilePath || hasMediaReferences(Number(getRow<{ id: number }>('select id from media where file_path = ?', [normalizedFilePath])?.id))) {
    return false;
  }
  db.prepare('delete from media where file_path = ?').run(normalizedFilePath);
  return true;
}

function getEntryMediaRows(entryId: number) {
  return allRows<{
    id: number;
    entry_id: number;
    media_id: number;
    file_path: string;
    sort_order: number;
    is_cover: number;
  }>(
    `select em.id, em.entry_id, em.media_id, m.file_path, em.sort_order, em.is_cover
     from entry_media em
     join media m on m.id = em.media_id
     where em.entry_id = ?
     order by em.sort_order asc, em.id asc`,
    [entryId],
  );
}

function getNextEntryMediaSortOrder(entryId: number) {
  const row = getRow<{ max_sort_order: number }>(
    `select coalesce(max(sort_order), -1) as max_sort_order
     from entry_media
     where entry_id = ?`,
    [entryId],
  );

  return Number(row?.max_sort_order ?? -1) + 1;
}

function reorderEntryMedia(entryId: number, orderedMediaIds: number[]) {
  const currentRows = getEntryMediaRows(entryId);

  if (currentRows.length === 0) {
    return;
  }

  const currentRowsById = new Map(currentRows.map((row) => [Number(row.id), row]));
  const orderedRows: typeof currentRows = [];
  const seen = new Set<number>();

  for (const mediaId of orderedMediaIds) {
    if (seen.has(mediaId)) continue;
    const row = currentRowsById.get(mediaId);
    if (!row) continue;
    orderedRows.push(row);
    seen.add(mediaId);
  }

  for (const row of currentRows) {
    const rowId = Number(row.id);
    if (seen.has(rowId)) continue;
    orderedRows.push(row);
  }

  const updateEntryMedia = db.prepare(
    `update entry_media
     set sort_order = ?, updated_at = CURRENT_TIMESTAMP,
       updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     where id = ?`,
  );

  orderedRows.forEach((row, index) => {
    const rowId = Number(row.id);
    updateEntryMedia.run(index, rowId);
  });
}

function normalizeEntryMediaOrder(entryId: number) {
  const rows = getEntryMediaRows(entryId);
  const updateOrder = db.prepare(
    `update entry_media
     set sort_order = ?,
         updated_at = CURRENT_TIMESTAMP,
         updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     where id = ?`,
  );

  rows.forEach((row, index) => {
    updateOrder.run(index, Number(row.id));
  });
}

function updateEntryMediaMetadata(entryId: number) {
  const current = getRow<{ updated_at_iso: string }>(
    'select updated_at_iso from entry where id = ?',
    [entryId],
  );
  const now = new Date().toISOString();
  let updatedAtISO = now;
  if (current?.updated_at_iso && current.updated_at_iso >= updatedAtISO) {
    const currentTime = Date.parse(current.updated_at_iso);
    updatedAtISO = Number.isNaN(currentTime)
      ? now
      : new Date(currentTime + 1).toISOString();
  }
  db.prepare(
    `update entry
     set updated_at = CURRENT_TIMESTAMP,
       updated_at_iso = ?
     where id = ?`,
  ).run(updatedAtISO, entryId);
}

export function addTagToEntries(entryIds: number[], tagName: string) {
  const normalizedTagNames = parseTagNames(tagName);
  const uniqueEntryIds = Array.from(new Set(entryIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (normalizedTagNames.length !== 1 || uniqueEntryIds.length === 0) return 0;

  const addTag = db.transaction(() => {
    const tag = createTags(normalizedTagNames)[0];
    if (!tag) return 0;

    const insertEntryTag = db.prepare(
      'insert or ignore into entry_tag (entry_id, tag_id) select ?, ? where exists (select 1 from entry where id = ? and deleted = 0)',
    );
    const touchEntry = db.prepare(
      `update entry
       set updated_at = CURRENT_TIMESTAMP,
           updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       where id = ? and deleted = 0`,
    );
    let changedCount = 0;

    for (const entryId of uniqueEntryIds) {
      const result = insertEntryTag.run(entryId, tag.id, entryId);
      if (result.changes > 0) {
        touchEntry.run(entryId);
        changedCount += 1;
      }
    }

    return changedCount;
  });

  return addTag();
}

export function removeTagFromEntries(entryIds: number[], tagName: string) {
  const normalizedTagNames = parseTagNames(tagName);
  const uniqueEntryIds = Array.from(new Set(entryIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (normalizedTagNames.length !== 1 || uniqueEntryIds.length === 0) return 0;

  const tag = getRow<{ id: number }>('select id from tag where name = ?', [normalizedTagNames[0]]);
  if (!tag) return 0;

  const removeTag = db.transaction(() => {
    const deleteEntryTag = db.prepare('delete from entry_tag where entry_id = ? and tag_id = ?');
    const touchEntry = db.prepare(
      `update entry
       set updated_at = CURRENT_TIMESTAMP,
           updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       where id = ?`,
    );
    let changedCount = 0;

    for (const entryId of uniqueEntryIds) {
      const result = deleteEntryTag.run(entryId, tag.id);
      if (result.changes > 0) {
        touchEntry.run(entryId);
        changedCount += 1;
      }
    }

    return changedCount;
  });

  return removeTag();
}

function hasMediaReferences(mediaId: number) {
  const row = getRow<{ ref_count: number }>(
    `select count(*) as ref_count
     from entry_media
     where media_id = ?`,
    [mediaId],
  );

  return Number(row?.ref_count ?? 0) > 0;
}

function insertEntryMedia(entryId: number, filePaths: string[], startingSortOrder = 0) {
  const mediaRows = getMediaRowsByPaths(filePaths);

  if (mediaRows.length === 0) {
    return;
  }

  const existingMediaIds = new Set(
    allRows<{ media_id: number }>(
      `select media_id
       from entry_media
       where entry_id = ?`,
      [entryId],
    ).map((row) => Number(row.media_id)),
  );

  const insertEntryMediaRow = db.prepare(
    `insert into entry_media (entry_id, media_id, sort_order, is_cover)
     values (?, ?, ?, 0)`,
  );

  let offset = 0;
  mediaRows.forEach((mediaRow) => {
    if (existingMediaIds.has(mediaRow.id)) {
      return;
    }

    const sortOrder = startingSortOrder + offset;
    insertEntryMediaRow.run(entryId, mediaRow.id, sortOrder);
    offset += 1;
  });
}

function createTags(tagNames: string[]) {
  if (tagNames.length === 0) {
    return [] as JournalTag[];
  }

  const insertTag = db.prepare('insert or ignore into tag (name) values (?)');

  for (const tagName of tagNames) {
    insertTag.run(tagName);
  }

  return allRows(`select id, name, pin from tag where name in (${placeholders(tagNames.length)})`, tagNames)
    .map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      pin: Number(row.pin) === 1,
    }));
}

function linkEntryTags(entryId: number, tagNames: string[]) {
  const tags = createTags(tagNames);

  if (tags.length === 0) {
    return;
  }

  const insertEntryTag = db.prepare(
    'insert or ignore into entry_tag (entry_id, tag_id) values (?, ?)',
  );

  for (const tag of tags) {
    insertEntryTag.run(entryId, tag.id);
  }
}

function getTagsForEntry(entryId: number) {
  return allRows(
    `select t.id, t.name, t.pin
     from entry_tag et
     join tag t on t.id = et.tag_id
     where et.entry_id = ?
     order by t.name asc`,
    [entryId],
  ).map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    pin: Number(row.pin) === 1,
  }));
}

function localToday() {
  const row = getRow<{ entry_date: string }>(
    `select date('now', 'localtime') as entry_date`,
  );

  return row?.entry_date ?? '';
}

export async function createJournalEntry(
  rawText: string,
  filePaths: string[],
  tags: string[] = [],
  entryDate: string | null = null,
  clientUUID: string | null = null,
  location: EntryLocation = { latitude: null, longitude: null, location_name: null },
) {
  const createEntry = db.transaction(() => {
    const resolvedEntryDate = entryDate ?? localToday();
    const entryResult = db
      .prepare(
        `insert into entry (entry_date, raw_text, pin, client_uuid, latitude, longitude, location_name)
         values (?, ?, 0, ?, ?, ?, ?)`,
      )
      .run(resolvedEntryDate, rawText, clientUUID, location.latitude, location.longitude, location.location_name);

    const entryId = Number(entryResult.lastInsertRowid);
    insertEntryMedia(entryId, filePaths);

    const normalizedTags = parseTagNames(tags);
    if (normalizedTags.length > 0) {
      linkEntryTags(entryId, normalizedTags);
    }

    return entryId;
  });

  try {
    return createEntry();
  } catch (error) {
    if (clientUUID && error instanceof Error && error.message.includes('entry.client_uuid')) {
      const existingId = getJournalEntryIdByClientUUID(clientUUID);
      if (existingId) return existingId;
    }
    throw error;
  }
}

export async function getJournalEntries(
  tag?: string | null,
  date?: string | null,
  month?: string | null,
  monthDay?: string | null,
  pin?: boolean | null,
  untagged?: boolean | null,
  limit = 20,
  offset = 0,
  description?: string | null,
  includeDeleted = false,
  startDate?: string | null,
  endDate?: string | null,
  id?: string | null,
  tagIDs?: string | null,
) {
  const filters: string[] = [];
  const params: unknown[] = [];

  filters.push(includeDeleted ? 'e.deleted = 1' : 'e.deleted = 0');

  if (typeof id === 'string' && /^\d+$/.test(id.trim())) {
    filters.push('e.id = ?');
    params.push(Number(id.trim()));
  }

  if (
    (typeof startDate === 'string' && startDate.trim().length > 0)
    || (typeof endDate === 'string' && endDate.trim().length > 0)
  ) {
    let rangeStart = typeof startDate === 'string' ? startDate.trim() : '';
    let rangeEnd = typeof endDate === 'string' ? endDate.trim() : '';
    if (rangeStart && rangeEnd && rangeStart > rangeEnd) {
      [rangeStart, rangeEnd] = [rangeEnd, rangeStart];
    }

    if (rangeStart) {
      filters.push('e.entry_date >= ?');
      params.push(rangeStart);
    }
    if (rangeEnd) {
      filters.push('e.entry_date <= ?');
      params.push(rangeEnd);
    }
  } else if (typeof date === 'string' && date.trim().length > 0) {
    filters.push('e.entry_date = ?');
    params.push(date.trim());
  } else if (typeof monthDay === 'string' && /^\d{2}-\d{2}$/.test(monthDay.trim())) {
    filters.push("substr(e.entry_date, 6, 5) = ?");
    params.push(monthDay.trim());
  } else if (typeof month === 'string' && month.trim().length > 0) {
    filters.push('substr(e.entry_date, 1, 7) = ?');
    params.push(month.trim());
  }

  if (typeof tag === 'string' && tag.trim().length > 0) {
    const tagNames = parseTagNames(tag);

    if (tagNames.length > 0) {
      filters.push(`e.id in (
        select et.entry_id
        from entry_tag et
        join tag t on t.id = et.tag_id
        where t.name in (${placeholders(tagNames.length)})
        group by et.entry_id
        having count(distinct t.name) = ?
      )`);
      params.push(...tagNames);
      params.push(tagNames.length);
    }
  }

  if (typeof tagIDs === 'string' && tagIDs.trim().length > 0) {
    const ids = tagIDs
      .split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0);
    const uniqueIDs = [...new Set(ids)];

    if (uniqueIDs.length > 0) {
      filters.push(`e.id in (
        select et.entry_id
        from entry_tag et
        where et.tag_id in (${placeholders(uniqueIDs.length)})
        group by et.entry_id
        having count(distinct et.tag_id) = ?
      )`);
      params.push(...uniqueIDs);
      params.push(uniqueIDs.length);
    }
  }

  if (typeof description === 'string' && description.trim().length > 0) {
    filters.push('instr(lower(e.raw_text), lower(?)) > 0');
    params.push(description.trim());
  }

  if (pin) {
    filters.push('e.pin = 1');
  }

  if (untagged) {
    filters.push(`not exists (
      select 1
      from entry_tag et
      where et.entry_id = e.id
    )`);
  }

  const filterClause = filters.length > 0 ? `where ${filters.join(' and ')}` : '';

  const rows = allRows(
    `select e.id, e.entry_date, e.raw_text, e.created_at, e.updated_at_iso,
      e.pin,
      e.deleted,
      e.latitude,
      e.longitude,
      e.location_name,
      count(*) over() as total_count,
      (select count(*) from entry_media where entry_id = e.id) as photo_count,
      m.file_path as cover_photo_path
     from entry e
     left join entry_media em
       on em.id = (
         select id
         from entry_media
         where entry_id = e.id
         order by sort_order asc, id asc
         limit 1
       )
     left join media m
       on m.id = em.media_id
     ${filterClause}
     order by e.entry_date desc, e.created_at desc, e.id desc
     limit ? offset ?`,
    [...params, limit, offset],
  );

  return {
    entries: rows.map((row) => ({
      ...formatEntry(row),
      tags: getTagsForEntry(Number(row.id)),
    })),
    total: rows.length > 0 ? Number(rows[0].total_count) : 0,
  };
}

export async function getJournalEntryDates() {
  const rows = allRows(
    `select distinct entry_date
     from entry
     where deleted = 0
     order by entry_date desc`,
  );

  return rows.map((row) => String(row.entry_date));
}

export async function getJournalEntry(id: number) {
  const entryRow = getRow(
    `select entry.id, entry.entry_date, entry.raw_text, entry.created_at, entry.updated_at_iso,
      entry.pin,
      entry.deleted,
      entry.latitude,
      entry.longitude,
      entry.location_name,
      m.file_path as cover_photo_path
     from entry
     left join entry_media em
       on em.id = (
         select id
         from entry_media
         where entry_id = entry.id
         order by sort_order asc, id asc
         limit 1
       )
     left join media m
       on m.id = em.media_id
     where entry.id = ?`,
    [id],
  );

  if (!entryRow) {
    return null;
  }

  const photos = allRows(
    `select em.id, em.entry_id, m.file_path, m.pin, em.sort_order, em.is_cover
     from entry_media em
     join media m on m.id = em.media_id
     where em.entry_id = ?
     order by em.sort_order asc, em.id asc`,
    [id],
  );

  return {
    id: Number(entryRow.id),
    entry_date: String(entryRow.entry_date),
    raw_text: String(entryRow.raw_text),
    created_at: String(entryRow.created_at),
    updated_at_iso: String(entryRow.updated_at_iso),
    pin: Number(entryRow.pin) === 1,
    deleted: Number(entryRow.deleted) === 1,
    latitude: entryRow.latitude == null ? null : Number(entryRow.latitude),
    longitude: entryRow.longitude == null ? null : Number(entryRow.longitude),
    location_name: entryRow.location_name ? String(entryRow.location_name) : null,
    cover_photo_path: entryRow.cover_photo_path ? resolveUploadPublicPath(String(entryRow.cover_photo_path)) : null,
    cover_thumbnail_path: entryRow.cover_photo_path ? resolveThumbnailPublicPath(String(entryRow.cover_photo_path)) : null,
    photos: photos.map((row) => ({
      id: Number(row.id),
      entry_id: Number(row.entry_id),
      file_path: resolveUploadPublicPath(String(row.file_path)),
      thumbnail_path: resolveThumbnailPublicPath(String(row.file_path)),
      pin: Number(row.pin) === 1,
      sort_order: Number(row.sort_order),
      is_cover: Number(row.sort_order) === 0,
    })),
    tags: getTagsForEntry(id),
  } satisfies JournalEntryDetail;
}

export async function getJournalEntryChanges(cursor = '', limit = 100) {
  const separatorIndex = cursor.lastIndexOf('|');
  const updatedAtISO = separatorIndex >= 0 ? cursor.slice(0, separatorIndex) : cursor;
  const entryID = separatorIndex >= 0 ? Number(cursor.slice(separatorIndex + 1)) || 0 : 0;
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const rows = allRows<{ id: number; updated_at_iso: string }>(
    `select id, updated_at_iso
     from entry
     where updated_at_iso > ?
        or (updated_at_iso = ? and id > ?)
     order by updated_at_iso asc, id asc
     limit ?`,
    [updatedAtISO, updatedAtISO, entryID, safeLimit],
  );
  const entries = (await Promise.all(rows.map((row) => getJournalEntry(Number(row.id))))).filter(
    (entry): entry is NonNullable<Awaited<ReturnType<typeof getJournalEntry>>> => Boolean(entry),
  );
  const last = rows.at(-1);
  // Tags are a small catalog and do not share the entry change cursor.
  // Returning the catalog on every incremental page prevents a tag rename
  // from being skipped when its timestamp is older than the entry cursor.
  const tags = allRows(
    `select id, name, pin, created_at, updated_at_iso
     from tag
     order by id asc`,
  ).map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    pin: Number(row.pin) === 1,
    created_at: String(row.created_at),
    updated_at_iso: String(row.updated_at_iso),
  }));
  const entryCursor = last ? `${last.updated_at_iso}|${last.id}` : cursor;
  return {
    entries,
    tags,
    next_cursor: entryCursor,
    has_more: rows.length === safeLimit,
  };
}

export function getEntriesReferencingPhoto(filePath: string) {
  return allRows<{ id: number; entry_date: string }>(
    `select e.id, e.entry_date
     from entry_media em
     join media m on m.id = em.media_id
     join entry e on e.id = em.entry_id
     where m.file_path = ?
     order by e.entry_date desc, e.id desc`,
    [filePath],
  );
}

export async function updateJournalEntry(
  id: number,
  rawText: string,
  entryDate: string | null,
  addedFilePaths: string[],
  orderedMediaIds: number[] = [],
  tags: string[] = [],
) {
  const updateEntry = db.transaction(() => {
    const entryResult = db
      .prepare(
        `update entry
         set raw_text = ?,
           entry_date = coalesce(?, entry_date),
           updated_at = CURRENT_TIMESTAMP,
           updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         where id = ?`,
      )
      .run(rawText, entryDate, id);

    if (entryResult.changes === 0) {
      return null;
    }

    const normalizedTags = parseTagNames(tags);
    db.prepare('delete from entry_tag where entry_id = ?').run(id);

    if (normalizedTags.length > 0) {
      linkEntryTags(id, normalizedTags);
    }

    const nextSortOrder = getNextEntryMediaSortOrder(id);
    insertEntryMedia(id, addedFilePaths, nextSortOrder);
    if (orderedMediaIds.length > 0) {
      reorderEntryMedia(id, orderedMediaIds);
    }
    updateEntryMediaMetadata(id);

    return [];
  });

  return updateEntry();
}

export async function reorderJournalEntryMedia(
  id: number,
  orderedMediaIds: number[] = [],
) {
  const reorderMedia = db.transaction(() => {
    const entry = getRow<{ id: number }>(
      `select id
       from entry
       where id = ?`,
      [id],
    );

    if (!entry) {
      return null;
    }

    reorderEntryMedia(id, orderedMediaIds);
    updateEntryMediaMetadata(id);
    return id;
  });

  return reorderMedia();
}

export async function removeJournalEntryMedia(entryId: number, entryMediaId: number) {
  const removeMedia = db.transaction(() => {
    const mediaRow = getRow<{ media_id: number; file_path: string }>(
      `select em.media_id, m.file_path
       from entry_media em
       join media m on m.id = em.media_id
       where em.entry_id = ?
         and em.id = ?`,
      [entryId, entryMediaId],
    );

    if (!mediaRow) {
      return null;
    }

    const deleteResult = db
      .prepare(
        `delete from entry_media
         where entry_id = ?
           and id = ?`,
      )
      .run(entryId, entryMediaId);

    if (deleteResult.changes === 0) {
      return null;
    }

    normalizeEntryMediaOrder(entryId);

    const normalizedFilePath = normalizeUploadFilePath(String(mediaRow.file_path));
    const isReusableUpload = normalizedFilePath.includes('/');
    if (!hasMediaReferences(Number(mediaRow.media_id)) && !isReusableUpload) {
      db.prepare('delete from media where id = ?').run(Number(mediaRow.media_id));
      updateEntryMediaMetadata(entryId);
      return [resolveUploadPublicPath(String(mediaRow.file_path))];
    }

    updateEntryMediaMetadata(entryId);
    return [];
  });

  return removeMedia();
}

export async function toggleJournalEntryPin(id: number) {
  const togglePin = db.transaction(() => {
    const entryResult = db
      .prepare(
        `update entry
         set pin = case when coalesce(pin, 0) = 1 then 0 else 1 end,
           updated_at = CURRENT_TIMESTAMP,
           updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         where id = ?`,
      )
      .run(id);

    if (entryResult.changes === 0) {
      return null;
    }

    const entry = getRow(
      `select id, pin
       from entry
       where id = ?`,
      [id],
    );

    if (!entry) {
      return null;
    }

    return {
      id: Number(entry.id),
      pin: Number(entry.pin) === 1,
    };
  });

  return togglePin();
}

export async function deleteJournalEntry(id: number) {
  const deleteEntry = db.transaction(() => {
    const photoRows = allRows(
      `select m.file_path
       from entry_media em
       join media m on m.id = em.media_id
       where em.entry_id = ?`,
      [id],
    );

    const entryResult = db.prepare('delete from entry where id = ?').run(id);

    if (entryResult.changes === 0) {
      return null;
    }

    return photoRows.map((row) => resolveUploadPublicPath(String(row.file_path)));
  });

  return deleteEntry();
}

export async function trashJournalEntries(ids: number[]) {
  const trash = db.transaction(() => {
    if (ids.length === 0) return 0;
    const placeholdersText = placeholders(ids.length);
    return db.prepare(`update entry set deleted = 1, updated_at = CURRENT_TIMESTAMP, updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where id in (${placeholdersText}) and deleted = 0`).run(...ids).changes;
  });
  return trash();
}

export async function restoreJournalEntries(ids: number[]) {
  const restore = db.transaction(() => {
    if (ids.length === 0) return 0;
    const placeholdersText = placeholders(ids.length);
    return db.prepare(`update entry set deleted = 0, updated_at = CURRENT_TIMESTAMP, updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where id in (${placeholdersText}) and deleted = 1`).run(...ids).changes;
  });
  return restore();
}

export async function permanentlyDeleteJournalEntries(ids: number[]) {
  const remove = db.transaction(() => {
    const removedPaths: string[] = [];
    const idsToRemove = ids.length > 0
      ? ids
      : allRows<{ id: number }>('select id from entry where deleted = 1').map((row) => Number(row.id));
    for (const id of idsToRemove) {
      const photoRows = allRows(
        `select m.file_path from entry_media em join media m on m.id = em.media_id where em.entry_id = ?`,
        [id],
      );
      const result = db.prepare('delete from entry where id = ? and deleted = 1').run(id);
      if (result.changes > 0) removedPaths.push(...photoRows.map((row) => resolveUploadPublicPath(String(row.file_path))));
    }
    return removedPaths;
  });
  return remove();
}

export async function getTags(search?: string | null, limit = 20) {
  const query = search?.trim();
  if (!query) {
    return [];
  }

  const rows = allRows(
    `select name
     from tag
     where lower(name) like lower(?)
     order by name asc
    limit ?`,
      [`%${query}%`, Math.min(Math.max(limit, 1), 100)],
  );

  return rows.map((row) => String(row.name));
}

export async function getTagOptions(search?: string | null, ids?: string | null, limit = 20) {
  const normalizedIDs = (ids || '')
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value > 0);
  const uniqueIDs = [...new Set(normalizedIDs)];
  const query = search?.trim();
  const maxLimit = Math.min(Math.max(limit, 1), 100);

  if (uniqueIDs.length > 0) {
    const rows = allRows(
      `select t.id, t.name, t.pin, count(et.entry_id) as entry_count
       from tag t
       left join entry_tag et on et.tag_id = t.id
       where t.id in (${placeholders(uniqueIDs.length)})
       group by t.id, t.name, t.pin
       order by name asc`,
      uniqueIDs,
    );
    return rows.map((row) => ({ id: Number(row.id), name: String(row.name), pin: Number(row.pin) === 1, entry_count: Number(row.entry_count) }));
  }

  if (!query) {
    const rows = allRows(
      `select t.id, t.name, t.pin, count(et.entry_id) as entry_count
       from tag t
       left join entry_tag et on et.tag_id = t.id
       where t.pin = 1
       group by t.id, t.name, t.pin
       order by t.name asc
       limit ?`,
      [maxLimit],
    );
    return rows.map((row) => ({ id: Number(row.id), name: String(row.name), pin: true, entry_count: Number(row.entry_count) }));
  }

  const rows = allRows(
    `select t.id, t.name, t.pin, count(et.entry_id) as entry_count
     from tag t
     left join entry_tag et on et.tag_id = t.id
     where lower(t.name) like lower(?)
     group by t.id, t.name, t.pin
     order by t.name asc
     limit ?`,
    [`%${query}%`, maxLimit],
  );
  return rows.map((row) => ({ id: Number(row.id), name: String(row.name), pin: Number(row.pin) === 1, entry_count: Number(row.entry_count) }));
}

export async function setTagPinned(id: number, pin: boolean) {
  const result = db.prepare(
    `update tag
     set pin = ?,
         updated_at = CURRENT_TIMESTAMP,
         updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     where id = ?`,
  ).run(pin ? 1 : 0, id);
  if (result.changes === 0) return null;
  return getRow<{ id: number; name: string; pin: number }>(
    'select id, name, pin from tag where id = ?',
    [id],
  );
}

export async function renameTag(oldName: string, newName: string) {
  const rename = db.transaction(() => {
    const tag = getRow<{ id: number; name: string }>(
      'select id, name from tag where name = ?',
      [oldName],
    );

    if (!tag) {
      return { kind: 'not_found' as const };
    }

    const duplicate = getRow<{ id: number }>(
      'select id from tag where name = ? and id <> ?',
      [newName, tag.id],
    );

    if (duplicate) {
      return { kind: 'duplicate' as const };
    }

    if (tag.name === newName) {
      return {
        kind: 'renamed' as const,
        id: Number(tag.id),
        name: tag.name,
      };
    }

    db.prepare(
      `update tag
       set name = ?,
           updated_at = CURRENT_TIMESTAMP,
           updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       where id = ?`,
    ).run(newName, tag.id);

    return {
      kind: 'renamed' as const,
      id: Number(tag.id),
      name: newName,
    };
  });

  return rename();
}

export async function deleteUnusedTag(id: number) {
  const remove = db.transaction(() => {
    const tag = getRow<{ id: number }>('select id from tag where id = ?', [id]);
    if (!tag) return { kind: 'not_found' as const };

    const link = getRow<{ entry_id: number }>(
      'select entry_id from entry_tag where tag_id = ? limit 1',
      [id],
    );
    if (link) return { kind: 'in_use' as const };

    db.prepare('delete from tag where id = ?').run(id);
    return { kind: 'deleted' as const };
  });

  return remove();
}
