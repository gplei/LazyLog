import { Router } from 'express';
import {
  createEntry,
  deleteFavoritePhoto,
  deleteEntry,
  deleteEntryMedia,
  emptyTrash,
  permanentlyDeleteEntries,
  restoreEntries,
  trashEntries,
  getEntry,
  syncEntries,
  addTagToEntriesController,
  listEntries,
  listEntryDates,
  listUploads,
  reorderEntryMedia,
  updateEntry,
  toggleEntryPin,
  toggleEntryMediaPinController,
  uploadEntryPhotos,
  togglePinnedUpload,
} from '../controllers/entryController';
import { uploadPhotos } from '../middleware/upload';
import { asyncHandler } from '../utils/http';
import { createQuickLink, deleteQuickLink, listQuickLinks, reorderQuickLinks, seedQuickLinkIcons, updateQuickLink } from '../controllers/quickLinkController';
import { createSavedJournal, getSavedJournal, listSavedJournals, removeSavedJournal, renameSavedJournal, updateSavedJournalDateRoute, updateSavedJournalPinRoute } from '../controllers/savedJournalController';

export const entryRouter = Router();

entryRouter.get('/entries', asyncHandler(listEntries));
entryRouter.get('/sync', asyncHandler(syncEntries));
entryRouter.patch('/entries/tags', asyncHandler(addTagToEntriesController));
entryRouter.patch('/entries/trash', asyncHandler(trashEntries));
entryRouter.patch('/entries/restore', asyncHandler(restoreEntries));
entryRouter.delete('/entries/trash', asyncHandler(permanentlyDeleteEntries));
entryRouter.delete('/entries/trash/all', asyncHandler(emptyTrash));
entryRouter.get('/entries/dates', asyncHandler(listEntryDates));
entryRouter.get('/saved-journals', asyncHandler(listSavedJournals));
entryRouter.get('/saved-journals/:id', asyncHandler(getSavedJournal));
entryRouter.post('/saved-journals', asyncHandler(createSavedJournal));
entryRouter.put('/saved-journals/:id', asyncHandler(renameSavedJournal));
entryRouter.put('/saved-journals/:id/date', asyncHandler(updateSavedJournalDateRoute));
entryRouter.put('/saved-journals/:id/pin', asyncHandler(updateSavedJournalPinRoute));
entryRouter.delete('/saved-journals/:id', asyncHandler(removeSavedJournal));
entryRouter.get('/uploads', asyncHandler(listUploads));
entryRouter.post('/uploads', uploadPhotos, asyncHandler(uploadEntryPhotos));
entryRouter.patch('/uploads/pin', asyncHandler(togglePinnedUpload));
entryRouter.delete('/uploads/favorite', asyncHandler(deleteFavoritePhoto));
entryRouter.post('/quick-links', asyncHandler(createQuickLink));
entryRouter.get('/quick-links', asyncHandler(listQuickLinks));
entryRouter.post('/quick-links/icons/seed', asyncHandler(seedQuickLinkIcons));
entryRouter.put('/quick-links/order', asyncHandler(reorderQuickLinks));
entryRouter.put('/quick-links/:index', asyncHandler(updateQuickLink));
entryRouter.delete('/quick-links/:id', asyncHandler(deleteQuickLink));
entryRouter.post('/entry', uploadPhotos, asyncHandler(createEntry));
entryRouter.get('/entries/:id', asyncHandler(getEntry));
entryRouter.put('/entries/:id', uploadPhotos, asyncHandler(updateEntry));
entryRouter.patch('/entries/:id/media-order', asyncHandler(reorderEntryMedia));
entryRouter.delete('/entries/:id/media/:mediaId', asyncHandler(deleteEntryMedia));
entryRouter.patch('/entries/:id/pin', asyncHandler(toggleEntryPin));
entryRouter.patch('/entries/:id/media/:mediaId/pin', asyncHandler(toggleEntryMediaPinController));
entryRouter.delete('/entries/:id', asyncHandler(deleteEntry));
