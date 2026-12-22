import type { Request, Response } from 'express';
import {
  deleteSavedJournalFilter,
  getSavedJournalFilter,
  listSavedJournalFilters,
  renameSavedJournalFilter,
  saveJournalFilter,
  setSavedJournalPin,
  updateSavedJournalDate,
  type SavedJournalFilters,
} from '../repositories/savedJournalRepository';
import { HttpError } from '../utils/http';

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
] as const;

function readFilters(value: unknown): SavedJournalFilters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'filters must be an object');
  }

  const source = value as Record<string, unknown>;
  const filters: SavedJournalFilters = {};
  for (const key of filterKeys) {
    const filterValue = source[key];
    if (filterValue === undefined || filterValue === null || filterValue === '') continue;
    if (typeof filterValue !== 'string') {
      throw new HttpError(400, `Filter "${key}" must be a string`);
    }
    const normalizedValue = filterValue.trim();
    if (!normalizedValue) continue;
    filters[key] = normalizedValue;
  }

  return filters;
}

function readTitle(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(400, 'A journal title is required');
  }
  const title = value.trim();
  if (title.length > 160) {
    throw new HttpError(400, 'Journal titles must be 160 characters or fewer');
  }
  return title;
}

export async function listSavedJournals(_request: Request, response: Response) {
  response.json({ savedJournals: listSavedJournalFilters() });
}

export async function getSavedJournal(request: Request, response: Response) {
  const id = Number(request.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, 'Invalid saved journal id');
  }
  const savedJournal = getSavedJournalFilter(id);
  if (!savedJournal) {
    throw new HttpError(404, 'Saved journal not found');
  }
  response.json({ savedJournal });
}

export async function createSavedJournal(request: Request, response: Response) {
  const title = readTitle(request.body?.title);
  const filters = readFilters(request.body?.filters);
  const result = saveJournalFilter(title, filters);
  response.status(result.created ? 201 : 200).json(result);
}

export async function removeSavedJournal(request: Request, response: Response) {
  const id = Number(request.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, 'Invalid saved journal id');
  }
  if (!deleteSavedJournalFilter(id)) {
    throw new HttpError(404, 'Saved journal not found');
  }
  response.status(204).end();
}

export async function renameSavedJournal(request: Request, response: Response) {
  const id = Number(request.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, 'Invalid saved journal id');
  }
  const savedJournal = renameSavedJournalFilter(id, readTitle(request.body?.title));
  if (!savedJournal) {
    throw new HttpError(404, 'Saved journal not found');
  }
  response.json({ savedJournal });
}

export async function updateSavedJournalDateRoute(request: Request, response: Response) {
  const id = Number(request.params.id);
  const date = request.body?.date;
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, 'Invalid saved journal id');
  }
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new HttpError(400, 'Journal date must use YYYY-MM-DD format');
  }
  const savedJournal = updateSavedJournalDate(id, date);
  if (!savedJournal) {
    throw new HttpError(404, 'Saved journal not found');
  }
  response.json({ savedJournal });
}

export async function updateSavedJournalPinRoute(request: Request, response: Response) {
  const id = Number(request.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, 'Invalid saved journal id');
  }
  if (typeof request.body?.pin !== 'boolean') {
    throw new HttpError(400, 'pin must be a boolean');
  }
  const savedJournal = setSavedJournalPin(id, request.body.pin);
  if (!savedJournal) throw new HttpError(404, 'Saved journal not found');
  response.json({ savedJournal });
}
