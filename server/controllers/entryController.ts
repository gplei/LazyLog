import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { readdir, stat } from 'fs/promises';
import path from 'path';
import {
  createJournalEntry,
  getJournalEntryIdByClientUUID,
  getEntriesReferencingPhoto,
  permanentlyDeleteJournalEntries,
  restoreJournalEntries,
  trashJournalEntries,
  getJournalEntries,
  getJournalEntry,
  getJournalEntryChanges,
  getJournalEntryDates,
  reorderJournalEntryMedia,
  removeJournalEntryMedia,
  updateJournalEntry,
  addTagToEntries,
  removeTagFromEntries,
  toggleJournalEntryPin,
  ensureMediaPin,
  setMediaPin,
  toggleMediaPin,
  getMediaPin,
  deleteUnreferencedMedia,
  toggleEntryMediaPin,
} from '../repositories/journalRepository';
import { env } from '../config/env';
import { deleteFavoritePhotoFile, removePhotoFiles, saveUploadedPhotos } from '../services/photoStorage';
import { HttpError } from '../utils/http';
import type { EntryLocation } from '../repositories/journalRepository';
import { parseTagNames } from '../utils/tags';
import { FAVORITE_DIRECTORY, normalizeUploadFilePath, resolveUploadPublicPath, THUMBNAIL_DIRECTORY } from '../utils/uploads';
import { recordSyncDiagnostic, safeErrorMessage } from '../services/syncDiagnostics';

function parseEntryId(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

type MediaItemInput =
  | { type: 'existing'; file_path: string }
  | { type: 'upload' };

function parseMediaItems(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    return [];
  }

  try {
    const parsedValue = JSON.parse(value) as unknown;

    if (!Array.isArray(parsedValue)) {
      return [];
    }

    return parsedValue
      .map((item): MediaItemInput | null => {
        if (!item || typeof item !== 'object') {
          return null;
        }

        const type = typeof (item as { type?: unknown }).type === 'string'
          ? (item as { type: string }).type
          : '';

        if (type === 'existing') {
          const filePath = typeof (item as { file_path?: unknown }).file_path === 'string'
            ? (item as { file_path: string }).file_path.trim()
            : '';

          const normalizedFilePath = normalizeUploadFilePath(filePath);
          return normalizedFilePath ? { type: 'existing', file_path: normalizedFilePath } : null;
        }

        if (type === 'upload') {
          return { type: 'upload' };
        }

        return null;
      })
      .filter((item): item is MediaItemInput => Boolean(item));
  } catch {
    return [];
  }
}

function parseMediaId(value: unknown) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }

  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function parseMediaIds(value: unknown) {
  if (!value) {
    return [];
  }

  const parsedValue =
    typeof value === 'string'
      ? JSON.parse(value) as unknown
      : value;

  if (!Array.isArray(parsedValue)) {
    return [];
  }

  return parsedValue
    .map((mediaId) => Number(mediaId))
    .filter((mediaId) => Number.isInteger(mediaId) && mediaId > 0);
}

function readTrimmedBodyString(request: Request, fieldName: string) {
  const value = request.body[fieldName] as unknown;
  return typeof value === 'string' ? value.trim() : '';
}

function readEntryDate(request: Request) {
  const value = readTrimmedBodyString(request, 'entry_date');

  if (!value) {
    return null;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, 'entry_date must use YYYY-MM-DD format');
  }

  const parsedDate = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new HttpError(400, 'entry_date is invalid');
  }

  const normalizedDate = [
    parsedDate.getFullYear(),
    String(parsedDate.getMonth() + 1).padStart(2, '0'),
    String(parsedDate.getDate()).padStart(2, '0'),
  ].join('-');
  if (normalizedDate !== value) {
    throw new HttpError(400, 'entry_date is invalid');
  }

  return value;
}

function readCreateLocation(request: Request): EntryLocation {
  const latitude = request.body.latitude === undefined || request.body.latitude === '' ? null : Number(request.body.latitude);
  const longitude = request.body.longitude === undefined || request.body.longitude === '' ? null : Number(request.body.longitude);
  if ((latitude === null) !== (longitude === null)
    || (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90))
    || (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180))) {
    throw new HttpError(400, 'Invalid location coordinates');
  }
  const locationName = typeof request.body.location_name === 'string' && request.body.location_name.trim()
    ? request.body.location_name.trim()
    : null;
  return { latitude, longitude, location_name: locationName };
}

function uploadedFiles(request: Request) {
  return Array.isArray(request.files) ? request.files : [];
}

const uploadFileExtensions = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.bmp', '.tif', '.tiff']);

function toUploadPublicPath(fileName: string) {
  return resolveUploadPublicPath(fileName);
}

function parsePositiveInteger(value: unknown, fallback: number) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export async function listEntries(request: Request, response: Response) {
  const pin = request.query.pin?.toString();
  const untagged = request.query.untagged?.toString();
  const result = await getJournalEntries(
    request.query.tag?.toString(),
    request.query.date?.toString(),
    request.query.month?.toString(),
    request.query.month_day?.toString(),
    pin === '1' || pin === 'true',
    untagged === '1' || untagged === 'true',
    parsePositiveInteger(request.query.limit, 20),
    parsePositiveInteger(request.query.offset, 0),
    request.query.description?.toString(),
    request.query.trash === '1' || request.query.trash === 'true',
    request.query.start_date?.toString(),
    request.query.end_date?.toString(),
    request.query.id?.toString(),
    request.query.tag_id?.toString(),
  );

  response.json(result);
}

export async function listEntryDates(_request: Request, response: Response) {
  const dates = await getJournalEntryDates();
  response.json({ dates });
}

async function listUploadImagePaths(directoryPath = env.uploadDirectory, relativeDirectory = ''): Promise<string[]> {
  const entries = await readdir(directoryPath, { withFileTypes: true });
  const filePaths: string[] = [];

  for (const entry of entries) {
    const relativePath = relativeDirectory ? path.posix.join(relativeDirectory, entry.name) : entry.name;
    if (entry.isDirectory()) {
      if (relativePath === THUMBNAIL_DIRECTORY) continue;
      filePaths.push(...await listUploadImagePaths(path.join(directoryPath, entry.name), relativePath));
    } else if (entry.isFile() && uploadFileExtensions.has(path.extname(entry.name).toLowerCase())) {
      filePaths.push(relativePath);
    }
  }

  return filePaths;
}

export async function listUploads(_request: Request, response: Response) {
  const fileNames = await listUploadImagePaths();
  const files = await Promise.all(
    fileNames
      .filter((fileName) => uploadFileExtensions.has(path.extname(fileName).toLowerCase()))
      .sort((left, right) => left.localeCompare(right))
      .map(async (fileName) => {
        const fileStat = await stat(path.join(env.uploadDirectory, fileName));
        return {
          name: path.basename(fileName),
          relative_path: fileName,
          file_path: toUploadPublicPath(fileName),
          size: fileStat.size,
          modified_at: Math.round(fileStat.mtimeMs),
          pin: ensureMediaPin(fileName, fileName.startsWith(`${FAVORITE_DIRECTORY}/`)),
        };
      }),
  );

  response.json({ files });
}

function resolveRequestedMediaPaths(request: Request, uploadedPhotoPaths: string[]) {
  const mediaItems = parseMediaItems(request.body.media_items);

  if (mediaItems.length === 0) {
    return null;
  }

  const resolvedPaths: string[] = [];
  const uploadedQueue = [...uploadedPhotoPaths];

  for (const item of mediaItems) {
    if (item.type === 'existing') {
      resolvedPaths.push(item.file_path);
      continue;
    }

    const nextUploadedPath = uploadedQueue.shift();
    if (!nextUploadedPath) {
      throw new HttpError(400, 'Missing uploaded image for media_items');
    }

    resolvedPaths.push(nextUploadedPath);
  }

  if (uploadedQueue.length > 0) {
    throw new HttpError(400, 'Unexpected uploaded images');
  }

  return resolvedPaths;
}

export async function uploadEntryPhotos(request: Request, response: Response) {
  const fileNames = await saveUploadedPhotos(uploadedFiles(request));
  response.status(201).json({ file_paths: fileNames.map(resolveUploadPublicPath) });
}

export async function deleteFavoritePhoto(request: Request, response: Response) {
  const rawFilePath = request.query.file_path;
  const filePath = typeof rawFilePath === 'string' ? normalizeUploadFilePath(rawFilePath) : '';
  if (!filePath || !getMediaPin(filePath)) throw new HttpError(404, 'Favorite image not found');

  const references = getEntriesReferencingPhoto(filePath);
  if (references.length > 0) {
    const entryLabels = references.map((entry) => `#${entry.id} (${entry.entry_date})`);
    throw new HttpError(
      409,
      `Cannot remove this favorite image; it is referenced by ${references.length} ${references.length === 1 ? 'entry' : 'entries'}: ${entryLabels.join(', ')}.`,
    );
  }

  setMediaPin(filePath, false);
  if (deleteUnreferencedMedia(filePath)) await deleteFavoritePhotoFile(filePath);
  response.json({ deleted: true });
}

export async function togglePinnedUpload(request: Request, response: Response) {
  const rawFilePath = request.query.file_path;
  const filePath = typeof rawFilePath === 'string' ? rawFilePath : '';
  const requestedPin = typeof request.body?.pin === 'boolean' ? request.body.pin : null;
  const result = requestedPin === null
    ? toggleMediaPin(filePath)
    : setMediaPin(filePath, requestedPin)
      ? { pin: requestedPin }
      : null;
  if (!result) throw new HttpError(404, 'Pinned image not found');
  response.json(result);
}

export async function createEntry(request: Request, response: Response) {
  const rawText = readTrimmedBodyString(request, 'raw_text');

  if (!rawText) {
    throw new HttpError(400, 'raw_text is required');
  }

  const entryDate = readEntryDate(request);
  const location = readCreateLocation(request);
  const tags = parseTagNames(request.body.tags as string | undefined);
  const rawClientUUID = typeof request.body.client_uuid === 'string' ? request.body.client_uuid.trim() : '';
  const clientUUID = rawClientUUID && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawClientUUID)
    ? rawClientUUID
    : null;
  if (clientUUID) {
    const existingId = getJournalEntryIdByClientUUID(clientUUID);
    if (existingId) {
      response.json({ id: existingId });
      return;
    }
  }

  let uploadedPhotoPaths: string[] = [];
  try {
    uploadedPhotoPaths = await saveUploadedPhotos(uploadedFiles(request));
    const orderedMediaPaths = resolveRequestedMediaPaths(request, uploadedPhotoPaths);
    const filePaths = orderedMediaPaths ?? uploadedPhotoPaths;
    const id = await createJournalEntry(rawText, filePaths, tags, entryDate, clientUUID, location);
    response.status(201).json({ id });
  } catch (error) {
    if (uploadedPhotoPaths.length > 0) await removePhotoFiles(uploadedPhotoPaths);
    if (clientUUID) {
      const existingId = getJournalEntryIdByClientUUID(clientUUID);
      if (existingId) {
        response.json({ id: existingId });
        return;
      }
    }
    throw error;
  }
}

export async function getEntry(request: Request, response: Response) {
  const id = parseEntryId(request.params.id);

  if (!id) {
    throw new HttpError(400, 'Invalid entry id');
  }

  const entry = await getJournalEntry(id);

  if (!entry) {
    throw new HttpError(404, 'Entry not found');
  }

  response.json({ entry });
}

export async function syncEntries(request: Request, response: Response) {
  const cursor = typeof request.query.cursor === 'string' ? request.query.cursor : '';
  const limit = Number(request.query.limit ?? 100);
  const triggerValue = typeof request.query.trigger === 'string' ? request.query.trigger : '';
  const trigger = triggerValue === 'initial' || triggerValue === 'incremental' ? triggerValue : 'unknown';
  const client = typeof request.query.client === 'string' && request.query.client.trim()
    ? request.query.client.trim().slice(0, 32)
    : 'unknown';
  const requestID = randomUUID();
  const startedAt = Date.now();

  try {
    const result = await getJournalEntryChanges(cursor, limit);
    await recordSyncDiagnostic({
      event: 'complete',
      request_id: requestID,
      client,
      trigger,
      cursor_present: Boolean(cursor),
      cursor_length: cursor.length,
      limit,
      duration_ms: Date.now() - startedAt,
      entry_count: result.entries.length,
      tag_count: result.tags.length,
      has_more: result.has_more,
      status_code: 200,
    });
    response.json(result);
  } catch (error) {
    await recordSyncDiagnostic({
      event: 'error',
      request_id: requestID,
      client,
      trigger,
      cursor_present: Boolean(cursor),
      cursor_length: cursor.length,
      limit,
      duration_ms: Date.now() - startedAt,
      status_code: 500,
      error: safeErrorMessage(error),
    });
    throw error;
  }
}

export async function addTagToEntriesController(request: Request, response: Response) {
  const rawEntryIds = request.body?.entry_ids;
  const entryIds = Array.isArray(rawEntryIds)
    ? rawEntryIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
    : [];
  const tagName = typeof request.body?.tag === 'string' ? request.body.tag.trim() : '';
  const action = request.body?.action === 'remove' ? 'remove' : 'add';

  if (entryIds.length === 0 || !tagName) {
    throw new HttpError(400, 'entry_ids and tag are required');
  }

  const updatedCount = action === 'remove'
    ? removeTagFromEntries(entryIds, tagName)
    : addTagToEntries(entryIds, tagName);
  response.json({ action, tag: tagName, selected_count: entryIds.length, updated_count: updatedCount });
}

export async function updateEntry(request: Request, response: Response) {
  const id = parseEntryId(request.params.id);

  if (!id) {
    throw new HttpError(400, 'Invalid entry id');
  }

  const rawText = readTrimmedBodyString(request, 'raw_text');

  if (!rawText) {
    throw new HttpError(400, 'raw_text is required');
  }

  const entryDate = readEntryDate(request);
  const orderedMediaIds = parseMediaIds(request.body.ordered_media_ids);
  const tags = parseTagNames(request.body.tags as string | undefined);
  const uploadedPhotoPaths = await saveUploadedPhotos(uploadedFiles(request));
  // Reuse existing media paths (including pinned images) instead of uploading
  // another copy when an image is selected from the media picker.
  const requestedMediaPaths = resolveRequestedMediaPaths(request, uploadedPhotoPaths);
  const addedFilePaths = requestedMediaPaths ?? uploadedPhotoPaths;

  await updateJournalEntry(
    id,
    rawText,
    entryDate,
    addedFilePaths,
    orderedMediaIds,
    tags,
  );

  response.json({ id });
}

export async function reorderEntryMedia(request: Request, response: Response) {
  const id = parseEntryId(request.params.id);

  if (!id) {
    throw new HttpError(400, 'Invalid entry id');
  }

  const orderedMediaIds = parseMediaIds(request.body.ordered_media_ids);
  const updatedId = await reorderJournalEntryMedia(id, orderedMediaIds);

  if (!updatedId) {
    throw new HttpError(404, 'Entry not found');
  }

  response.json({ id: updatedId });
}

export async function deleteEntryMedia(request: Request, response: Response) {
  const entryId = parseEntryId(request.params.id);
  const mediaId = parseMediaId(request.params.mediaId);

  if (!entryId || !mediaId) {
    throw new HttpError(400, 'Invalid media id');
  }

  const removedFilePaths = await removeJournalEntryMedia(entryId, mediaId);

  if (!removedFilePaths) {
    throw new HttpError(404, 'Photo not found');
  }

  if (removedFilePaths.length > 0) {
    await removePhotoFiles(removedFilePaths);
  }

  response.json({ id: mediaId, removed_file_paths: removedFilePaths });
}

export async function toggleEntryPin(request: Request, response: Response) {
  const id = parseEntryId(request.params.id);

  if (!id) {
    throw new HttpError(400, 'Invalid entry id');
  }

  const updatedEntry = await toggleJournalEntryPin(id);

  if (!updatedEntry) {
    throw new HttpError(404, 'Entry not found');
  }

  response.json(updatedEntry);
}

export async function toggleEntryMediaPinController(request: Request, response: Response) {
  const entryId = parseEntryId(request.params.id);
  const mediaId = parseMediaId(request.params.mediaId);
  if (!entryId || !mediaId) throw new HttpError(400, 'Invalid media id');

  const result = toggleEntryMediaPin(entryId, mediaId);
  if (!result) throw new HttpError(404, 'Photo not found');
  response.json(result);
}

export async function deleteEntry(request: Request, response: Response) {
  const id = parseEntryId(request.params.id);

  if (!id) {
    throw new HttpError(400, 'Invalid entry id');
  }

  const deleted = await trashJournalEntries([id]);

  if (!deleted) {
    throw new HttpError(404, 'Entry not found');
  }

  response.json({ id });
}

function readEntryIds(request: Request) {
  const values = Array.isArray(request.body?.ids) ? request.body.ids : [];
  const ids = values
    .map((value: unknown) => Number(value))
    .filter((value: number) => Number.isInteger(value) && value > 0);
  if (ids.length === 0) throw new HttpError(400, 'At least one entry id is required');
  return [...new Set(ids)] as number[];
}

export async function trashEntries(request: Request, response: Response) {
  const ids = readEntryIds(request);
  const count = await trashJournalEntries(ids);
  response.json({ count });
}

export async function restoreEntries(request: Request, response: Response) {
  const ids = readEntryIds(request);
  const count = await restoreJournalEntries(ids);
  response.json({ count });
}

export async function permanentlyDeleteEntries(request: Request, response: Response) {
  const ids = readEntryIds(request);
  const removedFilePaths = await permanentlyDeleteJournalEntries(ids);
  if (removedFilePaths.length > 0) await removePhotoFiles(removedFilePaths);
  response.json({ count: ids.length, removed_file_paths: removedFilePaths });
}

export async function emptyTrash(_request: Request, response: Response) {
  const removedFilePaths = await permanentlyDeleteJournalEntries([]);
  if (removedFilePaths.length > 0) await removePhotoFiles(removedFilePaths);
  response.json({ removed_file_paths: removedFilePaths });
}
