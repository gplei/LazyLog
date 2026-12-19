# LazyLog iOS Local-First Architecture Proposal

## Recommendation

Make the iOS database the read/write source for the app, and treat the user's private server as a synchronized replica and backup source. Because LazyLog is single-user, use a simple last-version-wins policy instead of collaborative conflict resolution. Keep the server's existing SQLite database and HTTP API for the web application, but add a small synchronization protocol for iOS. Do not replicate the server's SQLite file to the phone.

The simplest reliable shape is:

```text
SwiftUI views
    -> local repository
    -> one local SQLite database + local image store
    -> durable outbox / sync metadata
    -> sync engine
    -> server sync API
    -> existing server repositories and uploads
```

This gives every screen one consistent data source whether the server is reachable or not. Synchronization becomes a background concern instead of a second UI mode.

The database is small enough to download in one initial metadata snapshot. Images are the larger concern: retain resumable, individually acknowledged transfers and do not make a five-gigabyte download one transaction.

## Findings from the current code

The current client is a hybrid cache:

- `EntryRepository.fetch` reads normal entries from the server whenever `ConnectivityService` reports a network path.
- `LocalPendingStore` stores only newly-created offline entries and their images in JSON plus per-entry files.
- `DownloadedFavoriteStore` stores a manually downloaded copy of pinned entries. It is not a complete cache and can become stale.
- `SyncService` uploads pending creates every 15 seconds. It does not synchronize edits, deletes, pin changes, media reorder/removal, journals, or server-side changes.
- `client_uuid` and the server lookup by `client_uuid` already provide useful create idempotency.
- Server entries already have `created_at`, `updated_at`, and a soft-delete marker, but there is no durable change cursor or tombstone feed. The target model uses boolean `deleted`; `updated_at_iso` changes whenever that state changes. `updated_at` alone cannot reliably tell a client about rows that were permanently deleted, and polling the paginated list is vulnerable to inserts shifting offsets.
- Entry updates currently send the entry fields and optionally uploaded photos, while media reorder, media deletion, pinning, trash, restore, and permanent deletion are separate operations.
- Images are currently addressed by server upload paths and fetched directly from static HTTP paths. The phone has no complete local media catalog.
- `ConnectivityService` reports network-path availability and then probes `/health`; this is useful for scheduling, but it should not decide where reads come from after migration.

The current implementation is therefore a good source of reusable HTTP and domain behavior, but it is not a foundation for transparent bidirectional synchronization without a local canonical store and server change tracking.

## Proposed local model

Use SQLite in Application Support as the iOS canonical store. A small SQLite wrapper using the system SQLite API keeps dependencies low; GRDB would be a reasonable alternative if the project accepts a dependency for migrations, typed queries, and transaction ergonomics.

The local model should mirror the Journal domain rather than mirror the current temporary JSON files:

- `entry`: a stable local UUID, optional server integer ID, date, raw Markdown, pin, deleted/trash state, location, server version, and timestamps.
- `tag` and `entry_tag`: normalized tags and relationships.
- `media`: stable media UUID, optional server media ID/path, content hash, original file state, thumbnail state, and transfer state.
- `entry_media`: ordered media relationships and cover state.
- Journal Presets remain read-only on iOS and are outside the v1 synchronization scope.
- `sync_outbox`: durable mutations with operation ID, entity ID, payload, base server version, retry count, and last error.
- `sync_state`: device ID, server identity, pull cursor, bootstrap state, and protocol version.
- Optional `conflict`: preserved remote/local versions when automatic reconciliation cannot safely merge them.

The local UUID is the identity used by the phone. The existing server integer IDs remain a compatibility mapping; they should not be used as the local primary identity because offline creates do not have them yet.

### SQLite synchronization scope

For the current iOS Journal app, synchronize these logical tables/aggregates:

| Server table | Sync decision | Reason |
| --- | --- | --- |
| `entry` | Yes | Log body, entry date, pin, trash state, location, and timestamps. |
| `tag` | Yes, usually as part of entry changes | Tags are user data used for offline filtering and tag suggestions. A tag can be represented by its name locally; server tag IDs are not stable local identity. |
| `entry_tag` | Yes, as part of the entry aggregate | Required to reproduce tag membership and AND filtering offline. |
| `media` | Yes, as media metadata | Stores the logical media identity, server path/reference, hash, size, and transfer state. The actual image bytes are synchronized separately. |
| `entry_media` | Yes, as part of the entry aggregate | Required for image order, cover image, and attachment membership. |
| `journal` | Read-only Server-to-iOS | Journal Presets are cached locally for offline reading, but iOS never creates, edits, deletes, or pushes them. |

Do not copy these tables literally between SQLite databases. Sync them as records or aggregates through the protocol, then let each database maintain its own integer IDs, indexes, foreign keys, and triggers. For example, `entry`, its tags, and its media relationships should be one versioned Log aggregate even though they remain separate local tables.

The following current server tables do not need to be synchronized to iOS in the current scope:

- `app_setting`: server/module configuration.
- `qlink`: useful web/Tool quick links, but not part of the current iOS Journal workflow. Add later only if iOS supports editing or offline use.
- SQLite indexes and triggers: local implementation details, recreated by migrations.
- Server change-log, sync cursor, operation-idempotency, and tombstone tables: server synchronization infrastructure, not mobile business data.
- Upload thumbnail files, WAL/SHM files, and server backup files: never replicate as database data.

The image originals and thumbnails under the upload directory are not SQLite rows, but they are part of the required synchronized media set. The phone should maintain its own local files and media-transfer state rather than copying the server upload directory.

Tags are independent entities. An Entry stores Tag identities through `entry_tag`; it does not own a copied Tag name. A Tag rename therefore synchronizes only the Tag row and its `updated_at_iso`. Entries referencing that Tag do not need their own version changed because local queries resolve the current Tag name through the relationship.

Trade, Transaction, and Hayday are permanently Web-only modules. They are not part of the iOS local database, migration, sync protocol, bootstrap, or future sync scope.

Store originals and thumbnails under an application-support image directory keyed by the local media UUID. Write each file atomically to a temporary name, fsync/close it, rename it, and only then commit the database row. The database must be able to represent `local`, `uploading`, `remote`, and `download-required` media states.

## Server synchronization contract

Existing CRUD endpoints should remain available for the web UI and for a staged migration, but iOS should eventually use dedicated sync endpoints. A minimal protocol needs:

1. `GET /api/sync/bootstrap`: a snapshot of entry/tag/media metadata, server cursor, protocol version, and counts. The response should be paginated or streamed for safety even though the database is currently under 10 MB.
2. `GET /api/sync/changes?cursor=...`: ordered changes after a durable, monotonically increasing server revision. Changes must include creates, updates, trash/restore, pin/media changes, and tombstones for permanent deletes.
3. `POST /api/sync/mutations`: an idempotent batch of client operations. Each operation has a client operation UUID, local entity UUID, optional server ID, base server version, and complete or structured mutation payload. The server returns `applied`, `already_applied`, `conflict`, or `retryable` results.
4. `GET/POST /api/sync/media`: resumable media metadata and byte transfer. Prefer content hashes and range requests; upload/download one media object at a time and acknowledge completion separately from the entry mutation.

The server needs a durable change log or equivalent revision table. Every accepted mutation, including a soft delete and media relationship change, advances the revision. Tombstones must be retained for at least the maximum supported client-offline period, or until the server can prove that a device has acknowledged the revision. If permanent deletion currently removes all evidence, that operation cannot be safely discovered by an offline client.

The sync API should use the existing repositories and photo-storage service internally. It should not expose the server's SQLite file or depend on copying WAL/SHM files. Server-side writes from the web UI must also enter the same change log, otherwise iOS will miss web edits.

## Synchronization algorithm

All local user actions are committed locally first in one SQLite transaction. The transaction updates the domain rows and appends an outbox operation. The UI observes the local database and never waits for the server.

When the server is reachable, the sync actor runs a serialized loop:

1. If bootstrapping, download and commit metadata in batches, then schedule media downloads. Persist progress after every batch.
2. Pull changes after the saved cursor. Apply each remote change transactionally, preserving local unsent edits when the local row has an outbox operation.
3. Push a bounded batch of outbox operations in dependency order: entry identity, media bytes, entry/media relationships, then deletes. The server acknowledges each operation by operation UUID.
4. Apply server-assigned IDs, versions, paths, and canonical values in one local transaction. Remove only acknowledged outbox rows.
5. Pull again from the previous cursor until no changes remain, then save the new cursor. A final pull closes the race between the first pull and push.
6. Continue on the next reachability event, foreground transition, background opportunity, or periodic retry with exponential backoff.

Never advance the local cursor before the corresponding changes are durably committed. Never remove an outbox operation merely because a request returned a transport error; the next attempt must be safe to repeat.

## Initial synchronization

Initial sync should be an explicit internal state, not a special user workflow:

- Create the local database and a stable random device ID.
- Import existing `Pending` entries first, preserving their UUIDs and image files as local entries with outbox creates.
- Import `Favorites` as ordinary cached entries only where they are not already present; use server identity/client UUID matching to deduplicate. Their pin status should come from the server, not from the fact that they were downloaded as favorites.
- Fetch the server snapshot and reconcile by server ID, then client UUID, then content identity only for migration heuristics. Do not use text/date equality as a general identity rule.
- Download all referenced originals and thumbnails with resumable media jobs. The entries remain readable while images are still transferring; image placeholders show a local transfer state.
- Mark bootstrap complete only after metadata is committed and the initial media manifest is known. A later media transfer can continue after bootstrap.

Because the images can total 5 GB, provide storage accounting and allow the transfer to pause/resume. If the stated requirement truly means every original must be resident, the app should verify available storage before starting and explain that device storage is now part of the product requirement. A thumbnail-first option is a useful operational fallback, but it does not meet the strict “all images” goal unless originals are eventually downloaded.

## Incremental entries and images

Treat an entry and its media relationships as one logical aggregate for conflict/versioning, while transferring media bytes separately. An entry mutation may refer to media UUIDs that are still uploading; the server should not publish an incomplete aggregate as fully synchronized.

Use SHA-256 (or another documented cryptographic content hash) for media deduplication and integrity checks. A media upload is complete only after the server verifies size/hash and returns its canonical path/ID. Downloads use a temporary file, range resume where supported, hash verification, atomic rename, and then a local state update.

Do not copy server thumbnail URLs into the local model as the only image representation. Store the local file state and remote reference separately. Existing server thumbnail generation can remain the server-side presentation path; the iOS client can generate local thumbnails from originals or download server thumbnails during migration.

## Conflict policy

Use a single last-version-wins rule. Each local Entry aggregate stores `updated_at_iso` as an absolute UTC instant. A mutation includes the `updated_at_iso` value the local edit was based on. The server may additionally assign a monotonically increasing revision for cursor ordering and recovery.

When both the server and phone changed the same record while disconnected, the version considered newer wins automatically. The losing version does not require a user-facing conflict screen. The server should still record enough operation metadata for backup/audit recovery, but the iOS app can simply replace its local value with the winning canonical value.

The iOS client sends UTC ISO 8601 timestamps in `updated_at_iso` directly to the server, and the server stores and returns the same values without time-zone conversion. The existing `updated_at` field remains for Web/legacy behavior and is not used for synchronization comparisons. The target `deleted` field is boolean (`0/1` in SQLite), not a timestamp; changing its value also updates `updated_at_iso`. Local time zones are used only when displaying a record. `entry_date` remains the original `YYYY-MM-DD` calendar date, is never converted, and is not a conflict timestamp. Since device clocks can occasionally be wrong, equal timestamps need a deterministic tie-breaker such as server receive order or device ID. The chosen rule must be applied consistently to raw text, date, tags, pin, location, Trash state, and media ordering.

For media, additions can merge by media UUID/hash, while a competing complete media list or reorder uses the winning aggregate version. Permanent deletion must create a tombstone so a stale phone cannot resurrect the deleted record. The server's normal backup remains the recovery mechanism for a value overwritten by last-version-wins.

## Interrupted synchronization and recovery

Design every step for process termination, server loss, cancellation, and low storage:

- SQLite transactions protect metadata and outbox state.
- Operation UUIDs make retries idempotent, including a request that succeeded but whose response was lost.
- Per-media checkpoints allow a 5 GB transfer to resume without restarting.
- An outbox operation is retained until the server acknowledges it and the response is committed locally.
- A failed batch does not block unrelated operations forever; retryable failures back off, permanent validation failures become a durable sync error attached to the operation.
- A cursor gap, expired tombstone window, protocol mismatch, or suspected corruption triggers a resumable re-bootstrap, not destructive cache replacement.
- Keep the previous local data during re-bootstrap and reconcile into it. Never delete the local database or image directory as a recovery shortcut.

## What can be reused

- `Entry`, `Tag`, `Photo`, Journal rendering, Markdown preservation, filtering semantics, photo ordering, and PDF generation can remain domain/UI concepts.
- `LazyLogAPI`'s URL/configuration, response validation, multipart construction, health check, and existing CRUD calls are useful during the staged rollout.
- `client_uuid` should become the migration bridge for offline-created entries and can remain the server idempotency key.
- Existing server repositories, transactions, upload validation, Sharp conversion, thumbnail generation, favorite-file protection, and soft-delete behavior should be reused behind the sync API.
- `ConnectivityService` can continue to trigger sync attempts, but it should no longer select remote data as the app's read source. Foreground/background lifecycle events should also trigger the sync actor.
- The existing Journal/Log rendering and server filter semantics should be reused against local queries so online and offline results are equivalent.

## What should change or be removed

Replace `LocalPendingStore` and `DownloadedFavoriteStore` with the local database and media store. Pending and favorite are synchronization states or domain attributes, not separate collections. Remove the visible “download favorites” workflow once the full local catalog is available.

Replace `EntryRepository`'s online/offline branching with local-only reads and local-first writes. Replace the 15-second create-only `SyncService` with one serialized sync actor handling pull, push, conflicts, metadata, and media.

The temporary negative integer IDs, JSON manifests, `local://` image URLs, and `favorite://` image URLs should disappear after migration. They can remain as compatibility readers during one release so an interrupted app upgrade does not lose data.

The server's ordinary list pagination should not be used as an incremental sync mechanism. It can remain for the web UI. Add server-side tests around revision ordering, idempotency, tombstones, media hashes, and conflict responses before enabling the new client.

## Migration of existing installations

Migration should be additive and recoverable:

1. Ship a release that introduces the local schema and a migration state machine while retaining the old stores untouched.
2. Copy pending image files atomically and import pending records with their existing UUID/client UUID. Do not remove the old files yet.
3. Import downloaded favorites as ordinary local entries, then reconcile them with the server snapshot. Do not infer that every favorite-cache item is a unique entry.
4. Bootstrap all server entries and media metadata. Validate row counts, identities, and hashes for local files.
5. Keep the old manifests for one release or until a verified cleanup pass confirms that every record and image is represented locally. Cleanup must be recoverable and must not touch server data.
6. If migration fails, reopen the old client path or retry from the last checkpoint. Never replace a partially populated local database with an empty one.

The migration should be tested against copies of representative Application Support data, including no pending data, pending creates with images, favorites whose server entries changed, duplicate/retried creates, and missing/corrupt image files.

## Phased implementation plan

### Phase 0 — protocol and invariant design

Document identity, versions, operation ordering, tombstone retention, media hashing, conflict behavior, authentication, and storage limits. Add server contract tests using an isolated database. No iOS UI behavior changes yet.

### Phase 1 — local read model behind the existing UI

Add the local SQLite repository, migrations, local media catalog, and query parity for list/detail/filter/tag/Journal rendering. Populate it from the existing APIs in a development/debug path. Keep the current online path as fallback while validating counts, dates, tags, ordering, pins, trash, media order, and PDF output.

### Phase 2 — local-first writes and durable outbox

Route create, edit, pin, media reorder/removal, and trash/restore through local transactions and outbox records. Journal Presets remain read-only and use their existing read path or an optional read-only cache.

### Phase 3 — server change feed and sync API

Implement the server revision/change log, tombstones, idempotent mutation batches, optimistic versions, and media transfer endpoints. Ensure web writes generate changes. Add replay tests for retries, out-of-order delivery, server restarts, and concurrent web/iOS edits.

### Phase 4 — transparent bidirectional sync

Replace the adapter with the sync actor. Add initial bootstrap, cursor persistence, media resume, conflict preservation, background/foreground triggers, backoff, and re-bootstrap recovery. Keep old stores readable for migration.

### Phase 5 — migration and removal of legacy cache workflows

Migrate existing installations, verify data/media integrity, then remove the pending count, manual favorite download, online/offline read branching, and temporary URL handling after the compatibility window. Update the iOS README and operational documentation.

## Step-by-step upgrade plan

The migration should be executed as a sequence of small releases. Each step should be independently testable and should preserve the current client as a fallback until the next step has passed its acceptance checks.

### Step 1 — Freeze the data contract

Document the exact Journal scope: `entry`, `tag`, `entry_tag`, `media`, and `entry_media`. Define local UUID identity, server-ID mapping, UTC `updated_at_iso`, media hashes, trash semantics, permanent-delete behavior, and last-version-wins rules.

Deliverable: a versioned sync contract and sample payloads. No user-facing behavior changes.

Gate: the contract can represent every current create, edit, pin, reorder, photo removal, trash, and restore operation.

### Step 2 — Add server synchronization infrastructure

Add the server-side revision/change-log, tombstone, idempotency, and protocol-version mechanisms behind isolated APIs. Make all web mutations produce change records. Keep existing CRUD endpoints unchanged.

Deliverable: server contract tests for ordered changes, retries, duplicate operations, permanent deletes, and server restarts.

Gate: an isolated test client can pull all changes from a cursor and safely repeat every mutation.

### Step 3 — Build the iOS local database in shadow mode

Add the local SQLite schema, migrations, local repositories, and local media catalog. Do not switch the UI yet. Populate a development/debug copy from existing APIs and compare local results with server results for lists, filters, tags, details, media ordering, Trash, and Journals.

Deliverable: local queries with parity against the existing server responses.

Gate: repeated bootstrap produces the same records and media manifest without duplicates.

### Step 4 — Implement local image storage

Create the local Application Support media directory keyed by local media UUID. Add atomic writes, thumbnail generation or download, hash/size verification, storage accounting, and resumable transfer state. Keep the old `local://` and `favorite://` readers temporarily.

Deliverable: a media store that can pause, resume, retry, and recover from a partially-written file.

Gate: images remain readable after forced termination, interrupted transfer, low-space failure, and app restart.

### Step 5 — Implement migration/import without changing normal behavior

Import `Pending` and `Favorites` into the new local database. Preserve pending UUIDs and image files. Reconcile favorite entries by server ID/client UUID and never infer identity from text alone. Keep the original manifests and files until verification succeeds.

Deliverable: a resumable migration state machine with row counts, identity checks, and media hash checks.

Gate: migration succeeds on copies of real-shaped data, including duplicates, missing images, corrupt manifests, and interrupted runs; failure leaves the old workflow usable.

### Step 6 — Switch reads to local data

Change the iOS repository so list, detail, tag suggestions, filters, Journals, and PDF generation read from the local database regardless of server reachability. Continue refreshing the local database through the old read API in the background if needed.

Deliverable: the user sees the same local data online and offline; server reachability no longer changes the read source.

Gate: disabling the server produces no functional difference except sync status and unavailable new remote changes.

### Step 7 — Switch writes to local-first transactions

Route create and edit operations through local transactions that update domain rows and append durable outbox operations. Add pin, media order/removal, Trash, and restore mutations. Journal Presets remain read-only. The UI returns success after the local commit, not after the server response.

Deliverable: all user actions work without the server and survive app termination.

Gate: every mutation has a durable outbox record and can be replayed without duplicate server data.

### Step 8 — Add the sync actor

Replace the create-only `SyncService` with one serialized sync actor. It performs pull, local reconciliation, media upload/download, mutation push, acknowledgement, cursor advancement, retry/backoff, and foreground/background triggers. It must never delete an unacknowledged outbox operation.

Deliverable: transparent bidirectional sync with progress/error diagnostics available for support but not required for normal use.

Gate: changes converge after server loss, app termination, duplicated responses, reordered requests, and repeated foreground/background transitions.

### Step 9 — Enable last-version-wins

Enable conflict evaluation using UTC `updated_at_iso`, with a deterministic tie-breaker for equal timestamps. The winning canonical record replaces the losing local value automatically. Permanent deletes use tombstones so stale clients cannot resurrect records.

Deliverable: conflict behavior documented and tested for text, tags, date, pin, media order, Trash, restore, and delete.

Gate: two isolated clients and the web UI converge deterministically after offline edits.

### Step 10 — Complete full bootstrap and media download

Enable fresh-install bootstrap for all Journal metadata and all required images. Download metadata in batches and images independently with pause/resume, hash validation, available-space checks, and retry. Keep the app usable while media transfer is incomplete.

Deliverable: a fresh device can become a complete local copy without a single giant request.

Gate: a full bootstrap can be interrupted at any point and resume without duplicate records or corrupted files.

### Step 11 — Remove legacy workflows

After at least one release of successful migration and telemetry-free manual verification, remove the visible favorite-download workflow, pending-count UI, online/offline repository branching, and legacy temporary image URL behavior. Retain a one-time compatibility reader only if existing installations still require it.

Deliverable: one local repository and one sync engine are the only iOS data paths.

Gate: old Application Support data has either migrated successfully or has a documented recovery path; no cleanup touches server databases or user uploads.

### Step 12 — Operational hardening

Test backup/restore, device storage pressure, iOS data protection, app reinstall behavior, server backup recovery, protocol upgrades, tombstone compaction, and large-media performance. Update the iOS README and server operations documentation.

Deliverable: release checklist and recovery runbook.

The recommended implementation order is one through five before changing normal user behavior, six and seven as the local-first cutover, eight through ten for synchronization reliability, and eleven/twelve only after the system has operated successfully in the field.

## Risks and trade-offs

- **More local code:** SQLite migrations, queries, outbox handling, and media state add complexity. This is offset by eliminating duplicated pending/favorite behavior and making all screens consistent.
- **Server changes are required:** Existing CRUD endpoints cannot provide reliable incremental pull or permanent-delete discovery. A change feed is the principal architectural cost.
- **Storage and transfer time:** Five gigabytes may exceed available phone storage or make bootstrap lengthy. Resumable transfers, storage estimates, and thumbnail-first fallback reduce operational risk.
- **Conflict behavior:** Last-version-wins keeps the personal-app UX simple, but an older value can be silently overwritten. The server backup should be tested as the recovery path before enabling automatic conflict replacement.
- **Security/privacy:** A complete local copy increases the impact of device backup, theft, and app-container compromise. Use iOS data protection, avoid logging content, support local deletion on sign-out if accounts are introduced, and document backup behavior.
- **Server retention:** Tombstones and change logs consume additional server storage and need compaction rules. Compaction must wait until all supported devices have acknowledged the relevant revisions or force a full re-bootstrap.
- **Scope creep:** Journal Presets are read-only on iOS, while qLinks may be considered separately. Trade, Transaction, and Hayday are permanently Web-only. The first sync remains limited to Logs, tags, media, trash, and pin.

## Acceptance criteria

The architecture is ready to replace the hybrid client when:

- The app can list, search/filter, view, edit, create, trash/restore, pin, reorder, delete, and render Journals with the server completely unreachable.
- Every local mutation survives app termination and is eventually acknowledged exactly once by the server, even when responses are lost.
- A fresh install can bootstrap all metadata and all required images with resumable progress and verified hashes.
- Server/web changes and iOS changes converge without duplicate entries or corrupted media; concurrent edits resolve deterministically by the documented last-version-wins rule, with server backup available for recovery.
- Permanent deletes, soft deletes, retries, cursor gaps, corrupted downloads, and interrupted migrations have tested recovery behavior.
- Existing data remains available throughout migration, and no database, WAL/SHM files, uploads, or user records are deleted as part of normal synchronization.

