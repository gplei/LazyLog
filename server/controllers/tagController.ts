import type { Request, Response } from 'express';
import { deleteUnusedTag, getTagOptions, getTags, renameTag, setTagPinned } from '../repositories/journalRepository';
import { HttpError } from '../utils/http';

export async function listTags(request: Request, response: Response) {
  const requestedLimit = Number(request.query.limit);
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0 ? requestedLimit : 20;
  const tags = request.query.include_ids === '1'
    ? await getTagOptions(request.query.search?.toString(), request.query.ids?.toString(), limit)
    : await getTags(request.query.search?.toString(), limit);
  response.json({ tags });
}

export async function renameTagController(request: Request, response: Response) {
  const oldName = typeof request.body?.old_name === 'string' ? request.body.old_name.trim() : '';
  const newName = typeof request.body?.new_name === 'string' ? request.body.new_name.trim() : '';

  if (!oldName || !newName) {
    throw new HttpError(400, 'Both old_name and new_name are required');
  }

  const result = await renameTag(oldName, newName);
  if (result.kind === 'not_found') {
    throw new HttpError(404, 'Tag not found');
  }
  if (result.kind === 'duplicate') {
    throw new HttpError(409, 'A tag with that name already exists');
  }

  response.json({
    tag: {
      id: result.id,
      name: result.name,
    },
  });
}

export async function deleteTagController(request: Request, response: Response) {
  const id = Number(request.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, 'Invalid tag id');
  }

  const result = await deleteUnusedTag(id);
  if (result.kind === 'not_found') throw new HttpError(404, 'Tag not found');
  if (result.kind === 'in_use') throw new HttpError(409, 'Tag is used by one or more Logs');
  response.status(204).end();
}

export async function setTagPinnedController(request: Request, response: Response) {
  const id = Number(request.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new HttpError(400, 'Invalid tag id');
  }
  if (typeof request.body?.pin !== 'boolean') {
    throw new HttpError(400, 'pin must be a boolean');
  }

  const tag = await setTagPinned(id, request.body.pin);
  if (!tag) throw new HttpError(404, 'Tag not found');
  response.json({ tag: { id: Number(tag.id), name: String(tag.name), pin: Number(tag.pin) === 1 } });
}
