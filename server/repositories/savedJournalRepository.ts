import { db } from '../db/pool';

export type SavedJournalFilters = Record<string, string>;

export interface SavedJournalFilter {
  id: number;
  title: string;
  date: string;
  pin: boolean;
  filter: SavedJournalFilters;
  filter_description: string | null;
  created_at: string;
  updated_at: string;
  updated_at_iso: string;
}

function describeSavedJournalFilter(filter: SavedJournalFilters) {
  const parts: string[] = [];
  if (filter.id) parts.push(`Log ID ${filter.id}`);
  if (filter.start_date || filter.end_date) {
    parts.push(`Date range: ${filter.start_date || 'Any'} to ${filter.end_date || 'Any'}`);
  } else if (filter.month_day) {
    parts.push(`History of date: ${filter.month_day}`);
  } else if (filter.date) {
    parts.push(`Date: ${filter.date}`);
  } else if (filter.month) {
    parts.push(`Month: ${filter.month}`);
  }
  if (filter.tag_id) {
    const ids = filter.tag_id
      .split(',')
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0);
    if (ids.length > 0) {
      const rows = db.prepare(`
        select id, name
        from tag
        where id in (${ids.map(() => '?').join(',')})
      `).all(...ids) as Array<{ id: number; name: string }>;
      const namesByID = new Map(rows.map((row) => [row.id, row.name]));
      const names = ids.map((id) => namesByID.get(id)).filter(Boolean);
      parts.push(`Tags: ${names.length > 0 ? names.join(', ') : filter.tag_id}`);
    }
  }
  if (filter.description) parts.push(`Description contains: ${filter.description}`);
  if (filter.pin === '1' || filter.pin === 'true') parts.push('Pinned Logs');
  if (filter.untagged === '1' || filter.untagged === 'true') parts.push('Untagged Logs');
  if (filter.trash === '1' || filter.trash === 'true') parts.push('Trash');
  return parts.length > 0 ? parts.join(' · ') : null;
}

interface SavedJournalFilterRow {
  id: number;
  title: string;
  date: string;
  filter: string;
  pin: number;
  created_at: string;
  updated_at: string;
  updated_at_iso: string;
}

function formatSavedJournalFilter(row: SavedJournalFilterRow): SavedJournalFilter {
  const filter = JSON.parse(row.filter) as SavedJournalFilters;
  return {
    id: row.id,
    title: row.title,
    date: row.date,
    pin: Number(row.pin) === 1,
    filter,
    filter_description: describeSavedJournalFilter(filter),
    created_at: row.created_at,
    updated_at: row.updated_at,
    updated_at_iso: row.updated_at_iso,
  };
}

function canonicalFilterJson(filters: SavedJournalFilters) {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(filters).sort(([left], [right]) => left.localeCompare(right)),
    ),
  );
}

export function listSavedJournalFilters() {
  const rows = db.prepare(`
    select id, title, date, "filter", pin, created_at, updated_at, updated_at_iso
    from journal
    order by date desc, created_at desc, id desc
  `).all() as SavedJournalFilterRow[];

  const seenFilters = new Set<string>();
  return rows
    .filter((row) => {
      const filterJson = canonicalFilterJson(JSON.parse(row.filter) as SavedJournalFilters);
      if (seenFilters.has(filterJson)) return false;
      seenFilters.add(filterJson);
      return true;
    })
    .map(formatSavedJournalFilter);
}

export function getSavedJournalFilter(id: number) {
  const row = db.prepare(`
    select id, title, date, "filter", pin, created_at, updated_at, updated_at_iso
    from journal
    where id = ?
  `).get(id) as SavedJournalFilterRow | undefined;
  return row ? formatSavedJournalFilter(row) : null;
}

export function saveJournalFilter(title: string, filters: SavedJournalFilters) {
  const filtersJson = canonicalFilterJson(filters);
  const save = db.transaction((journalTitle: string, filterJson: string) => {
    const existingRows = db.prepare(`
      select id, "filter"
      from journal
      order by updated_at desc, id desc
    `).all() as Array<{ id: number; filter: string }>;
    const existing = existingRows.find((row) => {
      try {
        return canonicalFilterJson(JSON.parse(row.filter) as SavedJournalFilters) === filterJson;
      } catch {
        return false;
      }
    });

    let id: number;
    let created: boolean;
    if (existing) {
      id = existing.id;
      created = false;
      db.prepare(`
        update journal
        set title = ?, date = date('now', 'localtime'), updated_at = current_timestamp,
          updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        where id = ?
      `).run(journalTitle, id);
    } else {
      const result = db.prepare(`
        insert into journal (title, "filter")
        values (?, ?)
      `).run(journalTitle, filterJson);
      id = Number(result.lastInsertRowid);
      created = true;
    }

    const row = db.prepare(`
      select id, title, date, "filter", pin, created_at, updated_at, updated_at_iso
      from journal
      where id = ?
    `).get(id) as SavedJournalFilterRow | undefined;

    if (!row) {
      throw new Error('Journal was not available after saving.');
    }

    return { savedJournal: formatSavedJournalFilter(row), created };
  });

  return save.immediate(title, filtersJson);
}

export function deleteSavedJournalFilter(id: number) {
  const result = db.prepare('delete from journal where id = ?').run(id);
  return result.changes > 0;
}

export function renameSavedJournalFilter(id: number, title: string) {
  const result = db.prepare(`
    update journal
    set title = ?, updated_at = current_timestamp,
      updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    where id = ?
  `).run(title, id);
  if (result.changes === 0) return null;

  const row = db.prepare(`
    select id, title, date, "filter", pin, created_at, updated_at, updated_at_iso
    from journal
    where id = ?
  `).get(id) as SavedJournalFilterRow | undefined;

  if (!row) {
    throw new Error('Journal was not available after renaming.');
  }

  return formatSavedJournalFilter(row);
}

export function updateSavedJournalDate(id: number, date: string) {
  const result = db.prepare(`
    update journal
    set date = ?, updated_at = current_timestamp,
      updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    where id = ?
  `).run(date, id);
  if (result.changes === 0) return null;

  const row = db.prepare(`
    select id, title, date, "filter", pin, created_at, updated_at, updated_at_iso
    from journal
    where id = ?
  `).get(id) as SavedJournalFilterRow | undefined;
  return row ? formatSavedJournalFilter(row) : null;
}

export function setSavedJournalPin(id: number, pin: boolean) {
  const result = db.prepare(`
    update journal
    set pin = ?, updated_at = current_timestamp,
      updated_at_iso = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    where id = ?
  `).run(pin ? 1 : 0, id);
  if (result.changes === 0) return null;

  const row = db.prepare(`
    select id, title, date, "filter", pin, created_at, updated_at, updated_at_iso
    from journal
    where id = ?
  `).get(id) as SavedJournalFilterRow | undefined;
  return row ? formatSavedJournalFilter(row) : null;
}
