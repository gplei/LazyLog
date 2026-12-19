# LazyLog Manual Test Script

This is the current manual acceptance script for Web and iOS. Use a development server and a backed-up/test dataset. Do not use destructive actions against production data.

## 1. Basic Log workflow

- [ ] Open the Web Logs page.
- [ ] Create a Log with a date, Markdown text, tags, and multiple images.
- [ ] Confirm the new Log appears newest-first in the entry list.
- [ ] Confirm the entry card exposes Pin, Journal, Edit, and Delete.
- [ ] Open Detail view and add/remove tags.
- [ ] Add, remove, and reorder images in Detail view.
- [ ] Confirm image order and tag changes remain after reopening Detail view.
- [ ] Open Edit view and confirm it edits only the date and entry field.
- [ ] Save, cancel, and reopen Edit view.

## 2. Web filtering and Journal Presets

- [ ] Select a calendar date and confirm the list shows the correct history-of-date results.
- [ ] Apply a tag filter by selecting a suggestion; confirm the request uses `tag_id`.
- [ ] Rename the selected tag; confirm the active filter still works.
- [ ] Apply description, date range, month, pinned, untagged, and Log ID filters.
- [ ] Open Journal and confirm the Journal uses oldest-first ordering.
- [ ] Save a Journal Preset for each supported filter type.
- [ ] Reopen each Preset and confirm the filter and results are preserved.
- [ ] Confirm the Preset card layout is: title, filter description, then Log count left/date right.
- [ ] Confirm the Preset cover comes from the oldest matching Log that has an image.
- [ ] Confirm a Preset with no valid filter displays exactly `No filter.` and does not load all Logs.
- [ ] Confirm View Journal is disabled when no valid filter is active.

Supported Journal Preset keys:

```text
id, tag_id, description, trash, start_date, end_date,
month_day, date, month, pin, untagged
```

## 3. iOS local-first workflow

- [ ] Launch iOS with the server reachable and wait for Sync complete.
- [ ] Confirm Logs, tags, images, and Journal Presets are available locally.
- [ ] Disconnect the LazyLog server, not merely the Internet connection.
- [ ] Browse Logs and open Detail view while offline.
- [ ] Create and edit a Log offline.
- [ ] Add/remove/reorder tags and images offline.
- [ ] Pin and delete from the entry card offline.
- [ ] Confirm the UI does not switch to a different online workflow.
- [ ] Reconnect the server and confirm local changes synchronize automatically.
- [ ] Confirm the sync status eventually leaves `Syncing local data...`.

## 4. iOS Journal Presets

- [ ] Open Journal Presets and confirm the back arrow returns to Logs.
- [ ] Confirm each Preset card shows title, filter description, Log count, and date.
- [ ] Confirm the cover uses the oldest matching Log with an image.
- [ ] Open a filtered Journal and confirm the total Log count is shown.
- [ ] Confirm Journal entries are oldest-first.
- [ ] Confirm a Preset with no valid filter displays exactly `No filter.` and does not show all Logs.

## 5. Sync and conflict checks

- [ ] Create a Log offline, reconnect, and confirm exactly one server Log is created.
- [ ] Edit text offline, reconnect, and confirm the server receives the edit.
- [ ] Add/remove a tag offline, reconnect, and confirm membership is synchronized.
- [ ] Rename a tag on Web, sync iOS, and confirm the renamed tag appears locally.
- [ ] Add/remove/reorder images offline, reconnect, and confirm server order and files.
- [ ] Delete a server Log, sync iOS, and confirm it is removed from the local active list.
- [ ] Make a server and iOS edit to the same Log while disconnected; confirm server-wins behavior.
- [ ] Interrupt sync and reconnect; confirm retry resumes without duplicate Logs or images.

## 6. Verification commands

From the repository root:

```sh
npm run typecheck
xcrun swiftc -parse ios/LazyLog/LazyLogAPI.swift ios/LazyLog/LazyLogModels.swift ios/LazyLog/LazyLog/OfflineSupport.swift ios/LazyLog/JournalViews.swift
git diff --check
```

Use Xcode for the full iOS build and runtime checks. If the local Xcode environment reports a `SwiftUIMacros` plugin issue, record that as an environment blocker rather than changing application code to hide it.
