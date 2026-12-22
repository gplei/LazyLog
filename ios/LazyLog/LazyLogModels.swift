import Foundation
import Combine
struct EntryLocation: Codable {
    let latitude: Double
    let longitude: Double
    let locationName: String?
}

struct Entry: Codable, Identifiable {
    let id: Int
    let entryDate: String
    let rawText: String
    let createdAt: String?
    let latitude: Double?
    let longitude: Double?
    let locationName: String?
    let tags: [Tag]
    let photos: [Photo]
    let coverThumbnailPath: String?
    let clientUUID: String?
    let pin: Bool
    let deleted: Bool
    let updatedAtISO: String?

    enum CodingKeys: String, CodingKey {
        case id
        case entryDate = "entry_date"
        case rawText = "raw_text"
        case createdAt = "created_at"
        case latitude, longitude
        case locationName = "location_name"
        case tags
        case photos
        case coverThumbnailPath = "cover_thumbnail_path"
        case clientUUID = "client_uuid"
        case pin
        case deleted
        case updatedAtISO = "updated_at_iso"
    }

    nonisolated init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        entryDate = try container.decode(String.self, forKey: .entryDate)
        rawText = try container.decode(String.self, forKey: .rawText)
        createdAt = try container.decodeIfPresent(String.self, forKey: .createdAt)
        latitude = try container.decodeIfPresent(Double.self, forKey: .latitude)
        longitude = try container.decodeIfPresent(Double.self, forKey: .longitude)
        locationName = try container.decodeIfPresent(String.self, forKey: .locationName)
        tags = try container.decodeIfPresent([Tag].self, forKey: .tags) ?? []
        photos = try container.decodeIfPresent([Photo].self, forKey: .photos) ?? []
        coverThumbnailPath = try container.decodeIfPresent(String.self, forKey: .coverThumbnailPath)
        clientUUID = try container.decodeIfPresent(String.self, forKey: .clientUUID)
        pin = try container.decodeIfPresent(Bool.self, forKey: .pin) ?? false
        deleted = try container.decodeIfPresent(Bool.self, forKey: .deleted) ?? false
        updatedAtISO = try container.decodeIfPresent(String.self, forKey: .updatedAtISO)
    }

    nonisolated init(id: Int, entryDate: String, rawText: String, tags: [Tag], photos: [Photo], coverThumbnailPath: String?, clientUUID: String?, latitude: Double? = nil, longitude: Double? = nil, locationName: String? = nil, pin: Bool = false, deleted: Bool = false, createdAt: String? = nil, updatedAtISO: String? = nil) {
        self.id = id
        self.entryDate = entryDate
        self.rawText = rawText
        self.createdAt = createdAt
        self.latitude = latitude
        self.longitude = longitude
        self.locationName = locationName
        self.tags = tags
        self.photos = photos
        self.coverThumbnailPath = coverThumbnailPath
        self.clientUUID = clientUUID
        self.pin = pin
        self.deleted = deleted
        self.updatedAtISO = updatedAtISO
    }
}

struct Tag: Codable, Hashable {
    let id: Int?
    let name: String

    nonisolated init(id: Int?, name: String) {
        self.id = id
        self.name = name
    }
}

struct Photo: Codable, Identifiable {
    let id: Int
    let filePath: String
    let thumbnailPath: String?
    let pin: Bool

    enum CodingKeys: String, CodingKey {
        case id
        case filePath = "file_path"
        case thumbnailPath = "thumbnail_path"
        case pin
    }

    nonisolated init(id: Int, filePath: String, thumbnailPath: String?, pin: Bool = false) {
        self.id = id
        self.filePath = filePath
        self.thumbnailPath = thumbnailPath
        self.pin = pin
    }
}

struct EntriesResponse: Codable {
    let entries: [Entry]
    let total: Int
}

struct SavedJournal: Codable, Identifiable {
    let id: Int
    let title: String
    let date: String
    let pin: Bool
    let filter: [String: String]
    let filterDescription: String?
    let createdAt: String
    let updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id, title, date, filter, pin
        case filterDescription = "filter_description"
        case createdAt = "created_at"
        case updatedAt = "updated_at"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        title = try container.decode(String.self, forKey: .title)
        date = try container.decode(String.self, forKey: .date)
        pin = try container.decodeIfPresent(Bool.self, forKey: .pin) ?? false
        filter = try container.decode([String: String].self, forKey: .filter)
        filterDescription = try container.decodeIfPresent(String.self, forKey: .filterDescription)
        createdAt = try container.decodeIfPresent(String.self, forKey: .createdAt) ?? ""
        updatedAt = try container.decodeIfPresent(String.self, forKey: .updatedAt) ?? ""
    }

    nonisolated init(
        id: Int,
        title: String,
        date: String,
        pin: Bool = false,
        filter: [String: String],
        filterDescription: String? = nil,
        createdAt: String = "",
        updatedAt: String = ""
    ) {
        self.id = id
        self.title = title
        self.date = date
        self.pin = pin
        self.filter = filter
        self.filterDescription = filterDescription
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }

}

enum LazyLogError: LocalizedError {
    case invalidResponse
    case server(String)

    var errorDescription: String? {
        switch self {
        case .invalidResponse:
            return "LazyLog returned an unexpected response."
        case let .server(message):
            return message
        }
    }
}

@MainActor
final class EntryStore: ObservableObject {
    @Published private(set) var entries: [Entry] = []
    @Published private(set) var isLoading = false
    @Published private(set) var isLoadingMore = false
    @Published private(set) var hasMoreEntries = false
    @Published private(set) var activeTagFilter: String?
    @Published private(set) var pinFilter = false
    @Published private(set) var tagSuggestions: [String] = []
    @Published private(set) var tagSuggestionOptions: [TagSuggestion] = []
    @Published var errorMessage: String?
    @Published private(set) var pendingCount = 0
    @Published private(set) var syncStatusText = "Syncing local data…"
    private var syncIsInitial = false

    let connectivity: ConnectivityService
    let syncService: SyncService
    private let repository: EntryRepository
    private let pageSize = 20
    private var nextOffset = 0
    private var totalEntries = 0
    private var pageGeneration = 0
    private var tagSearchGeneration = 0
    private var connectivityCancellables = Set<AnyCancellable>()
    private var localChangeObserver: NSObjectProtocol?
    private var syncStartObserver: NSObjectProtocol?
    private var syncProgressObserver: NSObjectProtocol?
    private var syncFinishedObserver: NSObjectProtocol?
    private var syncFailureObserver: NSObjectProtocol?

    init() {
        let connectivity = ConnectivityService()
        let repository = EntryRepository(connectivity: connectivity)
        self.connectivity = connectivity
        self.repository = repository
        self.syncService = SyncService(connectivity: connectivity, repository: repository)
        localChangeObserver = NotificationCenter.default.addObserver(
            forName: .localEntriesDidChange,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.syncStatusText = "Sync complete"
                await self?.loadEntries(tag: self?.activeTagFilter)
            }
        }
        syncStartObserver = NotificationCenter.default.addObserver(
            forName: .localSyncStarted,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let isInitial = (notification.userInfo?["initial"] as? Bool) ?? false
            Task { @MainActor [weak self] in
                self?.syncIsInitial = isInitial
                self?.syncStatusText = isInitial
                    ? "Initial sync…"
                    : "Syncing changes…"
            }
        }
        syncProgressObserver = NotificationCenter.default.addObserver(
            forName: .localSyncProgress,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let completed = notification.userInfo?["completed"] as? Int ?? 0
            let total = notification.userInfo?["total"] as? Int ?? 0
            Task { @MainActor [weak self] in
                guard let self else { return }
                let prefix = self.syncIsInitial ? "Initial sync" : "Syncing changes"
                self.syncStatusText = total > 0
                    ? "\(prefix)… \(completed)/\(total) Logs"
                    : "\(prefix)… \(completed) Logs"
            }
        }
        syncFinishedObserver = NotificationCenter.default.addObserver(
            forName: .localSyncFinished,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.syncStatusText = "Sync complete"
            }
        }
        syncFailureObserver = NotificationCenter.default.addObserver(
            forName: .localSyncFailed,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            let error = notification.userInfo?["error"] as? String
            Task { @MainActor [weak self] in
                self?.syncStatusText = error.map { "Sync failed — retrying: \($0)" } ?? "Sync failed — retrying"
            }
        }
        Task { @MainActor [weak self] in
            guard let self else { return }
            await self.bootstrapLocalStore()
            await self.loadEntries()
        }
    }

    deinit {
        if let localChangeObserver {
            NotificationCenter.default.removeObserver(localChangeObserver)
        }
        if let syncStartObserver {
            NotificationCenter.default.removeObserver(syncStartObserver)
        }
        if let syncProgressObserver {
            NotificationCenter.default.removeObserver(syncProgressObserver)
        }
        if let syncFinishedObserver {
            NotificationCenter.default.removeObserver(syncFinishedObserver)
        }
        if let syncFailureObserver {
            NotificationCenter.default.removeObserver(syncFailureObserver)
        }
    }

    func refreshPendingCount() async {
        pendingCount = (try? await repository.pendingEntries().count) ?? 0
    }

    func refreshFromServer() async {
        await syncService.sync()
        await loadEntries(tag: activeTagFilter)
    }

    func syncOnly() async {
        await syncService.sync()
    }

    private func bootstrapLocalStore() async {
        syncStatusText = "Syncing local data…"
        await syncService.sync()
        if syncService.lastError == nil {
            syncStatusText = "Sync complete"
        } else {
            syncStatusText = "Sync failed — retrying"
        }
    }

    func loadEntries(tag: String? = nil, pin: Bool? = nil) async {
        let tagNames = normalizedTagNames(tag)
        activeTagFilter = tagNames.isEmpty ? nil : tagNames.joined(separator: ", ")
        pinFilter = pin ?? pinFilter
        pageGeneration += 1
        let generation = pageGeneration
        isLoading = true
        defer {
            if generation == pageGeneration {
                isLoading = false
            }
        }

        do {
            let page = try await repository.fetchLocal(tag: activeTagFilter, pin: pinFilter ? true : nil, limit: pageSize, offset: 0)
            guard generation == pageGeneration else { return }
            entries = page.entries
            nextOffset = page.entries.count
            totalEntries = page.total
            hasMoreEntries = nextOffset < totalEntries
            errorMessage = nil

            isLoading = false
        } catch {
            if generation == pageGeneration {
                errorMessage = error.localizedDescription
            }
        }
    }

    func loadMoreEntries() async {
        guard hasMoreEntries, !isLoading, !isLoadingMore else { return }
        let generation = pageGeneration
        let tag = activeTagFilter
        isLoadingMore = true
        defer { isLoadingMore = false }

        do {
            let page = try await repository.fetchLocal(tag: tag, pin: pinFilter ? true : nil, limit: pageSize, offset: nextOffset)
            guard generation == pageGeneration else { return }
            let existingIDs = Set(entries.map(\.id))
            entries.append(contentsOf: page.entries.filter { !existingIDs.contains($0.id) })
            nextOffset += page.entries.count
            totalEntries = page.total
            hasMoreEntries = nextOffset < totalEntries
            errorMessage = nil
        } catch {
            if generation == pageGeneration {
                errorMessage = error.localizedDescription
            }
        }
    }

    func togglePinFilter() async {
        await loadEntries(tag: activeTagFilter, pin: !pinFilter)
    }

    func loadTagSuggestions(for query: String) async {
        let normalizedQuery = query
            .split(separator: ",", omittingEmptySubsequences: false)
            .last?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        tagSearchGeneration += 1
        let generation = tagSearchGeneration
        guard !normalizedQuery.isEmpty else {
            do {
                let options = try await repository.tagSuggestions(for: "")
                guard generation == tagSearchGeneration else { return }
                tagSuggestionOptions = options
                tagSuggestions = options.map(\.name)
            } catch {
                tagSuggestionOptions = []
                tagSuggestions = []
            }
            return
        }

        do {
            let options = try await repository.tagSuggestions(for: normalizedQuery)
            guard generation == tagSearchGeneration else { return }
            tagSuggestionOptions = options
            tagSuggestions = options.map(\.name)
            errorMessage = nil
        } catch {
            if generation == tagSearchGeneration {
                errorMessage = error.localizedDescription
            }
        }
    }

    func localJournalEntries(filter: [String: String]) async throws -> [Entry] {
        try await repository.localJournalEntries(filter: filter)
    }

    func createEntry(text: String, date: String, tags: String, images: [Data] = [], location: EntryLocation? = nil) async -> Bool {
        do {
            let pending = try await repository.save(rawText: text, entryDate: date, tags: tags, images: images, location: location)
            let entry = pending.entry
            let requiredTags = normalizedTagNames(activeTagFilter)
            if requiredTags.allSatisfy({ requiredTag in entry.tags.contains(where: { $0.name == requiredTag }) }) {
                entries.insert(entry, at: 0)
                totalEntries += 1
                hasMoreEntries = nextOffset < totalEntries
            }
            await refreshPendingCount()
            Task { @MainActor [weak self] in
                await self?.syncService.sync()
                if self?.syncService.lastError != nil {
                    self?.syncStatusText = "Sync failed — retrying"
                }
                await self?.loadEntries(tag: self?.activeTagFilter)
            }
            errorMessage = nil
            return true
        } catch {
            errorMessage = error.localizedDescription
            return false
        }
    }

    func updateEntry(_ entry: Entry, text: String, date: String, tags: String) async throws -> Entry {
        let updated = try await repository.updateEntryLocally(entry, text: text, date: date, tags: tags)
        await loadEntries(tag: activeTagFilter)
        requestSync()
        return updated
    }

    func deleteEntry(_ entry: Entry) async throws {
        try await repository.deleteEntryLocally(entry)
        await loadEntries(tag: activeTagFilter)
        requestSync()
    }

    func togglePin(_ entry: Entry) async throws -> Entry {
        let updated = try await repository.togglePinLocally(entry)
        await loadEntries(tag: activeTagFilter)
        requestSync()
        return updated
    }

    func deletePhoto(_ entry: Entry, photo: Photo) async throws -> Entry {
        let updated = try await repository.deletePhotoLocally(entry, photo: photo)
        await loadEntries(tag: activeTagFilter)
        requestSync()
        return updated
    }

    func reorderPhotos(_ entry: Entry, orderedPhotoIDs: [Int]) async throws -> Entry {
        let updated = try await repository.reorderPhotosLocally(entry, orderedIDs: orderedPhotoIDs)
        await loadEntries(tag: activeTagFilter)
        requestSync()
        return updated
    }

    func addPhotos(_ entry: Entry, images: [Data]) async throws -> Entry {
        let updated = try await repository.addPhotosLocally(entry, images: images)
        await loadEntries(tag: activeTagFilter)
        requestSync()
        return updated
    }

    private func requestSync() {
        Task { @MainActor [weak self] in
            await self?.syncService.sync()
        }
    }

    private func normalizedTagNames(_ value: String?) -> [String] {
        var names: [String] = []
        for name in (value ?? "")
            .split(separator: ",")
            .map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) })
            .filter({ !$0.isEmpty }) where !names.contains(name) {
            names.append(name)
        }
        return names
    }

}
