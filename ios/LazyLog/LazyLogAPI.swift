import Foundation

struct EntrySyncResponse: Codable {
    let entries: [Entry]
    let tags: [SyncedTag]
    let nextCursor: String
    let hasMore: Bool

    enum CodingKeys: String, CodingKey {
        case entries
        case tags
        case nextCursor = "next_cursor"
        case hasMore = "has_more"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        entries = try container.decodeIfPresent([Entry].self, forKey: .entries) ?? []
        tags = try container.decodeIfPresent([SyncedTag].self, forKey: .tags) ?? []
        nextCursor = try container.decodeIfPresent(String.self, forKey: .nextCursor) ?? ""
        hasMore = try container.decodeIfPresent(Bool.self, forKey: .hasMore) ?? false
    }
}

struct SyncedTag: Codable {
    let id: Int
    let name: String
    let createdAt: String
    let updatedAtISO: String
    let pin: Bool

    enum CodingKeys: String, CodingKey {
        case id, name
        case createdAt = "created_at"
        case updatedAtISO = "updated_at_iso"
        case pin
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        name = try container.decode(String.self, forKey: .name)
        createdAt = try container.decodeIfPresent(String.self, forKey: .createdAt) ?? ""
        updatedAtISO = try container.decodeIfPresent(String.self, forKey: .updatedAtISO) ?? ""
        pin = try container.decodeIfPresent(Bool.self, forKey: .pin) ?? false
    }
}

struct TagSuggestion: Codable, Hashable {
    let id: Int
    let name: String
    let pin: Bool
    let entryCount: Int

    enum CodingKeys: String, CodingKey {
        case id, name, pin
        case entryCount = "entry_count"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(Int.self, forKey: .id)
        name = try container.decode(String.self, forKey: .name)
        pin = try container.decodeIfPresent(Bool.self, forKey: .pin) ?? false
        entryCount = try container.decodeIfPresent(Int.self, forKey: .entryCount) ?? 0
    }

    init(id: Int, name: String, pin: Bool, entryCount: Int) {
        self.id = id
        self.name = name
        self.pin = pin
        self.entryCount = entryCount
    }
}

struct LazyLogAPI {
    nonisolated private static let requestTimeout: TimeInterval = 20
    nonisolated private static let listRequestTimeout: TimeInterval = 2
    nonisolated private static let serverURL: URL = {
        let value = Bundle.main.object(forInfoDictionaryKey: "LAZYLOG_SERVER_URL") as? String
            ?? bundledLocalServerURL()
        guard let value, let url = URL(string: value), !value.isEmpty else {
            preconditionFailure("LAZYLOG_SERVER_URL is missing from the local iOS configuration.")
        }
        return url
    }()

    private static func bundledLocalServerURL() -> String? {
        guard let fileURL = Bundle.main.url(forResource: "Local", withExtension: "xcconfig"),
              let contents = try? String(contentsOf: fileURL, encoding: .utf8),
              let line = contents.split(whereSeparator: \.isNewline).first(where: { $0.contains("LAZYLOG_SERVER_URL") }) else {
            return nil
        }
        return line
            .split(separator: "=", maxSplits: 1)
            .last?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "$(LAZYLOG_URL_SLASH)", with: "/")
            .trimmingCharacters(in: CharacterSet(charactersIn: "\""))
    }
    private let baseURL = serverURL.appendingPathComponent("api")

    private func data(from url: URL, timeout: TimeInterval = Self.requestTimeout) async throws -> (Data, URLResponse) {
        var request = URLRequest(url: url)
        request.timeoutInterval = timeout
        return try await URLSession.shared.data(for: request)
    }

    func checkHealth(timeout: TimeInterval = 3) async throws {
        let (_, response) = try await data(from: Self.serverURL.appendingPathComponent("health"), timeout: timeout)
        guard let httpResponse = response as? HTTPURLResponse,
              (200..<300).contains(httpResponse.statusCode) else {
            throw LazyLogError.invalidResponse
        }
    }

    static func imageURL(path: String?) -> URL? {
        guard let path, !path.isEmpty else { return nil }
        if let localURL = LocalPendingStore.localImageURL(path) { return localURL }
        return serverURL.appendingPathComponent(path.trimmingCharacters(in: CharacterSet(charactersIn: "/")))
    }

    func imageData(path: String) async throws -> Data? {
        guard let url = Self.imageURL(path: path) else { return nil }
        let (data, response) = try await data(from: url)
        try validate(response: response, data: data)
        return data
    }

    func listEntries(limit: Int = 20, offset: Int = 0, tag: String? = nil, pin: Bool? = nil) async throws -> EntriesResponse {
        var components = URLComponents(
            url: baseURL.appendingPathComponent("entries"),
            resolvingAgainstBaseURL: false
        )!
        var queryItems = [
            URLQueryItem(name: "limit", value: String(limit)),
            URLQueryItem(name: "offset", value: String(offset)),
        ]
        if let tag = tag?.trimmingCharacters(in: .whitespacesAndNewlines), !tag.isEmpty {
            queryItems.append(URLQueryItem(name: "tag", value: tag))
        }
        if let pin {
            queryItems.append(URLQueryItem(name: "pin", value: pin ? "1" : "0"))
        }
        components.queryItems = queryItems
        let (data, response) = try await data(from: components.url!, timeout: Self.listRequestTimeout)
        try validate(response: response, data: data)
        return try JSONDecoder().decode(EntriesResponse.self, from: data)
    }

    func listEntries(
        limit: Int = 100,
        offset: Int = 0,
        filter: [String: String]
    ) async throws -> EntriesResponse {
        var components = URLComponents(
            url: baseURL.appendingPathComponent("entries"),
            resolvingAgainstBaseURL: false
        )!
        var queryItems = [
            URLQueryItem(name: "limit", value: String(limit)),
            URLQueryItem(name: "offset", value: String(offset)),
        ]
        for key in ["id", "tag", "tag_id", "description", "trash", "start_date", "end_date", "month_day", "date", "month", "pin", "untagged"] {
            if let value = filter[key], !value.isEmpty {
                queryItems.append(URLQueryItem(name: key, value: value))
            }
        }
        components.queryItems = queryItems
        let (data, response) = try await data(from: components.url!, timeout: Self.listRequestTimeout)
        try validate(response: response, data: data)
        return try JSONDecoder().decode(EntriesResponse.self, from: data)
    }

    func syncEntries(cursor: String, limit: Int = 100) async throws -> EntrySyncResponse {
        var components = URLComponents(url: baseURL.appendingPathComponent("sync"), resolvingAgainstBaseURL: false)!
        components.queryItems = [
            URLQueryItem(name: "cursor", value: cursor),
            URLQueryItem(name: "limit", value: String(limit)),
        ]
        let (data, response) = try await data(from: components.url!, timeout: Self.requestTimeout)
        try validate(response: response, data: data)
        return try JSONDecoder().decode(EntrySyncResponse.self, from: data)
    }

    func listSavedJournals() async throws -> [SavedJournal] {
        let (data, response) = try await data(from: baseURL.appendingPathComponent("saved-journals"))
        try validate(response: response, data: data)
        return try JSONDecoder().decode(SavedJournalsResponse.self, from: data).savedJournals
    }

    func listTags(query: String) async throws -> [String] {
        var components = URLComponents(url: baseURL.appendingPathComponent("tags"), resolvingAgainstBaseURL: false)!
        components.queryItems = [
            URLQueryItem(name: "search", value: query),
            URLQueryItem(name: "limit", value: "100"),
        ]
        let (data, response) = try await data(from: components.url!, timeout: Self.listRequestTimeout)
        try validate(response: response, data: data)
        return try JSONDecoder().decode(TagsResponse.self, from: data).tags
    }

    func listTagSuggestions(query: String) async throws -> [TagSuggestion] {
        var components = URLComponents(url: baseURL.appendingPathComponent("tags"), resolvingAgainstBaseURL: false)!
        components.queryItems = [
            URLQueryItem(name: "include_ids", value: "1"),
            URLQueryItem(name: "search", value: query),
            URLQueryItem(name: "limit", value: "100"),
        ]
        let (data, response) = try await data(from: components.url!, timeout: Self.listRequestTimeout)
        try validate(response: response, data: data)
        return try JSONDecoder().decode(TagSuggestionsResponse.self, from: data).tags
    }

    func setTagPinned(id: Int, pin: Bool) async throws -> TagSuggestion {
        var request = URLRequest(url: baseURL.appendingPathComponent("tags/\(id)/pin"))
        request.httpMethod = "PATCH"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["pin": pin])
        request.timeoutInterval = Self.listRequestTimeout
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)
        struct Response: Codable { let tag: TagSuggestion }
        return try JSONDecoder().decode(Response.self, from: data).tag
    }

    func createEntry(text: String, date: String, tags: String, clientUUID: String? = nil, images: [Data] = [], location: EntryLocation? = nil) async throws -> Entry {
        var request = URLRequest(url: baseURL.appendingPathComponent("entry"))
        request.httpMethod = "POST"
        let boundary = "Boundary-\(UUID().uuidString)"
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        var fields = [
            "raw_text": text,
            "entry_date": date,
            "tags": tags,
        ]
        if let clientUUID { fields["client_uuid"] = clientUUID }
        if let location {
            fields["latitude"] = String(location.latitude)
            fields["longitude"] = String(location.longitude)
            fields["location_name"] = location.locationName ?? ""
        }
        request.httpBody = multipartBody(boundary: boundary, fields: fields, images: images)

        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)

        guard let id = try? JSONDecoder().decode(CreateEntryResponse.self, from: data).id else {
            throw LazyLogError.invalidResponse
        }
        return try await getEntry(id: id)
    }

    func addPhotos(to entry: Entry, images: [Data]) async throws -> Entry {
        var request = URLRequest(url: baseURL.appendingPathComponent("entries/\(entry.id)"))
        request.httpMethod = "PUT"
        let boundary = "Boundary-\(UUID().uuidString)"
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = multipartBody(boundary: boundary, fields: [
            "raw_text": entry.rawText,
            "entry_date": entry.entryDate,
            "tags": entry.tags.map(\.name).joined(separator: ", "),
        ], images: images)

        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)
        return try await getEntry(id: entry.id)
    }

    func updateEntry(_ entry: Entry, text: String, date: String, tags: String) async throws -> Entry {
        var request = URLRequest(url: baseURL.appendingPathComponent("entries/\(entry.id)"))
        request.httpMethod = "PUT"
        let boundary = "Boundary-\(UUID().uuidString)"
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = multipartBody(boundary: boundary, fields: [
            "raw_text": text,
            "entry_date": date,
            "tags": tags,
        ])

        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)
        return try await getEntry(id: entry.id)
    }

    func deleteEntry(_ entry: Entry) async throws {
        var request = URLRequest(url: baseURL.appendingPathComponent("entries/\(entry.id)"))
        request.httpMethod = "DELETE"
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)
    }

    func togglePin(for entry: Entry) async throws -> Bool {
        var request = URLRequest(url: baseURL.appendingPathComponent("entries/\(entry.id)/pin"))
        request.httpMethod = "PATCH"
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)
        return try JSONDecoder().decode(TogglePinResponse.self, from: data).pin
    }

    func setCover(for entry: Entry, photo: Photo) async throws -> Entry {
        var request = URLRequest(url: baseURL.appendingPathComponent("entries/\(entry.id)/media-order"))
        request.httpMethod = "PATCH"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let orderedIds = [photo.id] + entry.photos.filter { $0.id != photo.id }.map(\.id)
        request.httpBody = try JSONEncoder().encode(["ordered_media_ids": orderedIds])

        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)
        return try await getEntry(id: entry.id)
    }

    func reorderPhotos(for entry: Entry, orderedPhotoIDs: [Int]) async throws -> Entry {
        var request = URLRequest(url: baseURL.appendingPathComponent("entries/\(entry.id)/media-order"))
        request.httpMethod = "PATCH"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(["ordered_media_ids": orderedPhotoIDs])
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)
        return try await getEntry(id: entry.id)
    }

    func deletePhoto(from entry: Entry, photo: Photo) async throws -> Entry {
        var request = URLRequest(url: baseURL.appendingPathComponent("entries/\(entry.id)/media/\(photo.id)"))
        request.httpMethod = "DELETE"
        let (data, response) = try await URLSession.shared.data(for: request)
        try validate(response: response, data: data)
        return try await getEntry(id: entry.id)
    }

    func getEntry(id: Int) async throws -> Entry {
        let (data, response) = try await data(from: baseURL.appendingPathComponent("entries/\(id)"))
        try validate(response: response, data: data)
        return try JSONDecoder().decode(EntryResponse.self, from: data).entry
    }


    private func multipartBody(boundary: String, fields: [String: String], images: [Data] = []) -> Data {
        var body = Data()
        for (name, value) in fields {
            body.append(Data("--\(boundary)\r\n".utf8))
            body.append(Data("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n".utf8))
            body.append(Data("\(value)\r\n".utf8))
        }
        for (index, image) in images.enumerated() {
            body.append(Data("--\(boundary)\r\n".utf8))
            body.append(Data("Content-Disposition: form-data; name=\"photos\"; filename=\"photo-\(index).jpg\"\r\n".utf8))
            body.append(Data("Content-Type: image/jpeg\r\n\r\n".utf8))
            body.append(image)
            body.append(Data("\r\n".utf8))
        }
        body.append(Data("--\(boundary)--\r\n".utf8))
        return body
    }

    private func validate(response: URLResponse, data: Data) throws {
        guard let httpResponse = response as? HTTPURLResponse else {
            throw LazyLogError.invalidResponse
        }
        guard (200..<300).contains(httpResponse.statusCode) else {
            let message = String(data: data, encoding: .utf8) ?? "Request failed."
            throw LazyLogError.server(message)
        }
    }
}
private struct CreateEntryResponse: Codable {
    let id: Int
}

private struct TogglePinResponse: Codable {
    let id: Int
    let pin: Bool
}

private struct EntryResponse: Codable {
    let entry: Entry
}

private struct TagsResponse: Codable {
    let tags: [String]
}

private struct TagSuggestionsResponse: Codable {
    let tags: [TagSuggestion]
}

private struct SavedJournalsResponse: Codable {
    let savedJournals: [SavedJournal]

    enum CodingKeys: String, CodingKey {
        case savedJournals = "savedJournals"
    }
}
