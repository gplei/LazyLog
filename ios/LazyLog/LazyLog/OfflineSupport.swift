import Foundation
import Network
import Combine
import UIKit

private func normalizedJournalTagIDs(_ value: String) -> [Int] {
    Array(Set(value.split(separator: ",").compactMap { Int($0.trimmingCharacters(in: .whitespacesAndNewlines)) }.filter { $0 > 0 }))
}
import CoreLocation
import MapKit

extension Notification.Name {
    static let localEntriesDidChange = Notification.Name("LazyLog.localEntriesDidChange")
    static let localSyncStarted = Notification.Name("LazyLog.localSyncStarted")
    static let localSyncProgress = Notification.Name("LazyLog.localSyncProgress")
    static let localSyncFinished = Notification.Name("LazyLog.localSyncFinished")
    static let localSyncFailed = Notification.Name("LazyLog.localSyncFailed")
}

@MainActor
final class LocationCaptureService: NSObject, CLLocationManagerDelegate {
    static let shared = LocationCaptureService()
    private let manager = CLLocationManager()
    private var continuation: CheckedContinuation<EntryLocation?, Never>?

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
    }

    func capture() async -> EntryLocation? {
        guard CLLocationManager.locationServicesEnabled() else { return nil }
        return await withCheckedContinuation { continuation in
            self.continuation = continuation
            Task { @MainActor in
                try? await Task.sleep(for: .seconds(30))
                finish(nil)
            }
            switch manager.authorizationStatus {
            case .authorizedAlways, .authorizedWhenInUse:
                manager.requestLocation()
            case .notDetermined:
                manager.requestWhenInUseAuthorization()
            default:
                finish(nil)
            }
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus == .authorizedAlways || manager.authorizationStatus == .authorizedWhenInUse {
            manager.requestLocation()
        } else if manager.authorizationStatus == .denied || manager.authorizationStatus == .restricted {
            finish(nil)
        }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { finish(nil) }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { finish(nil); return }
        Task { @MainActor in
            let name: String?
            do {
                guard let request = MKReverseGeocodingRequest(location: location) else {
                    finish(EntryLocation(latitude: location.coordinate.latitude, longitude: location.coordinate.longitude, locationName: nil))
                    return
                }
                let mapItem = try await request.mapItems.first
                name = mapItem?.addressRepresentations?.fullAddress(includingRegion: true, singleLine: true)
                    ?? mapItem?.name
            } catch {
                name = nil
            }
            finish(EntryLocation(latitude: location.coordinate.latitude, longitude: location.coordinate.longitude, locationName: name))
        }
    }

    private func finish(_ location: EntryLocation?) {
        continuation?.resume(returning: location)
        continuation = nil
    }
}

struct PendingEntry: Codable, Identifiable {
    let id: UUID
    let localID: Int
    let entryDate: String
    let rawText: String
    let createdAt: String?
    let tags: [String]
    let imageFileNames: [String]
    var latitude: Double?
    var longitude: Double?
    var locationName: String?

    nonisolated var entry: Entry {
        Entry(
            id: localID,
            entryDate: entryDate,
            rawText: rawText,
            tags: tags.enumerated().map { Tag(id: nil, name: $0.element) },
            photos: imageFileNames.enumerated().map { index, fileName in
                Photo(id: -(index + 1), filePath: LocalPendingStore.localImagePath(id, fileName: fileName), thumbnailPath: nil)
            },
            coverThumbnailPath: imageFileNames.first.map { LocalPendingStore.localImagePath(id, fileName: $0) },
            clientUUID: id.uuidString,
            latitude: latitude,
            longitude: longitude,
            locationName: locationName,
            createdAt: createdAt
        )
    }
}

struct DownloadedFavorite: Codable, Identifiable {
    let id: Int
    let entryDate: String
    let rawText: String
    let createdAt: String?
    let tags: [String]
    let tagServerIDs: [Int]
    let imageFileNames: [String]
    let photoServerIDs: [Int]
    let coverIndex: Int
    let latitude: Double?
    let longitude: Double?
    let locationName: String?
    let pin: Bool
    let deleted: Bool
    let updatedAtISO: String?

    enum CodingKeys: String, CodingKey {
        case id, entryDate, rawText, createdAt, tags, tagServerIDs, imageFileNames, photoServerIDs, coverIndex, latitude, longitude, locationName, pin, deleted, updatedAtISO
    }

    nonisolated init(id: Int, entryDate: String, rawText: String, tags: [String], tagServerIDs: [Int] = [], imageFileNames: [String], photoServerIDs: [Int] = [], coverIndex: Int = 0, latitude: Double?, longitude: Double?, locationName: String?, pin: Bool, deleted: Bool = false, createdAt: String? = nil, updatedAtISO: String?) {
        self.id = id
        self.entryDate = entryDate
        self.rawText = rawText
        self.createdAt = createdAt
        self.tags = tags
        self.tagServerIDs = tagServerIDs
        self.imageFileNames = imageFileNames
        self.photoServerIDs = photoServerIDs
        self.coverIndex = coverIndex
        self.latitude = latitude
        self.longitude = longitude
        self.locationName = locationName
        self.pin = pin
        self.deleted = deleted
        self.updatedAtISO = updatedAtISO
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        entryDate = try container.decode(String.self, forKey: .entryDate)
        rawText = try container.decode(String.self, forKey: .rawText)
        createdAt = try container.decodeIfPresent(String.self, forKey: .createdAt)
        tags = try container.decode([String].self, forKey: .tags)
        tagServerIDs = try container.decodeIfPresent([Int].self, forKey: .tagServerIDs) ?? []
        imageFileNames = try container.decode([String].self, forKey: .imageFileNames)
        photoServerIDs = try container.decodeIfPresent([Int].self, forKey: .photoServerIDs) ?? []
        coverIndex = try container.decodeIfPresent(Int.self, forKey: .coverIndex) ?? 0
        latitude = try container.decodeIfPresent(Double.self, forKey: .latitude)
        longitude = try container.decodeIfPresent(Double.self, forKey: .longitude)
        locationName = try container.decodeIfPresent(String.self, forKey: .locationName)
        pin = try container.decodeIfPresent(Bool.self, forKey: .pin) ?? false
        deleted = try container.decodeIfPresent(Bool.self, forKey: .deleted) ?? false
        updatedAtISO = try container.decodeIfPresent(String.self, forKey: .updatedAtISO)
    }

    nonisolated var entry: Entry {
        Entry(
            id: id,
            entryDate: entryDate,
            rawText: rawText,
            tags: tags.enumerated().map { index, name in Tag(id: index < tagServerIDs.count ? tagServerIDs[index] : nil, name: name) },
            photos: imageFileNames.enumerated().map { index, fileName in
                Photo(id: index < photoServerIDs.count ? photoServerIDs[index] : -(index + 1), filePath: Self.localImagePath(id, fileName: fileName), thumbnailPath: nil)
            },
            coverThumbnailPath: imageFileNames.indices.contains(coverIndex) ? Self.localImagePath(id, fileName: imageFileNames[coverIndex]) : nil,
            clientUUID: nil,
            latitude: latitude,
            longitude: longitude,
            locationName: locationName,
            pin: pin,
            deleted: deleted,
            createdAt: createdAt ?? updatedAtISO,
            updatedAtISO: updatedAtISO
        )
    }

    nonisolated static func localImagePath(_ id: Int, fileName: String) -> String {
        "favorite://\(id)/\(fileName)"
    }
}

struct PendingEntryUpdate: Codable, Identifiable {
    let id: UUID
    let serverID: Int
    let text: String
    let date: String
    let tags: String
    let baseUpdatedAtISO: String?
    let createdAt: String

    enum CodingKeys: String, CodingKey {
        case id, serverID, text, date, tags, baseUpdatedAtISO, createdAt
    }

    nonisolated init(id: UUID, serverID: Int, text: String, date: String, tags: String, baseUpdatedAtISO: String?, createdAt: String) {
        self.id = id
        self.serverID = serverID
        self.text = text
        self.date = date
        self.tags = tags
        self.baseUpdatedAtISO = baseUpdatedAtISO
        self.createdAt = createdAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        serverID = try container.decode(Int.self, forKey: .serverID)
        text = try container.decode(String.self, forKey: .text)
        date = try container.decode(String.self, forKey: .date)
        tags = try container.decode(String.self, forKey: .tags)
        baseUpdatedAtISO = try container.decodeIfPresent(String.self, forKey: .baseUpdatedAtISO)
        createdAt = try container.decode(String.self, forKey: .createdAt)
    }
}

struct PendingEntryDelete: Codable, Identifiable {
    let id: UUID
    let serverID: Int
    let baseUpdatedAtISO: String?
    let createdAt: String

    enum CodingKeys: String, CodingKey {
        case id, serverID, baseUpdatedAtISO, createdAt
    }

    nonisolated init(id: UUID, serverID: Int, baseUpdatedAtISO: String?, createdAt: String) {
        self.id = id
        self.serverID = serverID
        self.baseUpdatedAtISO = baseUpdatedAtISO
        self.createdAt = createdAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        serverID = try container.decode(Int.self, forKey: .serverID)
        baseUpdatedAtISO = try container.decodeIfPresent(String.self, forKey: .baseUpdatedAtISO)
        createdAt = try container.decode(String.self, forKey: .createdAt)
    }
}

struct PendingEntryPin: Codable, Identifiable {
    let id: UUID
    let serverID: Int
    let pin: Bool
    let baseUpdatedAtISO: String?
    let createdAt: String

    enum CodingKeys: String, CodingKey {
        case id, serverID, pin, baseUpdatedAtISO, createdAt
    }

    nonisolated init(id: UUID, serverID: Int, pin: Bool, baseUpdatedAtISO: String?, createdAt: String) {
        self.id = id
        self.serverID = serverID
        self.pin = pin
        self.baseUpdatedAtISO = baseUpdatedAtISO
        self.createdAt = createdAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        serverID = try container.decode(Int.self, forKey: .serverID)
        pin = try container.decode(Bool.self, forKey: .pin)
        baseUpdatedAtISO = try container.decodeIfPresent(String.self, forKey: .baseUpdatedAtISO)
        createdAt = try container.decode(String.self, forKey: .createdAt)
    }
}

struct PendingPhotoOperation: Codable, Identifiable {
    let id: UUID
    let entryID: Int
    let operation: String
    let photoID: Int?
    let orderedPhotoIDs: [Int]?
    let imageFileNames: [String]?
    let baseUpdatedAtISO: String?
    let createdAt: String

    enum CodingKeys: String, CodingKey {
        case id, entryID, operation, photoID, orderedPhotoIDs, imageFileNames, baseUpdatedAtISO, createdAt
    }

    nonisolated init(id: UUID, entryID: Int, operation: String, photoID: Int?, orderedPhotoIDs: [Int]?, imageFileNames: [String]?, baseUpdatedAtISO: String?, createdAt: String) {
        self.id = id
        self.entryID = entryID
        self.operation = operation
        self.photoID = photoID
        self.orderedPhotoIDs = orderedPhotoIDs
        self.imageFileNames = imageFileNames
        self.baseUpdatedAtISO = baseUpdatedAtISO
        self.createdAt = createdAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        entryID = try container.decode(Int.self, forKey: .entryID)
        operation = try container.decode(String.self, forKey: .operation)
        photoID = try container.decodeIfPresent(Int.self, forKey: .photoID)
        orderedPhotoIDs = try container.decodeIfPresent([Int].self, forKey: .orderedPhotoIDs)
        imageFileNames = try container.decodeIfPresent([String].self, forKey: .imageFileNames)
        baseUpdatedAtISO = try container.decodeIfPresent(String.self, forKey: .baseUpdatedAtISO)
        createdAt = try container.decode(String.self, forKey: .createdAt)
    }
}

actor LocalPendingStore {
    static let shared = LocalPendingStore()

    private let fileManager = FileManager.default
    private let rootURL: URL
    private let manifestURL: URL
    private var pendingEntries: [PendingEntry] = []
    private var loaded = false
    private var nextLocalID = -1

    init() {
        let applicationSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        rootURL = applicationSupport.appendingPathComponent("LazyLog/Pending", isDirectory: true)
        manifestURL = rootURL.appendingPathComponent("entries.json")
    }

    nonisolated static func localImagePath(_ id: UUID, fileName: String) -> String {
        "local://\(id.uuidString)/\(fileName)"
    }

    static func localImageURL(_ path: String) -> URL? {
        guard path.hasPrefix("local://") else {
            return DownloadedFavoriteStore.localImageURL(path)
        }
        let components = path.dropFirst("local://".count).split(separator: "/", maxSplits: 1).map(String.init)
        guard components.count == 2, let id = UUID(uuidString: components[0]) else { return nil }
        let applicationSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        return applicationSupport
            .appendingPathComponent("LazyLog/Pending", isDirectory: true)
            .appendingPathComponent(id.uuidString, isDirectory: true)
            .appendingPathComponent(components[1])
    }

    func list(tag: String? = nil) throws -> [Entry] {
        try loadIfNeeded()
        let tagNames = normalizedTags(tag ?? "")
        return pendingEntries
            .filter { pending in
                tagNames.allSatisfy { tagName in pending.tags.contains(tagName) }
            }
            .sorted { left, right in
                if left.entryDate != right.entryDate { return left.entryDate > right.entryDate }
                return left.id.uuidString > right.id.uuidString
            }
            .map { $0.entry }
    }

    func list(filter: [String: String]) throws -> [Entry] {
        try loadIfNeeded()
        let tagIDs = normalizedJournalTagIDs(filter["tag_id"] ?? "")
        let description = filter["description"]?.lowercased() ?? ""
        let startDate = filter["start_date"] ?? ""
        let endDate = filter["end_date"] ?? ""
        let date = filter["date"] ?? ""
        let month = filter["month"] ?? ""
        let monthDay = filter["month_day"] ?? ""
        let id = Int(filter["id"] ?? "")

        return pendingEntries
            .filter { pending in
                (id == nil || pending.localID == id)
                    && (tagIDs.isEmpty ? true : false)
                    && (description.isEmpty || pending.rawText.lowercased().contains(description))
                    && (startDate.isEmpty || pending.entryDate >= startDate)
                    && (endDate.isEmpty || pending.entryDate <= endDate)
                    && (date.isEmpty || pending.entryDate == date)
                    && (month.isEmpty || pending.entryDate.hasPrefix(month))
                    && (monthDay.isEmpty || pending.entryDate.hasSuffix(monthDay))
            }
            .sorted { $0.entryDate < $1.entryDate }
            .map { $0.entry }
    }

    func save(rawText: String, entryDate: String, tags: [String], images: [Data], location: EntryLocation? = nil) throws -> PendingEntry {
        try loadIfNeeded()
        try fileManager.createDirectory(at: rootURL, withIntermediateDirectories: true)
        let id = UUID()
        let directory = rootURL.appendingPathComponent(id.uuidString, isDirectory: true)
        try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)

        var imageFileNames: [String] = []
        do {
            for (index, image) in images.enumerated() {
                let fileName = "photo-\(index).jpg"
                try image.write(to: directory.appendingPathComponent(fileName), options: .atomic)
                imageFileNames.append(fileName)
            }

            let pending = PendingEntry(
                id: id,
                localID: nextLocalID,
                entryDate: entryDate,
                rawText: rawText,
                createdAt: ISO8601DateFormatter().string(from: Date()),
                tags: normalizedTags(tags.joined(separator: ", ")),
                imageFileNames: imageFileNames,
                latitude: location?.latitude,
                longitude: location?.longitude,
                locationName: location?.locationName
            )
            nextLocalID -= 1
            pendingEntries.append(pending)
            try persist()
            return pending
        } catch {
            try? fileManager.removeItem(at: directory)
            throw error
        }
    }

    func images(for pending: PendingEntry) throws -> [Data] {
        try loadIfNeeded()
        let directory = rootURL.appendingPathComponent(pending.id.uuidString, isDirectory: true)
        return try pending.imageFileNames.map { fileName in
            try Data(contentsOf: directory.appendingPathComponent(fileName))
        }
    }

    func imageData(for path: String) throws -> Data? {
        guard path.hasPrefix("local://") else { return nil }
        let components = path.dropFirst("local://".count).split(separator: "/", maxSplits: 1).map(String.init)
        guard components.count == 2, let id = UUID(uuidString: components[0]) else { return nil }
        let url = rootURL.appendingPathComponent(id.uuidString, isDirectory: true).appendingPathComponent(components[1])
        return try Data(contentsOf: url)
    }

    func remove(_ pending: PendingEntry) throws {
        try loadIfNeeded()
        pendingEntries.removeAll { $0.id == pending.id }
        let directory = rootURL.appendingPathComponent(pending.id.uuidString, isDirectory: true)
        try? fileManager.removeItem(at: directory)
        try persist()
    }

    func count() throws -> Int {
        try loadIfNeeded()
        return pendingEntries.count
    }

    func allTags() throws -> [String] {
        try loadIfNeeded()
        return Array(Set(pendingEntries.flatMap(\.tags))).sorted()
    }

    func pending() throws -> [PendingEntry] {
        try loadIfNeeded()
        return pendingEntries
    }

    private func loadIfNeeded() throws {
        guard !loaded else { return }
        loaded = true
        guard fileManager.fileExists(atPath: manifestURL.path) else { return }
        pendingEntries = try JSONDecoder().decode([PendingEntry].self, from: Data(contentsOf: manifestURL))
        nextLocalID = (pendingEntries.map(\.localID).min() ?? 0) - 1
    }

    private func persist() throws {
        try fileManager.createDirectory(at: rootURL, withIntermediateDirectories: true)
        let data = try JSONEncoder().encode(pendingEntries)
        try data.write(to: manifestURL, options: .atomic)
    }

    private func normalizedTags(_ value: String) -> [String] {
        var result: [String] = []
        for tag in value.split(separator: ",").map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) }).filter({ !$0.isEmpty }) where !result.contains(tag) {
            result.append(tag)
        }
        return result
    }
}

actor DownloadedFavoriteStore {
    static let shared = DownloadedFavoriteStore()

    private let fileManager = FileManager.default
    private let rootURL: URL
    private let manifestURL: URL
    private let snapshotMarkerURL: URL
    private var favorites: [DownloadedFavorite] = []
    private var loaded = false

    init() {
        let applicationSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        rootURL = applicationSupport.appendingPathComponent("LazyLog/Favorites", isDirectory: true)
        manifestURL = rootURL.appendingPathComponent("entries.json")
        snapshotMarkerURL = rootURL.appendingPathComponent("complete.snapshot")
    }

    static func localImageURL(_ path: String) -> URL? {
        guard path.hasPrefix("favorite://") else { return nil }
        let components = path.dropFirst("favorite://".count).split(separator: "/", maxSplits: 1).map(String.init)
        guard components.count == 2, let id = Int(components[0]) else { return nil }
        let applicationSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        return applicationSupport
            .appendingPathComponent("LazyLog/Favorites", isDirectory: true)
            .appendingPathComponent(String(id), isDirectory: true)
            .appendingPathComponent(components[1])
    }

    func list(tag: String? = nil) throws -> [Entry] {
        try loadIfNeeded()
        let tagNames = (tag ?? "")
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        return favorites
            .filter { favorite in
                !favorite.deleted && tagNames.allSatisfy { favorite.tags.contains($0) }
            }
            .sorted {
                if $0.entryDate != $1.entryDate { return $0.entryDate > $1.entryDate }
                if $0.createdAt != $1.createdAt { return ($0.createdAt ?? "") > ($1.createdAt ?? "") }
                return $0.id > $1.id
            }
            .map { $0.entry }
    }

    func list(filter: [String: String]) throws -> [Entry] {
        try loadIfNeeded()
        let id = Int(filter["id"] ?? "")
        let tagIDs = normalizedJournalTagIDs(filter["tag_id"] ?? "")
        let description = filter["description"]?.lowercased() ?? ""
        let startDate = filter["start_date"] ?? ""
        let endDate = filter["end_date"] ?? ""
        let date = filter["date"] ?? ""
        let month = filter["month"] ?? ""
        let monthDay = filter["month_day"] ?? ""
        let isTrashFilter = ["1", "true"].contains(filter["trash"]?.lowercased() ?? "")
        let isPinFilter = ["1", "true"].contains(filter["pin"]?.lowercased() ?? "")
        let isUntaggedFilter = ["1", "true"].contains(filter["untagged"]?.lowercased() ?? "")
        return favorites
            .filter { favorite in
                let favoriteTagIDs = Set(favorite.tagServerIDs)
                return (isTrashFilter ? favorite.deleted : !favorite.deleted)
                    && (id == nil || favorite.id == id)
                    && (tagIDs.isEmpty ? true : tagIDs.allSatisfy { favoriteTagIDs.contains($0) })
                    && (description.isEmpty || favorite.rawText.lowercased().contains(description))
                    && (startDate.isEmpty || favorite.entryDate >= startDate)
                    && (endDate.isEmpty || favorite.entryDate <= endDate)
                    && (date.isEmpty || favorite.entryDate == date)
                    && (month.isEmpty || favorite.entryDate.hasPrefix(month))
                    && (monthDay.isEmpty || favorite.entryDate.hasSuffix(monthDay))
                    && (!isPinFilter || favorite.pin)
                    && (!isUntaggedFilter || favorite.tags.isEmpty)
            }
            .sorted { $0.entryDate < $1.entryDate }
            .map { $0.entry }
    }

    func entry(id: Int) throws -> Entry? {
        try loadIfNeeded()
        return favorites.first(where: { $0.id == id })?.entry
    }

    func allTags() throws -> [String] {
        try loadIfNeeded()
        return Array(Set(favorites.flatMap(\.tags))).sorted()
    }

    func count() throws -> Int {
        try loadIfNeeded()
        return favorites.count
    }

    func markSnapshotComplete() throws {
        try fileManager.createDirectory(at: rootURL, withIntermediateDirectories: true)
        try Data("full-v2".utf8).write(to: snapshotMarkerURL, options: .atomic)
    }

    func latestSyncCursor() throws -> String? {
        try loadIfNeeded()
        let latest = favorites
            .compactMap { favorite -> (String, Int)? in
                guard let updatedAtISO = favorite.updatedAtISO, !updatedAtISO.isEmpty else { return nil }
                return (updatedAtISO, favorite.id)
            }
            .max {
                if $0.0 != $1.0 { return $0.0 < $1.0 }
                return $0.1 < $1.1
            }
        return latest.map { "\($0.0)|\($0.1)" }
    }

    func hasCompleteFullSnapshot() -> Bool {
        guard let data = try? Data(contentsOf: snapshotMarkerURL),
              let marker = String(data: data, encoding: .utf8) else { return false }
        return marker == "full-v2"
    }

    func removeServerEntries(notIn serverIDs: Set<Int>) throws {
        try loadIfNeeded()
        let removedIDs = Set(favorites
            .filter { $0.updatedAtISO != nil && !serverIDs.contains($0.id) }
            .map(\.id))
        guard !removedIDs.isEmpty else { return }
        favorites.removeAll { removedIDs.contains($0.id) }
        for id in removedIDs {
            try? fileManager.removeItem(at: rootURL.appendingPathComponent(String(id), isDirectory: true))
        }
        try persist()
    }

    func updatedAtISO(for id: Int) throws -> String? {
        try loadIfNeeded()
        return favorites.first(where: { $0.id == id })?.updatedAtISO
    }

    func clear() throws {
        if fileManager.fileExists(atPath: rootURL.path) {
            try fileManager.removeItem(at: rootURL)
        }
        favorites = []
        loaded = true
    }

    func remove(id: Int) throws {
        try loadIfNeeded()
        favorites.removeAll { $0.id == id }
        try? fileManager.removeItem(at: rootURL.appendingPathComponent(String(id), isDirectory: true))
        try persist()
    }

    func save(entry: Entry, images: [Data]) throws {
        try loadIfNeeded()
        try fileManager.createDirectory(at: rootURL, withIntermediateDirectories: true)
        let directory = rootURL.appendingPathComponent(String(entry.id), isDirectory: true)
        try? fileManager.removeItem(at: directory)
        try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
        var fileNames: [String] = []
        for (index, image) in images.enumerated() {
            let fileName = "photo-\(index).jpg"
            try image.write(to: directory.appendingPathComponent(fileName), options: .atomic)
            fileNames.append(fileName)
        }
        let downloaded = DownloadedFavorite(
            id: entry.id,
            entryDate: entry.entryDate,
            rawText: entry.rawText,
            tags: entry.tags.map(\.name),
            tagServerIDs: entry.tags.compactMap(\.id),
            imageFileNames: fileNames,
            photoServerIDs: entry.photos.prefix(fileNames.count).map(\.id),
            coverIndex: entry.photos.firstIndex(where: { $0.id == entry.photos.first?.id }) ?? 0,
            latitude: entry.latitude,
            longitude: entry.longitude,
            locationName: entry.locationName,
            pin: entry.pin,
            deleted: entry.deleted,
            createdAt: entry.createdAt,
            updatedAtISO: entry.updatedAtISO
        )
        favorites.removeAll { $0.id == downloaded.id }
        favorites.append(downloaded)
        try persist()
    }

    /// Applies server metadata without touching local image files when the
    /// server photo set and order are unchanged.
    func saveServerMetadataIfImagesUnchanged(entry: Entry) throws -> Bool {
        try loadIfNeeded()
        guard let index = favorites.firstIndex(where: { $0.id == entry.id }) else { return false }
        let old = favorites[index]
        let serverPhotoIDs = entry.photos.map(\.id)
        guard old.photoServerIDs == serverPhotoIDs,
              old.imageFileNames.count == serverPhotoIDs.count else {
            return false
        }

        favorites[index] = DownloadedFavorite(
            id: entry.id,
            entryDate: entry.entryDate,
            rawText: entry.rawText,
            tags: entry.tags.map(\.name),
            tagServerIDs: entry.tags.compactMap(\.id),
            imageFileNames: old.imageFileNames,
            photoServerIDs: old.photoServerIDs,
            coverIndex: old.coverIndex,
            latitude: entry.latitude,
            longitude: entry.longitude,
            locationName: entry.locationName,
            pin: entry.pin,
            deleted: entry.deleted,
            createdAt: entry.createdAt,
            updatedAtISO: entry.updatedAtISO
        )
        try persist()
        return true
    }

    func applyServerTags(_ tags: [SyncedTag]) throws {
        try loadIfNeeded()
        guard !tags.isEmpty else { return }
        var changed = false
        for tag in tags {
            for index in favorites.indices {
                let favorite = favorites[index]
                guard let tagIndex = favorite.tagServerIDs.firstIndex(of: tag.id),
                      tagIndex < favorite.tags.count,
                      favorite.tags[tagIndex] != tag.name else { continue }
                var names = favorite.tags
                names[tagIndex] = tag.name
                favorites[index] = DownloadedFavorite(
                    id: favorite.id,
                    entryDate: favorite.entryDate,
                    rawText: favorite.rawText,
                    tags: names,
                    tagServerIDs: favorite.tagServerIDs,
                    imageFileNames: favorite.imageFileNames,
                    photoServerIDs: favorite.photoServerIDs,
                    coverIndex: favorite.coverIndex,
                    latitude: favorite.latitude,
                    longitude: favorite.longitude,
                    locationName: favorite.locationName,
                    pin: favorite.pin,
                    deleted: favorite.deleted,
                    createdAt: favorite.createdAt,
                    updatedAtISO: favorite.updatedAtISO
                )
                changed = true
            }
        }
        if changed { try persist() }
    }

    func updateMetadata(id: Int, text: String, date: String, tags: String) throws -> Entry? {
        try loadIfNeeded()
        guard let index = favorites.firstIndex(where: { $0.id == id }) else { return nil }
        var names: [String] = []
        for name in tags.split(separator: ",")
            .map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) })
            .filter({ !$0.isEmpty }) where !names.contains(name) {
            names.append(name)
        }
        let old = favorites[index]
        let existingTagIDs = Dictionary(uniqueKeysWithValues: zip(old.tags, old.tagServerIDs))
        let updated = DownloadedFavorite(
            id: old.id,
            entryDate: date,
            rawText: text,
            tags: names,
            tagServerIDs: names.compactMap { existingTagIDs[$0] },
            imageFileNames: old.imageFileNames,
            photoServerIDs: old.photoServerIDs,
            coverIndex: old.coverIndex,
            latitude: old.latitude,
            longitude: old.longitude,
            locationName: old.locationName,
            pin: old.pin,
            deleted: old.deleted,
            createdAt: old.createdAt,
            updatedAtISO: old.updatedAtISO
        )
        favorites[index] = updated
        try persist()
        return updated.entry
    }

    func markDeleted(id: Int) throws -> Entry? {
        try loadIfNeeded()
        guard let index = favorites.firstIndex(where: { $0.id == id }) else { return nil }
        let old = favorites[index]
        let updated = DownloadedFavorite(
            id: old.id, entryDate: old.entryDate, rawText: old.rawText, tags: old.tags, tagServerIDs: old.tagServerIDs,
            imageFileNames: old.imageFileNames, photoServerIDs: old.photoServerIDs, coverIndex: old.coverIndex,
            latitude: old.latitude, longitude: old.longitude,
            locationName: old.locationName, pin: old.pin, deleted: true,
            createdAt: old.createdAt,
            updatedAtISO: old.updatedAtISO
        )
        favorites[index] = updated
        try persist()
        return updated.entry
    }

    func updatePin(id: Int, pin: Bool) throws -> Entry? {
        try loadIfNeeded()
        guard let index = favorites.firstIndex(where: { $0.id == id }) else { return nil }
        let old = favorites[index]
        let updated = DownloadedFavorite(
            id: old.id, entryDate: old.entryDate, rawText: old.rawText, tags: old.tags,
            tagServerIDs: old.tagServerIDs,
            imageFileNames: old.imageFileNames, photoServerIDs: old.photoServerIDs, coverIndex: old.coverIndex,
            latitude: old.latitude, longitude: old.longitude,
            locationName: old.locationName, pin: pin, deleted: old.deleted,
            createdAt: old.createdAt,
            updatedAtISO: old.updatedAtISO
        )
        favorites[index] = updated
        try persist()
        return updated.entry
    }

    func deletePhoto(entryID: Int, photoID: Int) throws -> Entry? {
        try loadIfNeeded()
        guard let index = favorites.firstIndex(where: { $0.id == entryID }) else { return nil }
        let old = favorites[index]
        guard let photoIndex = old.photoServerIDs.firstIndex(of: photoID) else { return old.entry }
        var files = old.imageFileNames
        var ids = old.photoServerIDs
        files.remove(at: photoIndex)
        ids.remove(at: photoIndex)
        let updated = DownloadedFavorite(id: old.id, entryDate: old.entryDate, rawText: old.rawText, tags: old.tags, tagServerIDs: old.tagServerIDs, imageFileNames: files, photoServerIDs: ids, coverIndex: min(old.coverIndex, max(0, files.count - 1)), latitude: old.latitude, longitude: old.longitude, locationName: old.locationName, pin: old.pin, deleted: old.deleted, createdAt: old.createdAt, updatedAtISO: old.updatedAtISO)
        favorites[index] = updated
        try persist()
        return updated.entry
    }

    func addPhotos(entryID: Int, images: [Data]) throws -> Entry? {
        try loadIfNeeded()
        guard let index = favorites.firstIndex(where: { $0.id == entryID }) else { return nil }
        let old = favorites[index]
        let directory = rootURL.appendingPathComponent(String(entryID), isDirectory: true)
        try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
        var files = old.imageFileNames
        var ids = old.photoServerIDs
        var addedFiles: [String] = []
        for image in images {
            let fileName = "local-photo-\(UUID().uuidString).jpg"
            try image.write(to: directory.appendingPathComponent(fileName), options: .atomic)
            files.append(fileName)
            ids.append(-(ids.count + 1))
            addedFiles.append(fileName)
        }
        let updated = DownloadedFavorite(id: old.id, entryDate: old.entryDate, rawText: old.rawText, tags: old.tags, tagServerIDs: old.tagServerIDs, imageFileNames: files, photoServerIDs: ids, coverIndex: old.coverIndex, latitude: old.latitude, longitude: old.longitude, locationName: old.locationName, pin: old.pin, deleted: old.deleted, createdAt: old.createdAt, updatedAtISO: old.updatedAtISO)
        favorites[index] = updated
        try persist()
        return updated.entry
    }

    func imageData(entryID: Int, fileNames: [String]) throws -> [Data] {
        let directory = rootURL.appendingPathComponent(String(entryID), isDirectory: true)
        return try fileNames.map { try Data(contentsOf: directory.appendingPathComponent($0)) }
    }

    func reconcileAddedPhotos(entryID: Int, serverEntry: Entry, addedFileNames: [String]) throws {
        try loadIfNeeded()
        guard let index = favorites.firstIndex(where: { $0.id == entryID }) else { return }
        let old = favorites[index]
        let oldIDs = Set(old.photoServerIDs)
        let newServerIDs = serverEntry.photos.map(\.id).filter { !oldIDs.contains($0) }
        var localToServer: [Int: Int] = [:]
        for (offset, fileName) in addedFileNames.enumerated() {
            guard let localIndex = old.imageFileNames.firstIndex(of: fileName),
                  offset < newServerIDs.count,
                  localIndex < old.photoServerIDs.count else { continue }
            localToServer[old.photoServerIDs[localIndex]] = newServerIDs[offset]
        }
        let serverIDs = old.photoServerIDs.map { localToServer[$0] ?? $0 }
        favorites[index] = DownloadedFavorite(
            id: old.id,
            entryDate: old.entryDate,
            rawText: old.rawText,
            tags: old.tags,
            tagServerIDs: old.tagServerIDs,
            imageFileNames: old.imageFileNames,
            photoServerIDs: serverIDs,
            coverIndex: old.coverIndex,
            latitude: old.latitude,
            longitude: old.longitude,
            locationName: old.locationName,
            pin: old.pin,
            deleted: old.deleted,
            createdAt: old.createdAt,
            updatedAtISO: serverEntry.updatedAtISO
        )
        try persist()
    }

    func reorderPhotos(entryID: Int, orderedIDs: [Int]) throws -> Entry? {
        try loadIfNeeded()
        guard let index = favorites.firstIndex(where: { $0.id == entryID }) else { return nil }
        let old = favorites[index]
        let pairs = Dictionary(uniqueKeysWithValues: zip(old.photoServerIDs, old.imageFileNames))
        let ids = orderedIDs.filter { pairs[$0] != nil }
        let files = ids.compactMap { pairs[$0] }
        let updated = DownloadedFavorite(id: old.id, entryDate: old.entryDate, rawText: old.rawText, tags: old.tags, tagServerIDs: old.tagServerIDs, imageFileNames: files, photoServerIDs: ids, coverIndex: 0, latitude: old.latitude, longitude: old.longitude, locationName: old.locationName, pin: old.pin, deleted: old.deleted, createdAt: old.createdAt, updatedAtISO: old.updatedAtISO)
        favorites[index] = updated
        try persist()
        return updated.entry
    }

    private func loadIfNeeded() throws {
        guard !loaded else { return }
        loaded = true
        guard fileManager.fileExists(atPath: manifestURL.path) else { return }
        favorites = try JSONDecoder().decode([DownloadedFavorite].self, from: Data(contentsOf: manifestURL))
    }

    private func persist() throws {
        try fileManager.createDirectory(at: rootURL, withIntermediateDirectories: true)
        try JSONEncoder().encode(favorites).write(to: manifestURL, options: .atomic)
    }
}

actor LocalEntryUpdateStore {
    static let shared = LocalEntryUpdateStore()

    private let fileManager = FileManager.default
    private let fileURL: URL
    private var updates: [PendingEntryUpdate] = []
    private var loaded = false

    init() {
        let applicationSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let directory = applicationSupport.appendingPathComponent("LazyLog/Outbox", isDirectory: true)
        fileURL = directory.appendingPathComponent("entry-updates.json")
    }

    func enqueue(serverID: Int, text: String, date: String, tags: String, baseUpdatedAtISO: String?) throws {
        try loadIfNeeded()
        updates.removeAll { $0.serverID == serverID }
        updates.append(PendingEntryUpdate(
            id: UUID(),
            serverID: serverID,
            text: text,
            date: date,
            tags: tags,
            baseUpdatedAtISO: baseUpdatedAtISO,
            createdAt: ISO8601DateFormatter().string(from: Date())
        ))
        try persist()
    }

    func pending() throws -> [PendingEntryUpdate] {
        try loadIfNeeded()
        return updates
    }

    func remove(_ update: PendingEntryUpdate) throws {
        try loadIfNeeded()
        updates.removeAll { $0.id == update.id }
        try persist()
    }

    private func loadIfNeeded() throws {
        guard !loaded else { return }
        loaded = true
        guard fileManager.fileExists(atPath: fileURL.path) else { return }
        updates = try JSONDecoder().decode([PendingEntryUpdate].self, from: Data(contentsOf: fileURL))
    }

    private func persist() throws {
        try fileManager.createDirectory(at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(updates).write(to: fileURL, options: .atomic)
    }
}

actor LocalEntryDeleteStore {
    static let shared = LocalEntryDeleteStore()
    private let fileManager = FileManager.default
    private let fileURL: URL
    private var deletes: [PendingEntryDelete] = []
    private var loaded = false

    init() {
        let applicationSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        fileURL = applicationSupport.appendingPathComponent("LazyLog/Outbox/entry-deletes.json")
    }

    func enqueue(serverID: Int, baseUpdatedAtISO: String?) throws {
        try loadIfNeeded()
        deletes.removeAll { $0.serverID == serverID }
        deletes.append(PendingEntryDelete(id: UUID(), serverID: serverID, baseUpdatedAtISO: baseUpdatedAtISO, createdAt: ISO8601DateFormatter().string(from: Date())))
        try persist()
    }

    func pending() throws -> [PendingEntryDelete] { try loadIfNeeded(); return deletes }

    func remove(_ item: PendingEntryDelete) throws {
        try loadIfNeeded()
        deletes.removeAll { $0.id == item.id }
        try persist()
    }

    private func loadIfNeeded() throws {
        guard !loaded else { return }
        loaded = true
        guard fileManager.fileExists(atPath: fileURL.path) else { return }
        deletes = try JSONDecoder().decode([PendingEntryDelete].self, from: Data(contentsOf: fileURL))
    }

    private func persist() throws {
        try fileManager.createDirectory(at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(deletes).write(to: fileURL, options: .atomic)
    }
}

actor LocalEntryPinStore {
    static let shared = LocalEntryPinStore()
    private let fileManager = FileManager.default
    private let fileURL: URL
    private var pins: [PendingEntryPin] = []
    private var loaded = false

    init() {
        let applicationSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        fileURL = applicationSupport.appendingPathComponent("LazyLog/Outbox/entry-pins.json")
    }

    func enqueue(serverID: Int, pin: Bool, baseUpdatedAtISO: String?) throws {
        try loadIfNeeded()
        pins.removeAll { $0.serverID == serverID }
        pins.append(PendingEntryPin(id: UUID(), serverID: serverID, pin: pin, baseUpdatedAtISO: baseUpdatedAtISO, createdAt: ISO8601DateFormatter().string(from: Date())))
        try persist()
    }

    func pending() throws -> [PendingEntryPin] { try loadIfNeeded(); return pins }

    func remove(_ item: PendingEntryPin) throws {
        try loadIfNeeded()
        pins.removeAll { $0.id == item.id }
        try persist()
    }

    private func loadIfNeeded() throws {
        guard !loaded else { return }
        loaded = true
        guard fileManager.fileExists(atPath: fileURL.path) else { return }
        pins = try JSONDecoder().decode([PendingEntryPin].self, from: Data(contentsOf: fileURL))
    }

    private func persist() throws {
        try fileManager.createDirectory(at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(pins).write(to: fileURL, options: .atomic)
    }
}

actor LocalPhotoOperationStore {
    static let shared = LocalPhotoOperationStore()
    private let fileManager = FileManager.default
    private let fileURL: URL
    private var operations: [PendingPhotoOperation] = []
    private var loaded = false

    init() {
        let applicationSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        fileURL = applicationSupport.appendingPathComponent("LazyLog/Outbox/photo-operations.json")
    }

    func enqueue(entryID: Int, operation: String, photoID: Int? = nil, orderedPhotoIDs: [Int]? = nil, imageFileNames: [String]? = nil, baseUpdatedAtISO: String? = nil) throws {
        try loadIfNeeded()
        operations.removeAll { existing in
            existing.entryID == entryID && existing.operation == operation
        }
        operations.append(PendingPhotoOperation(id: UUID(), entryID: entryID, operation: operation, photoID: photoID, orderedPhotoIDs: orderedPhotoIDs, imageFileNames: imageFileNames, baseUpdatedAtISO: baseUpdatedAtISO, createdAt: ISO8601DateFormatter().string(from: Date())))
        try persist()
    }

    func pending() throws -> [PendingPhotoOperation] { try loadIfNeeded(); return operations }
    func remove(_ operation: PendingPhotoOperation) throws { try loadIfNeeded(); operations.removeAll { $0.id == operation.id }; try persist() }
    func removeAll(entryID: Int) throws { try loadIfNeeded(); operations.removeAll { $0.entryID == entryID }; try persist() }
    private func loadIfNeeded() throws { guard !loaded else { return }; loaded = true; guard fileManager.fileExists(atPath: fileURL.path) else { return }; operations = try JSONDecoder().decode([PendingPhotoOperation].self, from: Data(contentsOf: fileURL)) }
    private func persist() throws { try fileManager.createDirectory(at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true); try JSONEncoder().encode(operations).write(to: fileURL, options: .atomic) }
}

actor LocalJournalPresetStore {
    static let shared = LocalJournalPresetStore()

    private let key = "lazylog.local.journal-presets"

    func list() -> [SavedJournal] {
        guard let data = UserDefaults.standard.data(forKey: key),
              let journals = try? JSONDecoder().decode([SavedJournal].self, from: data) else {
            return []
        }
        return journals
    }

    func save(_ journals: [SavedJournal]) throws {
        let data = try JSONEncoder().encode(journals)
        UserDefaults.standard.set(data, forKey: key)
    }
}

actor LocalSyncStateStore {
    static let shared = LocalSyncStateStore()
    private let key = "lazylog.local.entry-sync-cursor"

    func cursor() -> String {
        UserDefaults.standard.string(forKey: key) ?? ""
    }

    func save(cursor: String) {
        UserDefaults.standard.set(cursor, forKey: key)
    }
}

@MainActor
private func entryCreationDate(_ value: String?) -> Date {
    guard let value, !value.isEmpty else { return .distantPast }

    let isoFormatter = ISO8601DateFormatter()
    if let date = isoFormatter.date(from: value) {
        return date
    }

    let serverFormatter = DateFormatter()
    serverFormatter.calendar = Calendar(identifier: .gregorian)
    serverFormatter.locale = Locale(identifier: "en_US_POSIX")
    serverFormatter.timeZone = TimeZone(secondsFromGMT: 0)
    serverFormatter.dateFormat = "yyyy-MM-dd HH:mm:ss"
    return serverFormatter.date(from: value) ?? .distantPast
}

@MainActor
final class EntryRepository {
    let connectivity: ConnectivityService
    private let client = LazyLogAPI()
    private let localStore = LocalPendingStore.shared
    private let favoriteStore = DownloadedFavoriteStore.shared
    private let journalStore = LocalJournalPresetStore.shared
    private let syncStateStore = LocalSyncStateStore.shared
    private let updateStore = LocalEntryUpdateStore.shared
    private let deleteStore = LocalEntryDeleteStore.shared
    private let pinStore = LocalEntryPinStore.shared
    private let photoStore = LocalPhotoOperationStore.shared

    init(connectivity: ConnectivityService) {
        self.connectivity = connectivity
    }

    func fetch(tag: String? = nil, pin: Bool? = nil, limit: Int = 20, offset: Int = 0) async throws -> EntriesResponse {
        return try await fetchLocal(tag: tag, pin: pin, limit: limit, offset: offset)
    }

    func fetchLocal(tag: String? = nil, pin: Bool? = nil, limit: Int = 20, offset: Int = 0) async throws -> EntriesResponse {
        let localEntries = try await localStore.list(tag: tag)
        let favoriteEntries = try await favoriteStore.list(tag: tag)
        let combined = (localEntries + favoriteEntries)
            .filter { pin != true || $0.pin }
            .sorted {
            if $0.entryDate != $1.entryDate { return $0.entryDate > $1.entryDate }
            if $0.createdAt != $1.createdAt { return entryCreationDate($0.createdAt) > entryCreationDate($1.createdAt) }
            return $0.id > $1.id
        }
        let page = Array(combined.dropFirst(offset).prefix(limit))
        return EntriesResponse(entries: page, total: combined.count)
    }

    func suggestions(for query: String) async throws -> [String] {
        let normalizedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let tags = try await localStore.allTags() + (try await favoriteStore.allTags())
        return Array(Set(tags)).sorted().filter { normalizedQuery.isEmpty || $0.lowercased().contains(normalizedQuery) }
    }

    func tagSuggestions(for query: String) async throws -> [TagSuggestion] {
        do {
            return try await client.listTagSuggestions(query: query)
        } catch {
            let names = try await suggestions(for: query)
            return names.enumerated().map { TagSuggestion(id: $0.offset, name: $0.element, pin: false, entryCount: 0) }
        }
    }

    func setTagPinned(id: Int, pin: Bool) async throws -> TagSuggestion {
        try await client.setTagPinned(id: id, pin: pin)
    }

    func localJournals() async -> [SavedJournal] {
        await journalStore.list()
    }

    func localJournalEntries(filter: [String: String]) async throws -> [Entry] {
        let localEntries = try await localStore.list(filter: filter)
        let favoriteEntries = try await favoriteStore.list(filter: filter)
        return (localEntries + favoriteEntries).sorted {
            if $0.entryDate != $1.entryDate { return $0.entryDate < $1.entryDate }
            if $0.createdAt != $1.createdAt { return entryCreationDate($0.createdAt) < entryCreationDate($1.createdAt) }
            return $0.id < $1.id
        }
    }

    /// Refreshes the complete server catalog into the local cache. This is a
    /// read-only server operation. Existing entries are compared by
    /// updated_at_iso so unchanged images are not downloaded again.
    func syncAllEntries() async throws {
        NotificationCenter.default.post(
            name: .localSyncStarted,
            object: nil,
            userInfo: ["initial": true]
        )
        var offset = 0
        let pageSize = 100
        var serverEntryIDs = Set<Int>()
        var processedEntries = 0
        var totalEntries = 0
        var latestCursor = ""
        while true {
            let page = try await client.listEntries(limit: pageSize, offset: offset)
            totalEntries = page.total
            for summary in page.entries {
                serverEntryIDs.insert(summary.id)
                let summaryCursor = "\(summary.updatedAtISO ?? "")|\(summary.id)"
                if summaryCursor > latestCursor { latestCursor = summaryCursor }
                if try await favoriteStore.updatedAtISO(for: summary.id) == summary.updatedAtISO {
                    processedEntries += 1
                    NotificationCenter.default.post(
                        name: .localSyncProgress,
                        object: nil,
                        userInfo: ["completed": processedEntries, "total": totalEntries]
                    )
                    continue
                }
                let entry = try await client.getEntry(id: summary.id)
                var images: [Data] = []
                for photo in entry.photos {
                    if let image = try await client.imageData(path: photo.filePath) {
                        images.append(image)
                    }
                }
                try await favoriteStore.save(entry: entry, images: images)
                processedEntries += 1
                NotificationCenter.default.post(
                    name: .localSyncProgress,
                    object: nil,
                    userInfo: ["completed": processedEntries, "total": totalEntries]
                )
            }
            offset += page.entries.count
            if page.entries.isEmpty || offset >= page.total { break }
        }
        try await favoriteStore.removeServerEntries(notIn: serverEntryIDs)
        try await favoriteStore.markSnapshotComplete()
        let journals = try await client.listSavedJournals()
        try await journalStore.save(journals)
        await syncStateStore.save(cursor: latestCursor)
        NotificationCenter.default.post(name: .localSyncFinished, object: nil)
        NotificationCenter.default.post(name: .localEntriesDidChange, object: nil)
    }

    func syncIncremental() async throws {
        var cursor = await syncStateStore.cursor()
        var isInitialSync = cursor.isEmpty
        if cursor.isEmpty, await favoriteStore.hasCompleteFullSnapshot() {
            do {
                if let recoveredCursor = try await favoriteStore.latestSyncCursor(), !recoveredCursor.isEmpty {
                    cursor = recoveredCursor
                    await syncStateStore.save(cursor: recoveredCursor)
                    isInitialSync = false
                }
            } catch {
                // A missing or unreadable local cursor falls back to a full initial sync.
            }
        }
        NotificationCenter.default.post(
            name: .localSyncStarted,
            object: nil,
            userInfo: ["initial": isInitialSync]
        )
        var processedEntries = 0
        while true {
            let response = try await client.syncEntries(cursor: cursor)
            try await favoriteStore.applyServerTags(response.tags)
            for entry in response.entries {
                if entry.deleted {
                    try await favoriteStore.remove(id: entry.id)
                    processedEntries += 1
                    NotificationCenter.default.post(
                        name: .localSyncProgress,
                        object: nil,
                        userInfo: ["completed": processedEntries, "total": 0]
                    )
                    continue
                }
                if try await favoriteStore.saveServerMetadataIfImagesUnchanged(entry: entry) {
                    processedEntries += 1
                    NotificationCenter.default.post(
                        name: .localSyncProgress,
                        object: nil,
                        userInfo: ["completed": processedEntries, "total": 0]
                    )
                    continue
                }
                var images: [Data] = []
                for photo in entry.photos {
                    if let image = try await client.imageData(path: photo.filePath) {
                        images.append(image)
                    }
                }
                try await favoriteStore.save(entry: entry, images: images)
                processedEntries += 1
                NotificationCenter.default.post(
                    name: .localSyncProgress,
                    object: nil,
                    userInfo: ["completed": processedEntries, "total": 0]
                )
            }
            let previousCursor = cursor
            cursor = response.nextCursor
            // Persist each completed page so an interrupted initial sync resumes
            // from this page instead of starting over.
            await syncStateStore.save(cursor: cursor)
            if response.hasMore && cursor == previousCursor {
                throw LazyLogError.server("Sync cursor did not advance.")
            }
            if !response.hasMore { break }
        }
        try await journalStore.save(client.listSavedJournals())
        if isInitialSync {
            try await favoriteStore.markSnapshotComplete()
        }
        NotificationCenter.default.post(name: .localSyncFinished, object: nil)
        NotificationCenter.default.post(name: .localEntriesDidChange, object: nil)
    }

    func hasCompleteFullSnapshot() async -> Bool {
        await favoriteStore.hasCompleteFullSnapshot()
    }

    func save(rawText: String, entryDate: String, tags: String, images: [Data] = [], location: EntryLocation? = nil) async throws -> PendingEntry {
        try await localStore.save(
            rawText: rawText,
            entryDate: entryDate,
            tags: tags.split(separator: ",").map { String($0) },
            images: images,
            location: location
        )
    }

    func pendingEntries() async throws -> [PendingEntry] {
        try await localStore.pending()
    }

    func updateEntryLocally(_ entry: Entry, text: String, date: String, tags: String) async throws -> Entry {
        guard let updated = try await favoriteStore.updateMetadata(id: entry.id, text: text, date: date, tags: tags) else {
            throw LazyLogError.server("The Entry is not available in local storage.")
        }
        try await updateStore.enqueue(serverID: entry.id, text: text, date: date, tags: tags, baseUpdatedAtISO: entry.updatedAtISO)
        return updated
    }

    func deleteEntryLocally(_ entry: Entry) async throws {
        guard try await favoriteStore.markDeleted(id: entry.id) != nil else {
            throw LazyLogError.server("The Entry is not available in local storage.")
        }
        try await deleteStore.enqueue(serverID: entry.id, baseUpdatedAtISO: entry.updatedAtISO)
    }

    func togglePinLocally(_ entry: Entry) async throws -> Entry {
        let pin = !entry.pin
        guard let updated = try await favoriteStore.updatePin(id: entry.id, pin: pin) else {
            throw LazyLogError.server("The Entry is not available in local storage.")
        }
        try await pinStore.enqueue(serverID: entry.id, pin: pin, baseUpdatedAtISO: entry.updatedAtISO)
        return updated
    }

    func deletePhotoLocally(_ entry: Entry, photo: Photo) async throws -> Entry {
        let updated = try await favoriteStore.deletePhoto(entryID: entry.id, photoID: photo.id)
        guard let updated else { throw LazyLogError.server("The Entry is not available in local storage.") }
        let baseUpdatedAtISO = (try await favoriteStore.entry(id: entry.id))?.updatedAtISO ?? entry.updatedAtISO
        try await photoStore.enqueue(entryID: entry.id, operation: "delete", photoID: photo.id, baseUpdatedAtISO: baseUpdatedAtISO)
        return updated
    }

    func reorderPhotosLocally(_ entry: Entry, orderedIDs: [Int]) async throws -> Entry {
        let updated = try await favoriteStore.reorderPhotos(entryID: entry.id, orderedIDs: orderedIDs)
        guard let updated else { throw LazyLogError.server("The Entry is not available in local storage.") }
        let baseUpdatedAtISO = (try await favoriteStore.entry(id: entry.id))?.updatedAtISO ?? entry.updatedAtISO
        try await photoStore.enqueue(entryID: entry.id, operation: "reorder", orderedPhotoIDs: orderedIDs, baseUpdatedAtISO: baseUpdatedAtISO)
        return updated
    }

    func addPhotosLocally(_ entry: Entry, images: [Data]) async throws -> Entry {
        guard let updated = try await favoriteStore.addPhotos(entryID: entry.id, images: images) else {
            throw LazyLogError.server("The Entry is not available in local storage.")
        }
        let names = updated.photos.suffix(images.count).compactMap { photo in
            photo.filePath.split(separator: "/").last.map(String.init)
        }.filter { $0.hasPrefix("local-photo-") }
        let baseUpdatedAtISO = (try await favoriteStore.entry(id: entry.id))?.updatedAtISO ?? entry.updatedAtISO
        try await photoStore.enqueue(entryID: entry.id, operation: "add", imageFileNames: names, baseUpdatedAtISO: baseUpdatedAtISO)
        return updated
    }

}

@MainActor
final class SyncService: ObservableObject {
    @Published private(set) var isSyncing = false
    @Published private(set) var pendingCount = 0
    @Published private(set) var lastError: String?

    private let connectivity: ConnectivityService
    private let repository: EntryRepository
    private let localStore = LocalPendingStore.shared
    private let updateStore = LocalEntryUpdateStore.shared
    private let deleteStore = LocalEntryDeleteStore.shared
    private let pinStore = LocalEntryPinStore.shared
    private let photoStore = LocalPhotoOperationStore.shared
    private let favoriteStore = DownloadedFavoriteStore.shared
    private let client = LazyLogAPI()
    private var syncRequested = false

    init(connectivity: ConnectivityService, repository: EntryRepository) {
        self.connectivity = connectivity
        self.repository = repository
    }

    func sync() async {
        guard !isSyncing else {
            syncRequested = true
            return
        }
        isSyncing = true
        lastError = nil
        defer {
            isSyncing = false
            if syncRequested {
                syncRequested = false
                Task { @MainActor [weak self] in await self?.sync() }
            }
        }

        // Do not enter the full sync pipeline when the server is asleep or
        // unreachable. The health check has a short timeout and leaves all
        // local data and pending operations intact for the next retry.
        guard await connectivity.checkNow(timeout: 10) else { return }

        guard let pending = try? await localStore.pending() else { return }
        pendingCount = pending.count
        for item in pending {
            do {
                let images = try await localStore.images(for: item)
                let uploaded = try await client.createEntry(
                    text: item.rawText,
                    date: item.entryDate,
                    tags: item.tags.joined(separator: ", "),
                    clientUUID: item.id.uuidString,
                    images: images,
                    location: item.latitude.flatMap { latitude in
                        item.longitude.map { longitude in EntryLocation(latitude: latitude, longitude: longitude, locationName: item.locationName) }
                    }
                )
                try await DownloadedFavoriteStore.shared.save(entry: uploaded, images: images)
                try await localStore.remove(item)
                pendingCount = max(0, pendingCount - 1)
            } catch {
                lastError = error.localizedDescription
                if error is LazyLogError { continue }
                break
            }
        }

        guard let updates = try? await updateStore.pending() else { return }
        for update in updates {
            do {
                let current = try await client.getEntry(id: update.serverID)
                guard let base = update.baseUpdatedAtISO,
                      current.updatedAtISO == base else {
                    // Server changed after the local edit began: server wins.
                    try await updateStore.remove(update)
                    continue
                }
                _ = try await client.updateEntry(current, text: update.text, date: update.date, tags: update.tags)
                try await updateStore.remove(update)
            } catch {
                lastError = error.localizedDescription
                break
            }
        }

        guard let deletes = try? await deleteStore.pending() else { return }
        for item in deletes {
            do {
                let current = try await client.getEntry(id: item.serverID)
                guard let base = item.baseUpdatedAtISO,
                      current.updatedAtISO == base else {
                    try await deleteStore.remove(item)
                    continue
                }
                try await client.deleteEntry(current)
                try await deleteStore.remove(item)
            } catch {
                lastError = error.localizedDescription
                break
            }
        }

        guard let pins = try? await pinStore.pending() else { return }
        for item in pins {
            do {
                let current = try await client.getEntry(id: item.serverID)
                guard let base = item.baseUpdatedAtISO,
                      current.updatedAtISO == base else {
                    try await pinStore.remove(item)
                    continue
                }
                if current.pin != item.pin { _ = try await client.togglePin(for: current) }
                try await pinStore.remove(item)
            } catch {
                lastError = error.localizedDescription
                break
            }
        }

        guard let photoOperations = try? await photoStore.pending() else { return }
        var processedPhotoEntries = Set<Int>()
        for operation in photoOperations {
            guard !processedPhotoEntries.contains(operation.entryID) else { continue }
            processedPhotoEntries.insert(operation.entryID)
            let entryOperations = photoOperations.filter { $0.entryID == operation.entryID }
            do {
                var current = try await client.getEntry(id: operation.entryID)
                guard let base = entryOperations.compactMap(\.baseUpdatedAtISO).first,
                      current.updatedAtISO == base else {
                    // Any image operation for this entry conflicts as a group.
                    try await photoStore.removeAll(entryID: operation.entryID)
                    continue
                }
                for pendingOperation in entryOperations {
                    switch pendingOperation.operation {
                    case "add":
                        if let names = pendingOperation.imageFileNames {
                            let images = try await favoriteStore.imageData(entryID: operation.entryID, fileNames: names)
                            let uploaded = try await client.addPhotos(to: current, images: images)
                            try await favoriteStore.reconcileAddedPhotos(entryID: operation.entryID, serverEntry: uploaded, addedFileNames: names)
                            current = uploaded
                        }
                    case "delete":
                        if let photoID = pendingOperation.photoID {
                            current = try await client.deletePhoto(from: current, photo: Photo(id: photoID, filePath: "", thumbnailPath: nil))
                        }
                    case "reorder":
                        let requestedIDs = pendingOperation.orderedPhotoIDs ?? []
                        let serverIDs = Set(current.photos.map(\.id))
                        let ids: [Int]
                        if !requestedIDs.isEmpty && requestedIDs.allSatisfy({ serverIDs.contains($0) }) {
                            ids = requestedIDs
                        } else {
                            // A reorder recorded before a local photo upload may
                            // contain temporary negative IDs. The local store has
                            // the corresponding server IDs after reconciliation.
                            ids = try await favoriteStore.entry(id: operation.entryID)?.photos.map(\.id)
                                ?? requestedIDs
                        }
                        current = try await client.reorderPhotos(for: current, orderedPhotoIDs: ids)
                    default:
                        break
                    }
                    try await photoStore.remove(pendingOperation)
                }
            } catch {
                lastError = error.localizedDescription
                break
            }
        }

        do {
            try await repository.syncIncremental()
        } catch {
            lastError = error.localizedDescription
        }
        if let lastError {
            NotificationCenter.default.post(
                name: .localSyncFailed,
                object: nil,
                userInfo: ["error": lastError]
            )
        }
    }
}

@MainActor
final class ConnectivityService: ObservableObject {
    @Published private(set) var isOnline = false
    @Published private(set) var hasDeterminedPath = false
    @Published private(set) var isChecking = false

    private let monitor = NWPathMonitor()
    private let monitorQueue = DispatchQueue(label: "LazyLog.connectivity")
    private var retryTask: Task<Void, Never>?
    private var pathUpdateTask: Task<Void, Never>?
    private var networkPathSatisfied = false

    init() {
        monitor.pathUpdateHandler = { [weak self] path in
            Task { @MainActor [weak self] in
                guard let self else { return }
                self.pathUpdateTask?.cancel()
                let satisfied = path.status == .satisfied
                self.pathUpdateTask = Task { @MainActor [weak self] in
                    try? await Task.sleep(for: .milliseconds(500))
                    guard !Task.isCancelled, let self else { return }
                    // Ignore short-lived interface transitions so content does
                    // not alternate between local and server results.
                    self.hasDeterminedPath = true
                    self.networkPathSatisfied = satisfied
                    self.isOnline = satisfied
                }
            }
        }
        monitor.start(queue: monitorQueue)
        networkPathSatisfied = monitor.currentPath.status == .satisfied
        isOnline = networkPathSatisfied
        NotificationCenter.default.addObserver(
            forName: UIApplication.willEnterForegroundNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in _ = await self?.checkNow() }
        }
    }

    deinit {
        monitor.cancel()
        retryTask?.cancel()
        pathUpdateTask?.cancel()
    }

    func checkNow(timeout: TimeInterval = 3) async -> Bool {
        guard !isChecking else { return isOnline }
        isChecking = true
        defer { isChecking = false }
        do {
            try await LazyLogAPI().checkHealth(timeout: timeout)
            isOnline = true
            retryTask?.cancel()
            return true
        } catch {
            // LazyLog defines Online as server reachable, not merely a usable
            // network interface.
            isOnline = false
            scheduleRetry()
            return false
        }
    }

    private func scheduleRetry() {
        guard retryTask == nil else { return }
        retryTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(10))
            guard !Task.isCancelled else { return }
            self?.retryTask = nil
            _ = await self?.checkNow()
        }
    }
}
