import Foundation
import SQLite3

enum LocalDatabaseError: LocalizedError {
    case openFailed(String)
    case sqlite(String)

    var errorDescription: String? {
        switch self {
        case let .openFailed(message): return "Unable to open the local LazyLog database: \(message)"
        case let .sqlite(message): return "Local LazyLog database error: \(message)"
        }
    }
}

actor LocalDatabase {
    static let shared = LocalDatabase()

    private var handle: OpaquePointer?
    private var initialized = false

    deinit {
        if let handle {
            sqlite3_close(handle)
        }
    }

    func initialize() throws {
        guard !initialized else { return }

        let fileManager = FileManager.default
        guard let applicationSupport = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
            throw LocalDatabaseError.openFailed("Application Support directory is unavailable")
        }

        let directory = applicationSupport.appendingPathComponent("LazyLog", isDirectory: true)
        try fileManager.createDirectory(at: directory, withIntermediateDirectories: true)
        let databaseURL = directory.appendingPathComponent("local.sqlite")

        var database: OpaquePointer?
        let result = sqlite3_open_v2(
            databaseURL.path,
            &database,
            SQLITE_OPEN_CREATE | SQLITE_OPEN_READWRITE | SQLITE_OPEN_FULLMUTEX,
            nil
        )
        guard result == SQLITE_OK, let database else {
            let message = database.map { String(cString: sqlite3_errmsg($0)) } ?? "unknown SQLite error"
            if let database { sqlite3_close(database) }
            throw LocalDatabaseError.openFailed(message)
        }

        handle = database
        do {
            try execute("PRAGMA foreign_keys = ON;")
            try execute("PRAGMA journal_mode = WAL;")
            try execute("PRAGMA user_version = 1;")
            try execute(schema)
            initialized = true
        } catch {
            sqlite3_close(database)
            handle = nil
            throw error
        }
    }

    private func execute(_ sql: String) throws {
        guard let handle else {
            throw LocalDatabaseError.openFailed("Database is not open")
        }

        var errorMessage: UnsafeMutablePointer<CChar>?
        let result = sqlite3_exec(handle, sql, nil, nil, &errorMessage)
        guard result == SQLITE_OK else {
            let message = errorMessage.map { String(cString: $0) } ?? String(cString: sqlite3_errmsg(handle))
            sqlite3_free(errorMessage)
            throw LocalDatabaseError.sqlite(message)
        }
    }

    private let schema = """
    CREATE TABLE IF NOT EXISTS entry (
      local_id TEXT PRIMARY KEY NOT NULL,
      server_id INTEGER UNIQUE,
      entry_date TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      pin INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_at_iso TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      location_name TEXT,
      server_revision INTEGER
    );

    CREATE INDEX IF NOT EXISTS entry_date_idx ON entry (entry_date);
    CREATE INDEX IF NOT EXISTS entry_updated_at_iso_idx ON entry (updated_at_iso);
    CREATE INDEX IF NOT EXISTS entry_deleted_idx ON entry (deleted);

    CREATE TABLE IF NOT EXISTS tag (
      local_id TEXT PRIMARY KEY NOT NULL,
      server_id INTEGER UNIQUE,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_at_iso TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS entry_tag (
      entry_local_id TEXT NOT NULL,
      tag_local_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_at_iso TEXT NOT NULL,
      PRIMARY KEY (entry_local_id, tag_local_id),
      FOREIGN KEY (entry_local_id) REFERENCES entry (local_id) ON DELETE CASCADE,
      FOREIGN KEY (tag_local_id) REFERENCES tag (local_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS media (
      local_id TEXT PRIMARY KEY NOT NULL,
      server_id INTEGER UNIQUE,
      file_path TEXT,
      server_file_path TEXT,
      server_thumbnail_path TEXT,
      sha256 TEXT,
      byte_count INTEGER,
      mime_type TEXT,
      local_state TEXT NOT NULL DEFAULT 'local',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_at_iso TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS media_sha256_idx ON media (sha256);
    CREATE INDEX IF NOT EXISTS media_state_idx ON media (local_state);

    CREATE TABLE IF NOT EXISTS entry_media (
      local_id TEXT PRIMARY KEY NOT NULL,
      entry_local_id TEXT NOT NULL,
      media_local_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_cover INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_at_iso TEXT NOT NULL,
      UNIQUE (entry_local_id, media_local_id),
      FOREIGN KEY (entry_local_id) REFERENCES entry (local_id) ON DELETE CASCADE,
      FOREIGN KEY (media_local_id) REFERENCES media (local_id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS entry_media_order_idx
      ON entry_media (entry_local_id, sort_order);

    CREATE UNIQUE INDEX IF NOT EXISTS entry_media_one_cover_idx
      ON entry_media (entry_local_id)
      WHERE is_cover = 1;

    CREATE TABLE IF NOT EXISTS journal (
      server_id INTEGER PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      filter_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      updated_at_iso TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_state (
      state_key TEXT PRIMARY KEY NOT NULL,
      state_value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_outbox (
      operation_id TEXT PRIMARY KEY NOT NULL,
      entity TEXT NOT NULL,
      operation TEXT NOT NULL,
      local_id TEXT NOT NULL,
      base_updated_at_iso TEXT,
      updated_at_iso TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT
    );

    CREATE INDEX IF NOT EXISTS sync_outbox_created_idx
      ON sync_outbox (created_at, operation_id);
    """
}
