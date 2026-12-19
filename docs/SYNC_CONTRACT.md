# LazyLog iOS Sync Contract v1

Status: proposal for review. This document defines the first local-first synchronization contract. It does not change the current application code or database.

## 1. Scope

The first synchronization version covers:

- Logs (`entry`)
- Tags (`tag`)
- Log/tag relationships (`entry_tag`)
- Media metadata (`media`)
- Log/media relationships and ordering (`entry_media`)
- Journal Presets (`journal`) as read-only server-to-iOS data

Image originals and thumbnails are synchronized as files through the media protocol, not as SQLite rows.

The following are outside v1:

- `app_setting`
- `qlink`
- Trade, Transaction, and Hayday tables are permanently Web-only and are never synchronized to iOS
- Server backups
- SQLite indexes, triggers, WAL files, and SHM files

## 2. Identity

Every synchronized business record has a stable iOS UUID and an optional server integer ID:

```json
{
  "local_id": "9B8C7D6E-5F4A-3210-ABCD-123456789012",
  "server_id": 123
}
```

Rules:

- `local_id` is generated once by iOS and never changes.
- `server_id` is nullable until the server accepts the record.
- The iOS database uses `local_id` as its primary identity.
- Existing server integer IDs remain unchanged.
- A retry must reuse the same `operation_id` and `local_id`.
- A server ID must never be used as the only identity for an offline record.

For Tags, `server_id` maps to the existing `tag.id`. Tag names are normalized using the current server rules. Because server tag names are unique, an offline tag with a name that already exists on the server adopts the existing server tag rather than creating a duplicate.

Journal Presets are read-only on iOS. They use the server `id` as their identity, are pulled into a local read-only cache, and never receive iOS-created `local_id` values or outbox mutations.

## 3. Time and versioning

All synchronization timestamps are absolute UTC ISO 8601 timestamps:

```text
2026-12-15T20:35:00Z
```

Each synchronized Entry aggregate stores:

- `updated_at_iso`

Rules:

- iOS assigns local timestamps immediately, including while offline.
- iOS sends `updated_at_iso` directly to the server.
- The server stores and returns the same ISO UTC string; synchronization does not convert or replace it.
- Local time zones are used only for display.
- `entry_date` is a calendar date such as `2026-12-15`; it is not a timestamp, is never converted between time zones, and is not used for version comparison.
- The server assigns a monotonically increasing `revision` only for change-feed ordering.
- Last-version-wins compares `updated_at_iso`.
- If timestamps are equal, the server's accepted revision/receive order wins.
- The server may reject timestamps that are unreasonably far in the future, but it must not silently rewrite accepted timestamps.

The existing `updated_at` column remains unchanged for current Web/legacy behavior. The server adds `updated_at_iso` as the synchronization version field. Existing rows are backfilled once, and all future mutations maintain this new field. The old `updated_at` value is never used for synchronization comparisons.

The current server uses SQLite `CURRENT_TIMESTAMP`, which produces UTC in the format `YYYY-MM-DD HH:MM:SS`. Before synchronization is enabled, future writes and existing records must be normalized to the ISO UTC format used by this contract, for example `2026-12-15T20:35:00Z`. Mixed timestamp formats must not be compared as version strings.

## 4. Business records

### Entry

```json
{
  "local_id": "entry-uuid",
  "server_id": 123,
  "entry_date": "2026-12-15",
  "raw_text": "Journal text",
  "pin": false,
  "deleted": false,
  "latitude": null,
  "longitude": null,
  "location_name": null,
  "tag_local_ids": ["tag-uuid"],
  "media_local_ids": ["media-uuid"],
  "created_at": "2026-12-15T20:30:00Z",
  "updated_at_iso": "2026-12-15T20:35:00.000Z"
}
```

The Entry aggregate includes its tag membership, media membership, media order, and cover state. The server may store these in the existing normalized tables, but synchronization treats them as one versioned Log aggregate.

The aggregate stores Tag identities, not copied Tag names as authoritative data. A Tag rename therefore updates only the Tag record and its `updated_at_iso`; it does not require updating every Entry that references that Tag. Local Entry queries and display resolve the current Tag name through the local Tag relationship.

### Tag

```json
{
  "local_id": "tag-uuid",
  "server_id": 45,
  "name": "Health",
  "created_at": "2026-12-15T20:30:00Z",
  "updated_at_iso": "2026-12-15T20:30:00.000Z"
}
```

### Media

```json
{
  "local_id": "media-uuid",
  "server_id": 456,
  "sha256": "hex-encoded-sha256",
  "byte_count": 1234567,
  "mime_type": "image/jpeg",
  "original_file_name": "photo.jpg",
  "server_file_path": "uploads/uuid.jpg",
  "server_thumbnail_path": "uploads/thumbnails/uuid.jpg",
  "created_at": "2026-12-15T20:30:00Z",
  "updated_at_iso": "2026-12-15T20:30:00.000Z"
}
```

### Journal Preset

```json
{
  "server_id": 7,
  "title": "Health Journal",
  "date": "2026-12-15",
  "filter": {
    "tag": "Health"
  },
  "created_at": "2026-12-15T20:30:00Z",
  "updated_at_iso": "2026-12-15T20:35:00.000Z"
}
```

Journal Preset changes flow only from the server to iOS. They are included in bootstrap and pull responses, but never in push mutations.

## 5. Local outbox

Every local write commits the business change and an outbox operation in the same SQLite transaction.

```json
{
  "operation_id": "operation-uuid",
  "entity": "entry",
  "operation": "upsert",
  "local_id": "entry-uuid",
  "base_updated_at_iso": "2026-12-15T20:30:00.000Z",
  "created_at": "2026-12-15T20:30:00Z",
  "updated_at_iso": "2026-12-15T20:35:00.000Z",
  "payload": {}
}
```

Supported operations:

- `upsert`: create or replace a record/aggregate.
- `delete`: move a record to Trash by setting boolean `deleted` to `true`.
- `restore`: set boolean `deleted` to `false`.
- `tombstone`: permanently remove a record from the active dataset.
- `media_upload`: declare that media bytes are ready to transfer.
- `media_remove`: remove media from an Entry aggregate.

The outbox operation remains until the server acknowledges it and the acknowledgement is committed locally. Transport errors never remove outbox records.

## 6. Bootstrap

```text
GET /api/sync/bootstrap
```

The bootstrap response contains:

```json
{
  "protocol_version": 1,
  "server_time": "2026-12-15T20:40:00Z",
  "entries": [],
  "tags": [],
  "media": [],
  "journal_presets": [],
  "cursor": 8450,
  "has_more": false
}
```

Bootstrap transfers metadata in bounded pages. Media bytes are transferred separately. A device may read metadata while image downloads are still running.

## 7. Pull changes

```text
GET /api/sync/changes?cursor=8450&limit=100
```

Response:

```json
{
  "changes": [
    {
      "revision": 8451,
      "entity": "entry",
      "operation": "upsert",
      "record": {}
    },
    {
      "revision": 8452,
      "entity": "entry",
      "operation": "tombstone",
      "local_id": "entry-uuid",
      "server_id": 123,
      "deleted": true
    }
  ],
  "next_cursor": 8452,
  "has_more": false
}
```

The iOS client must apply and commit all returned changes before saving `next_cursor`. If the cursor is too old or no longer available, the server returns `cursor_expired` and the client performs a resumable bootstrap.

All server-side writes, including web UI writes, must create change-feed records. Journal Preset changes are pull-only for iOS.

## 8. Push mutations

```text
POST /api/sync/mutations
```

Request:

```json
{
  "protocol_version": 1,
  "device_id": "device-uuid",
  "mutations": [
    {
      "operation_id": "operation-uuid",
      "entity": "entry",
      "operation": "upsert",
      "local_id": "entry-uuid",
      "base_updated_at_iso": "2026-12-15T20:30:00.000Z",
      "record": {}
    }
  ]
}
```

Response:

```json
{
  "results": [
    {
      "operation_id": "operation-uuid",
      "status": "applied",
      "record": {},
      "revision": 8455
    }
  ]
}
```

Statuses:

- `applied`: this mutation is now canonical.
- `already_applied`: the same operation was processed previously.
- `ignored`: the server already has a newer version; return the canonical record.
- `rejected`: permanent validation or protocol error.
- `retryable`: temporary failure; retain the outbox operation.

The server must make `operation_id` idempotent. A request that succeeds but loses its response must be safe to repeat.

## 9. Conflict resolution

The first version uses automatic last-version-wins:

```text
if incoming.updated_at_iso > current.updated_at_iso:
    incoming becomes canonical
else:
    current remains canonical
```

The losing value is not shown in the iOS UI. The server backup is the recovery path for an overwritten value.

For media, additions can be deduplicated by media UUID or SHA-256. A competing complete media list or media order uses the winning Entry aggregate. Permanent deletion always produces a tombstone.

## 10. Media transfer

```text
POST /api/sync/media/prepare
PUT  /api/sync/media/{media_local_id}
GET  /api/sync/media/{media_local_id}
```

Rules:

- Media metadata is synchronized separately from bytes.
- Uploads and downloads support byte ranges and resume.
- The client writes to a temporary file.
- Size and SHA-256 are verified before completion.
- The completed file is atomically renamed into the local media directory.
- The local database marks the media complete only after the file is verified.
- Re-uploading the same hash must be idempotent.

## 11. Sync loop

The iOS sync actor performs:

1. Pull changes from the saved cursor.
2. Apply and commit remote changes.
3. Upload required media bytes.
4. Push a bounded mutation batch.
5. Apply canonical server responses locally.
6. Remove acknowledged outbox operations.
7. Pull again until no changes remain.
8. Save the final cursor.

The loop is serialized. Foreground events, reachability changes, periodic retry, and background opportunities may request a sync, but only one sync loop runs at a time.

## 12. Required guarantees

The implementation must guarantee:

- No local committed change is lost before acknowledgement.
- Retrying a request cannot create duplicate records.
- A cursor never advances before local commit.
- A partial image is never treated as complete.
- A stale client cannot resurrect a tombstoned record.
- Server and iOS converge after connectivity returns.
- Existing server business-table IDs remain valid.

