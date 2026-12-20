# LazyLog Feature Comparison (my version)

| Feature | Web | iOS | Differences and behavior |
|---|---|---|---|
add a new entry|yes|yes|with date and entry field; tags/images are managed separately
edit an entry|yes|yes|Edit view edits the entry field and date only
browse entries|yes|yes|
entry card actions|yes|yes|pin, view journal, edit, delete
bulk Log selection|yes|no|selection mode with Select All, bulk Add/Remove tag, ZIP export, and move selected Logs to Trash
create a journal preset|yes|no|journal preset is a set of filter for entries
edit a journal preset|yes|no|date and title
browse journal preset|yes|yes|
search by|tag, date, pinned, untagged, trashed|tag|
import zip | yes|no|under a folder, a file named log.md with photos|
print/export jounal as pdf|yes|yes|
add an entry offline|no|yes|add offline and auto sync to server when connected
refresh fav | no | yes |download fav entries from server



# LazyLog Feature Comparison

This comparison is based on the current implementation in `web/public`, `ios/LazyLog`, and the shared server APIs. “Web” means the browser client; “iOS” means the native SwiftUI client.

## Entry features

| Feature | Web | iOS | Differences and behavior |
|---|---|---|---|
| Browse entries | Available in the Logs page with newest-first results and pagination/infinite loading. | Available in the main Logs screen with paging. | Both use the shared entry API when online. iOS can also show local pending entries and downloaded pinned entries offline. |
| Create an entry | New Log editor accepts date, text, tags, and multiple images. | New Log editor accepts date, text, tags, and multiple PhotosPicker images. New entries are saved locally first and uploaded when possible. | Web creates the server record immediately. iOS is local-first and may display a local negative ID until sync completes. |
| Edit an entry | Edit view edits the date and entry field. | Edit view edits the date and entry field. | Tags and photos are intentionally not edited here. |
| Entry card actions | Entry cards expose pin, Journal, edit, and delete actions. | Entry cards expose pin, Journal, edit, and delete actions. | These are entry-level actions and are kept on the card. |
| Bulk Log selection | Selection mode provides per-Log checkboxes, a master Select All checkbox aligned above the cards, selected-count feedback, ZIP export, bulk tag actions, and moving selected Logs to Trash. | Not available. | The Web master checkbox selects the currently loaded Logs; Add/Remove tag uses radio options and tag suggestions. |
| Delete an entry | Entry card delete moves entries to Trash; Trash supports restore and permanent deletion/emptying. | Entry card delete moves an entry to server Trash. | iOS does not provide the web Trash browsing, restore, permanent-delete, or Empty Trash UI. |
| Tags | Detail view adds/removes tags; the Logs page supports tag search, tag chips, bulk Add/Remove tag actions, and rename/delete controls for unused tags. | Detail view adds/removes tags; the main list supports tag search. | Tag editing is separate from the Edit view. Trash links count as tag usage, so an unused-tag delete control appears only when no entry links remain. |
| Pin an entry | Pin/unpin is available on the entry card and through the pinned filter. | Pin/unpin is available on the entry card. | Pin state is synchronized through the normal sync engine. |
| Search and filters | Supports tag, description, exact date, month, month-and-day, date range, pinned, untagged, Trash, and Log ID filters. | Main list supports tag filtering. Saved Journal Presets can apply server-side filters when opened. | iOS does not expose the web’s full date, description, Trash, untagged, or ID filter controls in the main list. |
| Location metadata | Not exposed in the Web UI. | New Logs automatically capture coordinates when available before local save and sync them with the Log. | The database stores nullable latitude, longitude, and location name fields; there is no location add/edit/delete UI. |

## Photos and media

| Feature | Web | iOS | Differences and behavior |
|---|---|---|---|
| Add photos | Detail view adds local images; existing favorite images can also be selected. Uploaded images may be saved to the reusable Favorites image catalog. | Detail view adds PhotosPicker images. | Image editing is separate from the Edit view. |
| View photos | Entry detail shows an image gallery and supports image selection. | Detail and Journal views render photos and support full-image viewing. | Both load server images; iOS also resolves `local://` and `favorite://` cached paths offline. |
| Delete photos | Detail view removes attached photos; server cleanup protects reusable favorite images. | Detail view removes attached photos. | Image deletion is separate from entry-field editing. |
| Reorder photos and cover | Detail view supports photo ordering and cover selection. | Detail view supports reordering and cover selection. | Both preserve photo order through the media-order API. |
| Embedded image placeholders | Web ZIP import converts Markdown image references to `[img N]` and renders valid placeholders. | iOS renders `[img N]` placeholders against the entry’s photo order. | Placeholder numbering is one-based; unreferenced photos are appended by the native detail renderer. |

## Markdown and import

| Feature | Web | iOS | Differences and behavior |
|---|---|---|---|
| Markdown entry text | Stores raw text and renders common headings, bold/italic text, lists, automatic URLs, and GFM-style tables in the browser. | Renders headings through H3, bold/italic text, lists, and tables in Journal/detail views. | The two renderers are not identical. Standard Markdown links, blockquotes, fenced code, inline code, and standard Markdown images are not fully implemented consistently. |
| ZIP Markdown import | Supports ZIPs containing multiple Markdown files. Each file becomes an independent Log. | Not available. | Web supports optional YAML front matter for date/tags, strips it from the body, resolves relative images, and continues to the next file when one queued item is canceled. |
| Import image handling | Converts referenced images to `[img N]`; numbering restarts per imported Log. Unreferenced images are not attached. | Not applicable. | Import is currently Web-only. |

## Journals and Journal Presets

| Feature | Web | iOS | Differences and behavior |
|---|---|---|---|
| Open Journal Presets | Dedicated Journal Presets page lists, opens, renames, and deletes presets. | Journal Presets sheet lists and opens cached/server presets. | iOS can fall back to cached preset metadata when the server is unavailable. |
| Create/save a preset | Journal page lets the user name and save the current filter; saving can update an existing preset. | Detail view has a Save Journal Preset icon. It prompts for a title and saves a preset filtered to the current Log ID. | Web saves arbitrary current filter state. iOS currently saves a single-entry preset from detail view; it does not expose a general filter-builder save flow. |
| Render a Journal | Opens a dynamic Journal from the active filters, sorted by entry date ascending, with table of contents and image rendering. | Opens a Journal from a saved preset and renders matching entries. | Both evaluate current entries dynamically rather than storing a copy. |
| Print/export | Browser Journal supports print/PDF through browser print output. | Journal view prepares a native PDF and presents the iOS share sheet. | PDF typography and Markdown coverage differ between browser print and native export. |

## Offline, sync, and cached data

| Feature | Web | iOS | Differences and behavior |
|---|---|---|---|
| Offline entry creation | Not available; the browser uses the server API. | Available. New entries and selected images are stored under Application Support `LazyLog/Pending`. | Pending entries are upload candidates; they are not server records until sync succeeds. |
| Automatic sync | Not applicable. | Available when the network path is online and through periodic/foreground sync. Uploads use a client UUID for idempotency. | Only locally created pending entries are uploaded. Downloaded pinned entries are never treated as pending uploads. |
| Offline entry list | Not available. | Combines pending entries with downloaded pinned entries in one list. | Local pending entries and downloaded pinned entries remain separate storage types. |
| Download pinned entries | Web can filter pinned entries but has no native offline pinned-entry cache workflow. | Online-only Download Favorites control clears the downloaded-favorites cache and downloads the current server-pinned set. | The iOS download is a complete refresh, not incremental. It does not change server pin state. |
| Connectivity status | Browser requests reflect normal server/network errors. | Header shows Checking, Online, or Offline based on iOS network-path state, with pending count. | iOS uses local data when offline or when the online list request fails. |

## Other modules and utilities

| Feature | Web | iOS | Differences and behavior |
|---|---|---|---|
| Quick links/qLinks | Available in the web Logs experience, including grouped links, notes/tips, icons, ordering, and favicon handling. | Not available. | This is a Web-only utility. |
| Trade, Transaction, and Tool modules | Available through the browser application modules. | Not available in the native client. | The iOS app is focused on LazyLog entries, tags, photos, Journals, and offline access. |
| Backups and database tools | Tool module provides database browsing and backup actions. | Not available. | Database administration remains Web-only. |

## Main inconsistencies

- Entry cards consistently expose pin, Journal, edit, and delete actions on Web and iOS.
- Web has substantially broader list filtering and complete Trash management.
- ZIP Markdown import is Web-only.
- Web saves presets from arbitrary filter state; iOS saves a single-entry preset from detail view.
- Web and iOS Markdown renderers support different subsets of Markdown.
- Web is server-dependent, while iOS has local pending-entry storage and a separate pinned-entry cache.
- Tags and image operations belong to Detail view; the Edit view is reserved for the entry field and date.
