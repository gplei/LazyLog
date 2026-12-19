import SwiftUI
import Combine
import UIKit

private let supportedJournalFilterKeys: Set<String> = [
    "id", "tag_id", "description", "trash", "start_date", "end_date",
    "month_day", "date", "month", "pin", "untagged",
]

private func hasUsableJournalFilter(_ filter: [String: String]) -> Bool {
    filter.contains { key, value in
        supportedJournalFilterKeys.contains(key) && !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

struct JournalListView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var entryStore: EntryStore
    @StateObject private var store = JournalListStore()

    var body: some View {
        NavigationStack {
            Group {
                if store.isLoading && store.journals.isEmpty {
                    ProgressView("Loading Journal Presets")
                } else if store.journals.isEmpty {
                    ContentUnavailableView(
                        "No Journal Presets",
                        systemImage: "slider.horizontal.3",
                        description: Text("Save the current filter as a Preset to see it here.")
                    )
                } else {
                    ScrollView {
                        HStack(alignment: .top, spacing: 14) {
                            LazyVStack(spacing: 14) {
                                ForEach(Array(stride(from: 0, to: store.journals.count, by: 2)), id: \.self) { index in
                                    NavigationLink {
                                        JournalView(journal: store.journals[index])
                                    } label: {
                                        JournalPresetCard(journal: store.journals[index])
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                            LazyVStack(spacing: 14) {
                                ForEach(Array(stride(from: 1, to: store.journals.count, by: 2)), id: \.self) { index in
                                    NavigationLink {
                                        JournalView(journal: store.journals[index])
                                    } label: {
                                        JournalPresetCard(journal: store.journals[index])
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .top)
                        .padding()
                    }
                    .refreshable { await store.load(using: entryStore) }
                }
            }
            .navigationTitle("Journal Presets")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "chevron.left")
                    }
                    .accessibilityLabel("Back")
                    .accessibilityHint("Return to Logs")
                }
            }
            .overlay {
                if let error = store.errorMessage {
                    ContentUnavailableView(
                        "Unable to Load Journal Presets",
                        systemImage: "exclamationmark.triangle",
                        description: Text(error)
                    )
                }
            }
            .task { await store.load(using: entryStore) }
        }
    }

}

private struct JournalPresetCard: View {
    @EnvironmentObject private var entryStore: EntryStore
    let journal: SavedJournal
    @State private var coverPath: String?
    @State private var entryCount: Int?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let coverPath, let url = LazyLogAPI.imageURL(path: coverPath) {
                AsyncImage(url: url) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    Color.secondary.opacity(0.12)
                }
                .frame(maxWidth: .infinity)
                .frame(height: 120)
                .clipped()
                .clipShape(RoundedRectangle(cornerRadius: 8))
            } else {
                Image(systemName: "book")
                    .font(.title2)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
                    .frame(height: 120)
                    .background(Color.secondary.opacity(0.12))
            }
            VStack(alignment: .leading, spacing: 5) {
                Text(journal.title)
                    .font(.subheadline.weight(.semibold))
                if !hasUsableJournalFilter(journal.filter) {
                    Text("No filter.")
                        .font(.subheadline)
                        .foregroundStyle(.red)
                        .lineLimit(2)
                } else if let description = journal.filterDescription {
                    Text(description)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }
                HStack(spacing: 8) {
                    if let entryCount {
                        Text("\(entryCount) \(entryCount == 1 ? "Log" : "Logs")")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Text(journalDisplayDate(journal.date))
                        .font(.caption)
                        .foregroundStyle(.tertiary)
                }
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(uiColor: .secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12))
        .overlay {
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.secondary.opacity(0.16), lineWidth: 1)
        }
        .task {
            guard entryCount == nil else { return }
            guard hasUsableJournalFilter(journal.filter) else { return }
            let entries = try? await entryStore.localJournalEntries(filter: journal.filter)
            entryCount = entries?.count ?? 0
            let journalOrderEntries = entries?.sorted { left, right in
                if left.entryDate != right.entryDate { return left.entryDate < right.entryDate }
                if left.createdAt != right.createdAt {
                    return (left.createdAt ?? "") < (right.createdAt ?? "")
                }
                return left.id < right.id
            }
            let entryWithImage = journalOrderEntries?.first(where: { !$0.photos.isEmpty })
            coverPath = entryWithImage?.coverThumbnailPath
                ?? entryWithImage?.photos.first?.thumbnailPath
                ?? entryWithImage?.photos.first?.filePath
        }
    }
}

@MainActor
private final class JournalListStore: ObservableObject {
    @Published private(set) var journals: [SavedJournal] = []
    @Published private(set) var isLoading = false
    @Published private(set) var errorMessage: String?

    func load(using entryStore: EntryStore) async {
        isLoading = true
        journals = await LocalJournalPresetStore.shared.list()
        errorMessage = nil
        isLoading = false

        // Local presets must remain usable while the server is asleep or
        // unreachable. Synchronization refreshes the list after it finishes,
        // but never blocks the initial local render.
        Task { @MainActor [weak self] in
            await entryStore.syncOnly()
            guard let self else { return }
            self.journals = await LocalJournalPresetStore.shared.list()
        }
    }
}

struct JournalView: View {
    @EnvironmentObject private var entryStore: EntryStore
    let journal: SavedJournal
    @StateObject private var store: JournalViewStore
    @State private var selectedPhoto: Photo?
    @State private var isPreparingShare = false
    @State private var isShowingShareSheet = false
    @State private var isShowingEntryList = false
    @State private var shareFileURL: URL?
    @State private var shareError: String?

    init(journal: SavedJournal) {
        self.journal = journal
        _store = StateObject(wrappedValue: JournalViewStore(journal: journal))
    }

    var body: some View {
        Group {
            if store.isLoading && store.entries.isEmpty {
                ProgressView("Loading Journal")
            } else if store.entries.isEmpty {
                ContentUnavailableView(
                    "No Logs",
                    systemImage: "book",
                    description: Text("0 Logs")
                )
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 0) {
                            JournalContentHeader(journal: journal, entryCount: store.entries.count)
                            JournalDateIndex(entries: store.entries) { date in
                                withAnimation {
                                    proxy.scrollTo(journalDateAnchorID(date), anchor: .top)
                                }
                            }
                            LazyVStack(alignment: .leading, spacing: 0) {
                                ForEach(store.entries) { entry in
                                    JournalEntryView(entry: entry) { photo in
                                        selectedPhoto = photo
                                    }
                                    .id(journalDateAnchorID(entry.entryDate))
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 18)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color(uiColor: .systemBackground), in: RoundedRectangle(cornerRadius: 16))
                        .overlay {
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(Color.secondary.opacity(0.14), lineWidth: 1)
                        }
                        .padding(.horizontal)
                        .padding(.vertical, 8)
                    }
                    .scrollIndicators(.visible)
                    .background(Color(uiColor: .secondarySystemBackground))
                    .refreshable { await store.load(using: entryStore) }
                }
            }
        }
        .navigationTitle(journal.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button {
                    isShowingEntryList = true
                } label: {
                    Label("List", systemImage: "list.bullet")
                }
                .disabled(store.entries.isEmpty)

                Button {
                    Task { await prepareShare() }
                } label: {
                    if isPreparingShare {
                        ProgressView()
                    } else {
                        Label("Print", systemImage: "printer")
                    }
                }
                .disabled(isPreparingShare || store.entries.isEmpty)
            }
        }
        .overlay {
            if let error = store.errorMessage {
                ContentUnavailableView("Unable to Load Journal", systemImage: "exclamationmark.triangle", description: Text(error))
            }
        }
        .task { await store.load(using: entryStore) }
        .onReceive(NotificationCenter.default.publisher(for: .localEntriesDidChange)) { _ in
            Task { await store.load(using: entryStore) }
        }
        .sheet(item: $selectedPhoto) { photo in
            JournalFullImageView(photo: photo)
        }
        .sheet(isPresented: $isShowingShareSheet) {
            if let shareFileURL {
                ShareSheet(items: [shareFileURL])
            }
        }
        .sheet(isPresented: $isShowingEntryList) {
            JournalEntryListView(entries: store.entries)
        }
        .alert("Unable to Share Journal", isPresented: Binding(
            get: { shareError != nil },
            set: { if !$0 { shareError = nil } }
        )) {
            Button("OK") { shareError = nil }
        } message: {
            Text(shareError ?? "")
        }
    }

    private func prepareShare() async {
        guard !store.entries.isEmpty else { return }
        isPreparingShare = true
        defer { isPreparingShare = false }
        do {
            shareFileURL = try await JournalPDFExporter.export(title: journal.title, entries: store.entries)
            isShowingShareSheet = true
        } catch {
            shareError = error.localizedDescription
        }
    }
}

private func journalDateAnchorID(_ date: String) -> String {
    "journal-date-\(date)"
}

private func journalDisplayDate(_ value: String) -> String {
    let input = DateFormatter()
    input.calendar = Calendar(identifier: .gregorian)
    input.locale = Locale(identifier: "en_US_POSIX")
    input.timeZone = TimeZone(secondsFromGMT: 0)
    input.dateFormat = "yyyy-MM-dd"
    guard let date = input.date(from: value) else { return value }

    let output = DateFormatter()
    output.calendar = Calendar(identifier: .gregorian)
    output.locale = Locale(identifier: "en_US_POSIX")
    output.timeZone = TimeZone(secondsFromGMT: 0)
    output.dateFormat = "MM/dd/yyyy"
    return output.string(from: date)
}

private struct JournalEntryListView: View {
    let entries: [Entry]

    var body: some View {
        NavigationStack {
            List(entries) { entry in
                VStack(alignment: .leading, spacing: 6) {
                    Text(journalDisplayDate(entry.entryDate))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                    Text(EntryMarkdownRenderer.render(entry.rawText))
                        .lineLimit(3)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.vertical, 4)
            }
            .navigationTitle("List")
            .navigationBarTitleDisplayMode(.inline)
        }
    }
}

private struct JournalContentHeader: View {
    let journal: SavedJournal
    let entryCount: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(journal.title)
                .font(.title2.weight(.bold))
                .foregroundStyle(.primary)
            HStack(spacing: 8) {
                Text("\(entryCount) \(entryCount == 1 ? "Log" : "Logs")")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.secondary)
                if !journal.date.isEmpty {
                    Text(journalDisplayDate(journal.date))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.bottom, 16)
        .overlay(alignment: .bottom) {
            Divider()
        }
    }
}

private struct JournalDateIndex: View {
    let dates: [String]
    let onSelect: (String) -> Void

    init(entries: [Entry], onSelect: @escaping (String) -> Void) {
        self.dates = Array(Set(entries.map(\.entryDate))).sorted()
        self.onSelect = onSelect
    }

    var body: some View {
        if dates.count >= 2 {
            DisclosureGroup("Jump to date (\(dates.count))") {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 120), alignment: .leading)], alignment: .leading) {
                    ForEach(dates, id: \.self) { date in
                        Button(journalDisplayDate(date)) {
                            onSelect(date)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .padding(.top, 8)
            }
            .font(.subheadline.weight(.semibold))
            .padding(12)
            .background(Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
            .padding(.vertical, 12)
        }
    }
}

@MainActor
private final class JournalViewStore: ObservableObject {
    let journal: SavedJournal
    @Published private(set) var entries: [Entry] = []
    @Published private(set) var isLoading = false
    @Published private(set) var errorMessage: String?

    init(journal: SavedJournal) { self.journal = journal }

    func load(using entryStore: EntryStore) async {
        isLoading = true
        defer { isLoading = false }
        guard hasUsableJournalFilter(journal.filter) else {
            entries = []
            errorMessage = "No filter."
            return
        }
        do {
            entries = try await entryStore.localJournalEntries(filter: journal.filter)
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct JournalEntryView: View {
    let entry: Entry
    let onPhotoTap: (Photo) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(journalDisplayDate(entry.entryDate))
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)

            JournalRenderedContent(entry: entry, onPhotoTap: onPhotoTap)
            .padding(.bottom, 18)
        }
        .padding(.top, 18)
        .overlay(alignment: .bottom) {
            Divider()
        }
    }
}

private struct JournalFullImageView: View {
    let photo: Photo
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            if let url = LazyLogAPI.imageURL(path: photo.filePath) {
                AsyncImage(url: url) { image in
                    image.resizable().scaledToFit()
                } placeholder: {
                    ProgressView()
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding()
                .background(.black)
            }
        }
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Done") { dismiss() }
                    .tint(.white)
            }
        }
        .presentationBackground(.black)
    }
}

private struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

private enum JournalPDFExporter {
    private static let pageSize = CGSize(width: 612, height: 792)
    private static let margin: CGFloat = 40

    static func export(title: String, entries: [Entry]) async throws -> URL {
        let imageData = try await loadImages(from: entries)
        let fileName = title
            .replacingOccurrences(of: "/", with: "-")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent((fileName.isEmpty ? "Journal" : fileName) + ".pdf")

        let renderer = UIGraphicsPDFRenderer(bounds: CGRect(origin: .zero, size: pageSize))
        try renderer.writePDF(to: url) { context in
            var cursor = margin
            var pageStarted = false

            func beginPage() {
                context.beginPage()
                cursor = margin
                pageStarted = true
            }

            func ensurePage() {
                if !pageStarted { beginPage() }
            }

            func ensureSpace(_ height: CGFloat) {
                ensurePage()
                if cursor + height > pageSize.height - margin {
                    beginPage()
                }
            }

            func drawText(_ value: String, font: UIFont, color: UIColor = .black, spacingAfter: CGFloat = 10) {
                guard !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
                let attributed = NSAttributedString(string: value, attributes: [
                    .font: font,
                    .foregroundColor: color,
                    .paragraphStyle: {
                        let style = NSMutableParagraphStyle()
                        style.lineSpacing = 3
                        return style
                    }(),
                ])
                let availableWidth = pageSize.width - (margin * 2)
                let bounds = attributed.boundingRect(
                    with: CGSize(width: availableWidth, height: .greatestFiniteMagnitude),
                    options: [.usesLineFragmentOrigin, .usesFontLeading],
                    context: nil
                )
                ensureSpace(bounds.height + spacingAfter)
                attributed.draw(in: CGRect(x: margin, y: cursor, width: availableWidth, height: bounds.height))
                cursor += bounds.height + spacingAfter
            }

            func drawMarkdownText(_ value: String) {
                for line in value.components(separatedBy: .newlines) {
                    if let range = line.range(of: #"^###\s+"#, options: .regularExpression) {
                        drawText(String(line[range.upperBound...]), font: .boldSystemFont(ofSize: 16), spacingAfter: 10)
                    } else {
                        drawText(line, font: .systemFont(ofSize: 15), spacingAfter: 14)
                    }
                }
            }

            func drawTable(_ table: MarkdownTableBlock) {
                let columnCount = max(
                    table.headers.count,
                    table.rows.map(\.count).max() ?? 0
                )
                guard columnCount > 0 else { return }

                let availableWidth = pageSize.width - (margin * 2)
                let columnWidth = availableWidth / CGFloat(columnCount)
                let rows = [table.headers] + table.rows
                let bodyFont = UIFont.systemFont(ofSize: 9)
                let headerFont = UIFont.boldSystemFont(ofSize: 9)

                for (rowIndex, row) in rows.enumerated() {
                    let isHeader = rowIndex == 0
                    let font = isHeader ? headerFont : bodyFont
                    let rowHeight = max(22, (0..<columnCount).map { columnIndex in
                        let value = columnIndex < row.count ? row[columnIndex] : ""
                        let bounds = (value as NSString).boundingRect(
                            with: CGSize(width: columnWidth - 12, height: .greatestFiniteMagnitude),
                            options: [.usesLineFragmentOrigin, .usesFontLeading],
                            attributes: [.font: font],
                            context: nil
                        )
                        return ceil(bounds.height) + 12
                    }.max() ?? 22)

                    ensureSpace(rowHeight + 4)
                    for columnIndex in 0..<columnCount {
                        let rect = CGRect(
                            x: margin + CGFloat(columnIndex) * columnWidth,
                            y: cursor,
                            width: columnWidth,
                            height: rowHeight
                        )
                        if isHeader {
                            UIColor(white: 0.93, alpha: 1).setFill()
                            UIRectFill(rect)
                        }
                        UIColor(white: 0.72, alpha: 1).setStroke()
                        UIBezierPath(rect: rect).stroke()

                        let alignment = columnIndex < table.alignments.count ? table.alignments[columnIndex] : nil
                        let paragraphStyle = NSMutableParagraphStyle()
                        paragraphStyle.alignment = alignment == .right
                            ? .right
                            : alignment == .center ? .center : .left
                        let value = columnIndex < row.count ? row[columnIndex] : ""
                        let attributed = NSAttributedString(
                            string: value.replacingOccurrences(of: "**", with: "").replacingOccurrences(of: "*", with: ""),
                            attributes: [
                                .font: font,
                                .foregroundColor: UIColor.black,
                                .paragraphStyle: paragraphStyle,
                            ]
                        )
                        attributed.draw(in: rect.insetBy(dx: 6, dy: 6))
                    }
                    cursor += rowHeight
                }
                cursor += 10
            }

            drawText(title, font: .boldSystemFont(ofSize: 24), spacingAfter: 20)

            for entry in entries {
                drawText(entry.entryDate, font: .boldSystemFont(ofSize: 13), color: .darkGray, spacingAfter: 10)
                for segment in journalSegments(text: entry.rawText, photos: entry.photos) {
                    switch segment {
                    case let .text(value):
                        for block in markdownJournalBlocks(value) {
                            switch block {
                            case let .text(text):
                                drawMarkdownText(text)
                            case let .table(table):
                                drawTable(table)
                            }
                        }
                    case let .images(photos), let .unreferencedImages(photos):
                        if case .unreferencedImages = segment {
                            drawText("more images", font: .systemFont(ofSize: 13), color: .darkGray, spacingAfter: 8)
                        }
                        for photo in photos {
                            guard let image = imageData[photo.id].flatMap({ UIImage(data: $0) }) else { continue }
                            let availableWidth = pageSize.width - (margin * 2)
                            let maxHeight: CGFloat = 280
                            let scale = min(availableWidth / image.size.width, maxHeight / image.size.height, 1)
                            let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
                            ensureSpace(size.height + 14)
                            image.draw(in: CGRect(
                                x: margin + (availableWidth - size.width) / 2,
                                y: cursor,
                                width: size.width,
                                height: size.height
                            ))
                            cursor += size.height + 14
                        }
                    }
                }
                cursor += 8
            }

            ensurePage()
        }
        return url
    }

    private static func loadImages(from entries: [Entry]) async throws -> [Int: Data] {
        let photos = entries.flatMap(\.photos)
        return try await withThrowingTaskGroup(of: (Int, Data).self) { group in
            for photo in photos {
                guard let url = LazyLogAPI.imageURL(path: photo.filePath) else { continue }
                group.addTask {
                    let (data, response) = try await URLSession.shared.data(from: url)
                    guard let response = response as? HTTPURLResponse,
                          (200..<300).contains(response.statusCode) else {
                        throw LazyLogError.invalidResponse
                    }
                    return (photo.id, data)
                }
            }
            var result: [Int: Data] = [:]
            for try await (id, data) in group { result[id] = data }
            return result
        }
    }
}
