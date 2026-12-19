import { Router } from 'express';
import { deleteTagController, listTags, renameTagController } from '../controllers/tagController';
import { asyncHandler } from '../utils/http';

export const tagRouter = Router();

tagRouter.get('/tags', asyncHandler(listTags));
tagRouter.patch('/tags/rename', asyncHandler(renameTagController));
tagRouter.delete('/tags/:id', asyncHandler(deleteTagController));
