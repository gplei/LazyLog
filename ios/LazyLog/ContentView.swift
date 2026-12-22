import SwiftUI
import PhotosUI

private func formattedTags(_ value: String) -> String {
    let tags = value
        .split(separator: ",")
        .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        .filter { !$0.isEmpty }
    return tags.isEmpty ? "" : tags.joined(separator: ", ") + ", "
}

private func normalizeImageHolders(_ text: String) -> String {
    guard let regex = try? NSRegularExpression(
        pattern: #"\[img(?:\s+\d*)?\]"#,
        options: [.caseInsensitive],
    ) else { return text }

    let source = text as NSString
    let matches = regex.matches(in: text, range: NSRange(location: 0, length: source.length))
    guard !matches.isEmpty else { return text }

    var normalized = ""
    var lastLocation = 0
    for (index, match) in matches.enumerated() {
        let prefixLength = match.range.location - lastLocation
        if prefixLength > 0 {
            normalized += source.substring(with: NSRange(location: lastLocation, length: prefixLength))
        }
        normalized += "[img \(index + 1)]"
        lastLocation = match.range.location + match.range.length
    }
    if lastLocation < source.length {
        normalized += source.substring(from: lastLocation)
    }
    return normalized
}

private struct ParsedFrontMatter {
    let body: String
    let date: String?
    let hasDate: Bool
    let tags: [String]?
}

private func parseFrontMatterScalar(_ value: String) -> String {
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    guard trimmed.count >= 2 else { return trimmed }
    if (trimmed.first == "\"" && trimmed.last == "\"") || (trimmed.first == "'" && trimmed.last == "'") {
        let quote = trimmed.first!
        let inner = String(trimmed.dropFirst().dropLast())
        return quote == "\"" ? inner.replacingOccurrences(of: "\\\"", with: "\"") : inner.replacingOccurrences(of: "''", with: "'")
    }
    return trimmed
}

private func isValidFrontMatterDate(_ value: String) -> Bool {
    guard value.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return false }
    let formatter = DateFormatter()
    formatter.calendar = Calendar(identifier: .gregorian)
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "yyyy-MM-dd"
    return formatter.date(from: value).map { formatter.string(from: $0) == value } ?? false
}

private func parseFrontMatterTags(_ value: String, lines: [String], index: Int) -> [String]? {
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.hasPrefix("[") && trimmed.hasSuffix("]") {
        let contents = String(trimmed.dropFirst().dropLast()).trimmingCharacters(in: .whitespacesAndNewlines)
        if contents.isEmpty { return [] }
        return contents.split(separator: ",", omittingEmptySubsequences: false).map { parseFrontMatterScalar(String($0)) }
    }
    if !trimmed.isEmpty { return [parseFrontMatterScalar(trimmed)] }

    var tags: [String] = []
    var nextIndex = index + 1
    while nextIndex < lines.count {
        let line = lines[nextIndex].trimmingCharacters(in: .whitespacesAndNewlines)
        if line.isEmpty { nextIndex += 1; continue }
        guard line.hasPrefix("-") else { break }
        tags.append(parseFrontMatterScalar(String(line.dropFirst())))
        nextIndex += 1
    }
    return tags
}

private func parseFrontMatterForSave(_ text: String) -> ParsedFrontMatter? {
    let normalized = text.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
    guard normalized.hasPrefix("---\n") else { return nil }
    let lines = normalized.components(separatedBy: "\n")
    guard let closingIndex = lines.dropFirst().firstIndex(of: "---") else { return nil }

    var date: String?
    var hasDate = false
    var tags: [String]?
    var readingTagList = false
    var index = 1
    while index < closingIndex {
        let line = lines[index]
        let trimmedLine = line.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmedLine.isEmpty || trimmedLine.hasPrefix("#") {
            index += 1
            continue
        }
        if readingTagList && trimmedLine.hasPrefix("-") {
            index += 1
            continue
        }
        readingTagList = false
        guard let separator = line.firstIndex(of: ":") else { return nil }
        let key = String(line[..<separator]).trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let value = String(line[line.index(after: separator)...])
        if key == "date" {
            let parsed = parseFrontMatterScalar(value)
            date = isValidFrontMatterDate(parsed) ? parsed : nil
            hasDate = true
        } else if key == "tags" {
            guard let parsed = parseFrontMatterTags(value, lines: lines, index: index) else { return nil }
            tags = Array(Set(parsed.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty })).sorted()
            readingTagList = value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
        index += 1
    }

    let bodyStart = lines.prefix(closingIndex + 1).joined(separator: "\n").count + 1
    return ParsedFrontMatter(body: String(normalized.dropFirst(bodyStart)), date: date, hasDate: hasDate, tags: tags)
}

private struct MarkdownEntryText: View {
    let text: String
    var lineLimit: Int? = nil

    var body: some View {
        Text(EntryMarkdownRenderer.render(text))
            .lineLimit(lineLimit)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

nonisolated enum MarkdownTableAlignment: Sendable {
    case left
    case center
    case right
}

struct MarkdownTableBlock {
    let headers: [String]
    let alignments: [MarkdownTableAlignment?]
    let rows: [[String]]
}

enum MarkdownJournalBlock {
    case text(String)
    case table(MarkdownTableBlock)
}

func markdownTableRow(_ line: String) -> [String] {
    var value = line.trimmingCharacters(in: .whitespacesAndNewlines)
    if value.first == "|" { value.removeFirst() }
    if value.last == "|" && !value.hasSuffix("\\|") { value.removeLast() }

    var cells: [String] = []
    var cell = ""
    var escaped = false
    for character in value {
        if character == "|" && !escaped {
            cells.append(cell.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\\|", with: "|"))
            cell = ""
            continue
        }
        if character == "\\" && !escaped {
            escaped = true
            cell.append(character)
            continue
        }
        escaped = false
        cell.append(character)
    }
    cells.append(cell.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\\|", with: "|"))
    return cells
}

func markdownTableAlignment(_ delimiter: String) -> MarkdownTableAlignment? {
    let value = delimiter.trimmingCharacters(in: .whitespacesAndNewlines)
    let characters = Array(value)
    guard characters.count >= 3,
          characters.allSatisfy({ $0 == "-" || $0 == ":" }),
          characters.filter({ $0 == "-" }).count >= 3 else { return nil }
    if characters.first == ":" && characters.last == ":" { return .center }
    if characters.last == ":" { return .right }
    return .left
}

private func isMarkdownTableDelimiter(_ line: String) -> Bool {
    let cells = markdownTableRow(line)
    return cells.count > 1 && cells.allSatisfy {
        let value = $0.trimmingCharacters(in: .whitespacesAndNewlines)
        return markdownTableAlignment(value) != nil || (value.count >= 3 && value.allSatisfy { $0 == "-" })
    }
}

func markdownJournalBlocks(_ text: String) -> [MarkdownJournalBlock] {
    let lines = text
        .replacingOccurrences(of: "\r\n", with: "\n")
        .replacingOccurrences(of: "\r", with: "\n")
        .components(separatedBy: "\n")
    var blocks: [MarkdownJournalBlock] = []
    var textLines: [String] = []

    func flushText() {
        guard !textLines.isEmpty else { return }
        let value = textLines.joined(separator: "\n")
        if !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            blocks.append(.text(value))
        }
        textLines = []
    }

    var index = 0
    while index < lines.count {
        let line = lines[index]
        if line.contains("|"), index + 1 < lines.count, isMarkdownTableDelimiter(lines[index + 1]) {
            flushText()
            let headers = markdownTableRow(line)
            let alignments = markdownTableRow(lines[index + 1]).map(markdownTableAlignment)
            index += 2
            var rows: [[String]] = []
            while index < lines.count
                    && !lines[index].trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    && lines[index].contains("|") {
                rows.append(markdownTableRow(lines[index]))
                index += 1
            }
            blocks.append(.table(MarkdownTableBlock(headers: headers, alignments: alignments, rows: rows)))
            continue
        }

        if line.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            flushText()
        } else {
            textLines.append(line)
        }
        index += 1
    }
    flushText()
    return blocks
}

private struct MarkdownTableView: View {
    let table: MarkdownTableBlock

    var body: some View {
        ScrollView(.horizontal, showsIndicators: true) {
            Grid(horizontalSpacing: 0, verticalSpacing: 0) {
                tableRow(table.headers, isHeader: true)
                ForEach(Array(table.rows.enumerated()), id: \.offset) { _, row in
                    tableRow(row, isHeader: false)
                }
            }
        }
        .scrollIndicators(.visible)
        .padding(.vertical, 2)
    }

    @ViewBuilder
    private func tableRow(_ cells: [String], isHeader: Bool) -> some View {
        GridRow {
            ForEach(Array(table.headers.indices), id: \.self) { index in
                let value = index < cells.count ? cells[index] : ""
                let alignment = index < table.alignments.count ? table.alignments[index] : nil
                Text(EntryMarkdownRenderer.render(value))
                    .font(isHeader ? .subheadline.weight(.semibold) : .subheadline)
                    .multilineTextAlignment(alignment == .right ? .trailing : alignment == .center ? .center : .leading)
                    .frame(minWidth: 100, maxWidth: .infinity, alignment: alignment == .right ? .trailing : alignment == .center ? .center : .leading)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 6)
                    .background(isHeader ? Color.secondary.opacity(0.12) : Color.clear)
                    .overlay(Rectangle().stroke(Color.secondary.opacity(0.35), lineWidth: 0.5))
            }
        }
    }
}

struct MarkdownJournalText: View {
    let text: String

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(markdownJournalBlocks(text).enumerated()), id: \.offset) { _, block in
                switch block {
                case let .text(value):
                    MarkdownEntryText(text: value)
                case let .table(table):
                    MarkdownTableView(table: table)
                }
            }
        }
    }
}

enum JournalSegment {
    case text(String)
    case images([Photo])
    case unreferencedImages([Photo])
}

func journalSegments(text: String, photos: [Photo]) -> [JournalSegment] {
    let pattern = #"\[img\s+(\d+)\]"#
    guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else {
        if photos.isEmpty { return [.text(text)] }
        return text.isEmpty ? [.unreferencedImages(photos)] : [.text(text), .unreferencedImages(photos)]
    }

    let source = text as NSString
    let matches = regex.matches(in: text, range: NSRange(location: 0, length: source.length))
    var result: [JournalSegment] = []
    var cursor = 0
    var referenced = Set<Int>()

    for match in matches {
        let markerRange = match.range
        let imageIndex = (Int(source.substring(with: match.range(at: 1))) ?? 0) - 1
        let before = source.substring(with: NSRange(location: cursor, length: markerRange.location - cursor))
        let beforeIsWhitespace = before.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let previousIsImages = result.last.map { segment in
            if case .images = segment { return true }
            return false
        } ?? false
        if !before.isEmpty && (!beforeIsWhitespace || !previousIsImages) {
            result.append(.text(before))
        }
        if photos.indices.contains(imageIndex) {
            referenced.insert(imageIndex)
            if case let .images(previous)? = result.last {
                result.removeLast()
                result.append(.images(previous + [photos[imageIndex]]))
            } else {
                result.append(.images([photos[imageIndex]]))
            }
        } else {
            result.append(.text(source.substring(with: markerRange)))
        }
        cursor = markerRange.location + markerRange.length
    }

    let remaining = source.substring(from: cursor)
    let remainingIsWhitespace = remaining.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    let lastIsImages = result.last.map { segment in
        if case .images = segment { return true }
        return false
    } ?? false
    if !remaining.isEmpty && (!remainingIsWhitespace || !lastIsImages) {
        result.append(.text(remaining))
    }

    let unreferencedPhotos = photos.enumerated()
        .filter { !referenced.contains($0.offset) }
        .map(\.element)
    if !unreferencedPhotos.isEmpty {
        result.append(.unreferencedImages(unreferencedPhotos))
    }
    return result
}

struct JournalRenderedContent: View {
    let entry: Entry
    let onPhotoTap: (Photo) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(Array(journalSegments(text: entry.rawText, photos: entry.photos).enumerated()), id: \.offset) { _, segment in
                switch segment {
                case let .text(value):
                    MarkdownJournalText(text: value)
                case let .images(photos):
                    JournalImageGroup(photos: photos, onPhotoTap: onPhotoTap)
                case let .unreferencedImages(photos):
                    VStack(alignment: .leading, spacing: 12) {
                        Text("more images")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.secondary)
                        JournalImageGroup(photos: photos, onPhotoTap: onPhotoTap)
                    }
                }
            }
        }
    }
}

struct JournalImageGroup: View {
    let photos: [Photo]
    let onPhotoTap: (Photo) -> Void

    var body: some View {
        Group {
            if photos.count == 1 {
                JournalImage(photo: photos[0], cropToLandscape: false, onTap: { onPhotoTap(photos[0]) })
                    .frame(maxWidth: 420)
                    .frame(maxWidth: .infinity)
            } else {
                let columnCount = photos.count == 2 || photos.count == 4 ? 2 : 3
                let columns = Array(repeating: GridItem(.flexible()), count: columnCount)
                LazyVGrid(columns: columns, spacing: 8) {
                    ForEach(photos) { photo in
                        JournalImage(photo: photo, cropToLandscape: true, onTap: { onPhotoTap(photo) })
                    }
                }
            }
        }
    }
}

struct JournalImage: View {
    let photo: Photo
    let cropToLandscape: Bool
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            if let url = LazyLogAPI.imageURL(path: photo.thumbnailPath ?? photo.filePath) {
                AsyncImage(url: url) { image in
                    if cropToLandscape {
                        image.resizable().scaledToFit().aspectRatio(4 / 3, contentMode: .fit)
                    } else {
                        image.resizable().scaledToFit()
                    }
                } placeholder: {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 100)
                }
                .frame(maxWidth: .infinity)
                .background(Color.secondary.opacity(0.1))
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
        .buttonStyle(.plain)
    }
}

private struct DetailPhotoOrderView: View {
    let photos: [Photo]
    let onPhotoTap: (Photo) -> Void
    let onDeletePhoto: (Photo) -> Void
    let onReorder: ([Photo]) -> Void
    @State private var orderedPhotos: [Photo]
    @State private var draggedPhotoID: Int?

    init(
        photos: [Photo],
        onPhotoTap: @escaping (Photo) -> Void,
        onDeletePhoto: @escaping (Photo) -> Void,
        onReorder: @escaping ([Photo]) -> Void,
    ) {
        self.photos = photos
        self.onPhotoTap = onPhotoTap
        self.onDeletePhoto = onDeletePhoto
        self.onReorder = onReorder
        _orderedPhotos = State(initialValue: photos)
    }

    var body: some View {
        if !orderedPhotos.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text("Images — drag to reorder")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.secondary)

                let columns = [GridItem(.adaptive(minimum: 84, maximum: 84), spacing: 8)]
                LazyVGrid(columns: columns, spacing: 8) {
                    ForEach(Array(orderedPhotos.enumerated()), id: \.element.id) { index, photo in
                        ZStack {
                            if let url = LazyLogAPI.imageURL(path: photo.thumbnailPath ?? photo.filePath) {
                                AsyncImage(url: url) { image in
                                    image.resizable().scaledToFill()
                                } placeholder: {
                                    Color.secondary.opacity(0.12)
                                }
                                .frame(width: 72, height: 72)
                                .clipped()
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                                .contentShape(RoundedRectangle(cornerRadius: 8))
                                .onTapGesture { onPhotoTap(photo) }
                            }
                            HStack(alignment: .top) {
                                Text("\(index + 1)")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.white.opacity(0.68))
                                    .shadow(color: .black.opacity(0.7), radius: 2, x: 0, y: 1)
                                    .allowsHitTesting(false)

                                Spacer(minLength: 0)

                                Button {
                                    onDeletePhoto(photo)
                                } label: {
                                    Image(systemName: "xmark")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(.white.opacity(0.85))
                                        .shadow(color: .black.opacity(0.75), radius: 2, x: 0, y: 1)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("Delete image \(index + 1)")
                            }
                            .padding(6)
                            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                            .zIndex(2)
                        }
                        .frame(height: 84)
                        .padding(6)
                        .background(Color(uiColor: .systemGray6), in: RoundedRectangle(cornerRadius: 10))
                        .contentShape(RoundedRectangle(cornerRadius: 10))
                        .onDrag {
                            draggedPhotoID = photo.id
                            return NSItemProvider(object: NSString(string: String(photo.id)))
                        }
                        .onDrop(of: [.text], delegate: DetailPhotoDropDelegate(
                            targetID: photo.id,
                            draggedID: $draggedPhotoID,
                            photos: $orderedPhotos,
                            onReorder: onReorder,
                        ))
                    }
                }
            }
            .onChange(of: photos.map(\.id)) { _, _ in
                orderedPhotos = photos
            }
        }
    }
}

private struct DetailPhotoDropDelegate: DropDelegate {
    let targetID: Int
    @Binding var draggedID: Int?
    @Binding var photos: [Photo]
    let onReorder: ([Photo]) -> Void

    func dropEntered(info: DropInfo) {
        guard let draggedID,
              draggedID != targetID,
              let fromIndex = photos.firstIndex(where: { $0.id == draggedID }),
              let toIndex = photos.firstIndex(where: { $0.id == targetID }) else { return }
        withAnimation {
            photos.move(fromOffsets: IndexSet(integer: fromIndex), toOffset: toIndex > fromIndex ? toIndex + 1 : toIndex)
        }
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        DropProposal(operation: .move)
    }

    func performDrop(info: DropInfo) -> Bool {
        draggedID = nil
        onReorder(photos)
        return true
    }
}

enum EntryMarkdownRenderer {
    static func render(_ text: String) -> AttributedString {
        let visibleText = text.replacingOccurrences(
            of: #"\[img\s+\d+\]"#,
            with: "",
            options: [.regularExpression, .caseInsensitive]
        )
        let lines = visibleText
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: "\n")
        var result = AttributedString()
        var orderedListIndex = 0
        var inCodeBlock = false

        for (index, line) in lines.enumerated() {
            if index > 0 {
                result.append(AttributedString("\n"))
            }
            guard !line.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                orderedListIndex = 0
                continue
            }

            if line.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix("```") {
                inCodeBlock.toggle()
                orderedListIndex = 0
                continue
            }

            var content = line
            var prefix = ""
            var font = Font.body
            var isQuote = false
            var isCode = false
            if inCodeBlock {
                font = .system(.body, design: .monospaced)
                isCode = true
            } else if let marker = line.range(of: #"^###\s+"#, options: .regularExpression) {
                content = String(line[marker.upperBound...])
                font = .headline.bold()
                orderedListIndex = 0
            } else if let marker = line.range(of: #"^\s*>\s?"#, options: .regularExpression) {
                content = String(line[marker.upperBound...])
                prefix = "│ "
                isQuote = true
            } else if let marker = line.range(of: #"^\s*[-*]\s+"#, options: .regularExpression) {
                content = String(line[marker.upperBound...])
                if !content.isEmpty {
                    prefix = "• "
                }
                orderedListIndex = 0
            } else if let marker = line.range(of: #"^\s*\d+\.\s+"#, options: .regularExpression) {
                content = String(line[marker.upperBound...])
                if !content.isEmpty {
                    orderedListIndex += 1
                    prefix = "\(orderedListIndex). "
                } else {
                    orderedListIndex = 0
                }
            } else {
                orderedListIndex = 0
            }

            var renderedLine = AttributedString(prefix)
            renderedLine.font = font
            if isQuote {
                renderedLine.foregroundColor = .secondary
            }
            if isCode {
                renderedLine.backgroundColor = Color.secondary.opacity(0.12)
                renderedLine.append(AttributedString("  "))
                renderedLine.append(AttributedString(content))
            } else {
                renderedLine.append(renderInlineMarkdown(content, font: font))
            }
            result.append(renderedLine)
        }

        return result
    }

    private static func renderInlineMarkdown(_ text: String, font: Font) -> AttributedString {
        var result = AttributedString()
        var cursor = text.startIndex
        var plainTextStart = cursor

        func appendPlainText(upTo end: String.Index) {
            guard plainTextStart < end else { return }
            var plainText = AttributedString(String(text[plainTextStart..<end]))
            plainText.font = font
            result.append(plainText)
        }

        while cursor < text.endIndex {
            let remaining = text[cursor...]
            if remaining.hasPrefix("**") {
                let contentStart = text.index(cursor, offsetBy: 2)
                if let closing = text.range(of: "**", range: contentStart..<text.endIndex),
                   contentStart < closing.lowerBound {
                    appendPlainText(upTo: cursor)
                    result.append(renderInlineMarkdown(String(text[contentStart..<closing.lowerBound]), font: font.bold()))
                    cursor = closing.upperBound
                    plainTextStart = cursor
                    continue
                }
            } else if text[cursor] == "*",
                      let closing = nextSingleAsterisk(in: text, after: text.index(after: cursor)),
                      text.index(after: cursor) < closing.lowerBound {
                appendPlainText(upTo: cursor)
                result.append(renderInlineMarkdown(String(text[text.index(after: cursor)..<closing.lowerBound]), font: font.italic()))
                cursor = closing.upperBound
                plainTextStart = cursor
                continue
            }
            cursor = text.index(after: cursor)
        }

        appendPlainText(upTo: text.endIndex)
        return result
    }

    private static func nextSingleAsterisk(in text: String, after start: String.Index) -> Range<String.Index>? {
        var searchStart = start
        while searchStart < text.endIndex,
              let candidate = text.range(of: "*", range: searchStart..<text.endIndex) {
            let nextIndex = text.index(after: candidate.lowerBound)
            if nextIndex < text.endIndex, text[nextIndex] == "*" {
                searchStart = text.index(after: nextIndex)
            } else {
                return candidate
            }
        }
        return nil
    }
}

struct ContentView: View {
    @EnvironmentObject private var store: EntryStore
    @State private var showingNewEntry = false
    @State private var showingJournalList = false
    @State private var tagSearchText = ""
    @State private var selectedEntryID: Int?
    @FocusState private var isTagSearchFocused: Bool

    var body: some View {
        NavigationStack {
            Group {
                if store.isLoading && store.entries.isEmpty {
                    ProgressView("Loading LazyLog")
                } else if store.entries.isEmpty {
                    ContentUnavailableView(
                        store.activeTagFilter == nil ? "No Logs" : "No matching Logs",
                        systemImage: "notebook",
                        description: Text(
                            store.activeTagFilter.map { "No Logs tagged “\($0)”." }
                                ?? "Create your first Log."
                        )
                    )
                } else {
                    List {
                        ForEach(store.entries) { entry in
                            EntryRow(entry: entry)
                                .id("\(entry.id)-\(entry.updatedAtISO ?? "")-\(entry.coverThumbnailPath ?? "")")
                                .contentShape(Rectangle())
                                .onTapGesture {
                                    selectedEntryID = entry.id
                                }
                                .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
                                .onAppear {
                                    guard entry.id == store.entries.suffix(5).first?.id else { return }
                                    Task { await store.loadMoreEntries() }
                                }
                        }
                        if store.isLoadingMore {
                            HStack {
                                Spacer()
                                ProgressView()
                                Spacer()
                            }
                        }
                    }
                    .listStyle(.plain)
                }
            }
            .navigationTitle("LazyLog")
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(item: $selectedEntryID) { entryID in
                if let entry = store.entries.first(where: { $0.id == entryID }) {
                    EntryDetailView(entry: entry)
                } else {
                    ContentUnavailableView("Log unavailable", systemImage: "notebook")
                }
            }
            .onChange(of: tagSearchText) { _, value in
                if value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                   store.activeTagFilter != nil {
                    Task { await store.loadEntries() }
                }
            }
            .onChange(of: isTagSearchFocused) { _, focused in
                if focused {
                    Task { await store.loadTagSuggestions(for: tagSearchText) }
                }
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        showingJournalList = true
                    } label: {
                        Label("Journal Presets", systemImage: "slider.horizontal.3")
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showingNewEntry = true
                    } label: {
                        Label("New Log", systemImage: "notebook")
                    }
                }
            }
            .refreshable {
                await store.refreshFromServer()
            }
            .task(id: tagSearchText) {
                let query = tagSearchText.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !query.isEmpty else {
                    await store.loadTagSuggestions(for: "")
                    return
                }
                try? await Task.sleep(for: .milliseconds(200))
                guard !Task.isCancelled else { return }
                await store.loadTagSuggestions(for: query)
            }
            .task {
                await store.loadEntries(tag: store.activeTagFilter)
            }
            .sheet(isPresented: $showingNewEntry) {
                NewEntryView()
            }
            .navigationDestination(isPresented: $showingJournalList) {
                JournalListView()
            }
            .alert("LazyLog", isPresented: Binding(
                get: { store.errorMessage != nil },
                set: { if !$0 { store.errorMessage = nil } }
            )) {
                Button("OK") { store.errorMessage = nil }
            } message: {
                Text(store.errorMessage ?? "")
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                tagSearchHeader
            }
        }
    }

    private var tagSearchHeader: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Image(systemName: store.syncStatusText == "Sync complete" ? "checkmark.circle" : "arrow.triangle.2.circlepath")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text(store.syncStatusText)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 4)

            HStack(spacing: 8) {
                HStack(spacing: 10) {
                    Image(systemName: "tag")
                        .foregroundStyle(.secondary)
                    TextField("Search tags (comma-separated)", text: $tagSearchText)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.search)
                        .focused($isTagSearchFocused)
                        .onSubmit { applyTagFilter(tagSearchText) }
                    if !tagSearchText.isEmpty {
                        Button {
                            tagSearchText = ""
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundStyle(.secondary)
                        }
                        .accessibilityLabel("Clear tag search")
                    }
                    Button {
                        applyTagFilter(tagSearchText)
                    } label: {
                        Image(systemName: "magnifyingglass")
                    }
                    .accessibilityLabel("Search by tags")
                    if let selectedTagSuggestion {
                        Button {
                            Task { await store.toggleTagPinned(selectedTagSuggestion, query: tagSearchText) }
                        } label: {
                            Image(systemName: selectedTagSuggestion.pin ? "pin.fill" : "pin")
                                .rotationEffect(.degrees(selectedTagSuggestion.pin ? 0 : 90))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(selectedTagSuggestion.pin ? "Unpin tag" : "Pin tag")
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 8))

                Button {
                    Task { await store.togglePinFilter() }
                } label: {
                    Image(systemName: store.pinFilter ? "pin.fill" : "pin")
                        .font(.body.weight(.semibold))
                        .frame(width: 24, height: 24)
                }
                .buttonStyle(.bordered)
                .tint(store.pinFilter ? Color(red: 0.38, green: 0.49, blue: 0.64) : .secondary)
                .accessibilityLabel(store.pinFilter ? "Show all Logs" : "Show pinned Logs")
                .accessibilityValue(store.pinFilter ? "On" : "Off")
            }

            if isTagSearchFocused,
               (tagSearchText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                || store.activeTagFilter != tagSearchText.trimmingCharacters(in: .whitespacesAndNewlines)),
               !store.tagSuggestionOptions.isEmpty {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach(store.tagSuggestionOptions, id: \.id) { suggestion in
                            HStack(spacing: 8) {
                                Button {
                                    applyTagSuggestion(suggestion.name)
                                } label: {
                                    Label(suggestion.name, systemImage: "tag")
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)

                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                        }
                    }
                }
                .frame(maxHeight: 220)
                .scrollIndicators(.visible)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 8))
                .clipped()
                .padding(.top, 4)
            }
        }
        .zIndex(1)
        .padding(.horizontal, 16)
        .padding(.vertical, 4)
        .background(.background)
    }

    private func applyTagFilter(_ tag: String) {
        let filter = normalizedTagSearch(tag)
        tagSearchText = filter
        Task { await store.loadEntries(tag: filter) }
    }

    private func applyTagSuggestion(_ suggestion: String) {
        let previousTags = tagSearchText
            .split(separator: ",", omittingEmptySubsequences: false)
            .dropLast()
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        let filter = normalizedTagSearch((previousTags + [suggestion]).joined(separator: ", "))
        tagSearchText = "\(filter), "
        Task { await store.loadEntries(tag: filter) }
    }

    private func normalizedTagSearch(_ value: String) -> String {
        var tags: [String] = []
        for tag in value
            .split(separator: ",")
            .map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) })
            .filter({ !$0.isEmpty }) where !tags.contains(tag) {
            tags.append(tag)
        }
        return tags.joined(separator: ", ")
    }

    private var selectedTagSuggestion: TagSuggestion? {
        let normalized = normalizedTagSearch(tagSearchText)
        guard !normalized.contains(","), normalized == store.activeTagFilter else { return nil }
        return store.tagSuggestionOptions.first { $0.name == normalized }
    }
}

private struct EntryRow: View {
    @EnvironmentObject private var store: EntryStore
    let entry: Entry
    @State private var showingEdit = false
    @State private var showingJournal = false
    @State private var showingDeleteConfirmation = false
    @State private var errorMessage: String?

    private var entryJournal: SavedJournal {
        SavedJournal(
            id: entry.id,
            title: "Log \(entry.entryDate)",
            date: entry.entryDate,
            pin: false,
            filter: ["id": String(entry.id)],
            filterDescription: "Log \(entry.id)",
            createdAt: entry.createdAt ?? "",
            updatedAt: entry.updatedAtISO ?? "",
        )
    }

    var body: some View {
        HStack(spacing: 12) {
            if let imageURL = LazyLogAPI.imageURL(path: entry.coverThumbnailPath) {
                AsyncImage(url: imageURL) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    Color.secondary.opacity(0.15)
                }
                .frame(width: 72, height: 72)
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            VStack(alignment: .leading, spacing: 6) {
                MarkdownEntryText(text: entry.rawText, lineLimit: 3)
                HStack {
                    Text(entry.entryDate)
                    if !entry.tags.isEmpty {
                        Text(entry.tags.map(\.name).joined(separator: ", "))
                            .lineLimit(1)
                    }
                }
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)
        }
        .padding(.vertical, 6)
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            Button {
                showingDeleteConfirmation = true
            } label: {
                Image(systemName: "trash")
            }
            .tint(.red)
            .accessibilityLabel("Delete Log")

            Button {
                showingJournal = true
            } label: {
                Image(systemName: "book")
            }
            .tint(.purple)
            .accessibilityLabel("Open Journal View")

            Button {
                Task {
                    do {
                        _ = try await store.togglePin(entry)
                    } catch {
                        errorMessage = error.localizedDescription
                    }
                }
            } label: {
                Image(systemName: entry.pin ? "pin.fill" : "pin")
                    .rotationEffect(.degrees(entry.pin ? 0 : 90))
            }
            .tint(.orange)
            .accessibilityLabel(entry.pin ? "Unpin Log" : "Pin Log")

            Button {
                showingEdit = true
            } label: {
                Image(systemName: "pencil")
            }
            .tint(.blue)
            .accessibilityLabel("Edit Log")
        }
        .sheet(isPresented: $showingEdit) {
            EditEntryView(entry: entry) { _ in
                showingEdit = false
                Task { await store.loadEntries(tag: store.activeTagFilter) }
            }
        }
        .background {
            NavigationLink(
                destination: JournalView(journal: entryJournal),
                isActive: $showingJournal,
            ) {
                EmptyView()
            }
            .hidden()
        }
        .confirmationDialog("Move this Log to Trash?", isPresented: $showingDeleteConfirmation, titleVisibility: .visible) {
            Button("Move to Trash", role: .destructive) {
                Task {
                    do {
                        try await store.deleteEntry(entry)
                    } catch {
                        errorMessage = error.localizedDescription
                    }
                }
            }
            Button("Cancel", role: .cancel) { }
        }
        .alert("Log Error", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("OK") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }
}

private struct EntryDetailView: View {
    @EnvironmentObject private var store: EntryStore
    let entry: Entry
    @State private var loadedEntry: Entry?
    @State private var isLoading = false
    @State private var isUploading = false
    @State private var photoError: String?
    @State private var selectedPhoto: Photo?
    @State private var selectedPhotos: [PhotosPickerItem] = []
    @State private var showingEdit = false
    @State private var detailScrollPosition = ScrollPosition()

    private var displayedEntry: Entry { loadedEntry ?? entry }

    private var detailMetaView: some View {
        DetailDateEditor(entry: displayedEntry) { updatedEntry in
            loadedEntry = updatedEntry
        }
    }

    @ToolbarContentBuilder
    private var detailToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            PhotosPicker(selection: $selectedPhotos, maxSelectionCount: 10, matching: .images) {
                Label("Add Photos", systemImage: "photo.badge.plus")
                    .labelStyle(.iconOnly)
            }
            .accessibilityLabel("Add Photos to Log")
            .disabled(isUploading)
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button {
                showingEdit = true
            } label: {
                Label("Edit Log", systemImage: "pencil")
                    .labelStyle(.iconOnly)
            }
            .accessibilityLabel("Edit Log")
            .disabled(isUploading)
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 18) {
                    detailMetaView
                    DetailTagInlineEditor(entry: displayedEntry) { updatedEntry in
                        loadedEntry = updatedEntry
                    }
                    JournalRenderedContent(entry: displayedEntry) { photo in
                        selectedPhoto = photo
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .scrollIndicators(.visible)
            .scrollPosition($detailScrollPosition)

            if !displayedEntry.photos.isEmpty {
                Divider()
                ScrollView(.vertical) {
                    DetailPhotoOrderView(
                        photos: displayedEntry.photos,
                        onPhotoTap: { selectedPhoto = $0 },
                        onDeletePhoto: { photo in
                            Task { await deletePhoto(photo) }
                        },
                        onReorder: { orderedPhotos in
                            Task { await savePhotoOrder(orderedPhotos) }
                        },
                    )
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal)
                    .padding(.vertical, 10)
                }
                .frame(height: 260)
                .scrollIndicators(.visible)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .navigationTitle("Log")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $selectedPhoto) { photo in
            VStack(spacing: 16) {
                if let url = LazyLogAPI.imageURL(path: photo.filePath) {
                    AsyncImage(url: url) { image in
                        image.resizable().scaledToFit()
                    } placeholder: {
                        ProgressView()
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                Button("Close") { selectedPhoto = nil }
            }
            .padding()
            .presentationDetents([.medium, .large])
        }
        .toolbar { detailToolbar }
        .overlay {
            if isLoading && loadedEntry == nil { ProgressView() }
        }
        .task {
            guard loadedEntry == nil else { return }
            await reloadLocalEntry()
        }
        .onReceive(NotificationCenter.default.publisher(for: .localEntriesDidChange)) { _ in
            Task { await reloadLocalEntry() }
        }
        .alert("Photo Error", isPresented: Binding(
            get: { photoError != nil },
            set: { if !$0 { photoError = nil } }
        )) {
            Button("OK") { photoError = nil }
        } message: {
            Text(photoError ?? "")
        }
        .sheet(isPresented: $showingEdit) {
            EditEntryView(entry: displayedEntry) { updatedEntry in
                loadedEntry = updatedEntry
                showingEdit = false
            }
        }
        .onChange(of: selectedPhotos) { _, _ in
            Task { await addSelectedPhotos() }
        }
    }

    private var shareText: String {
        var value = "\(displayedEntry.entryDate)\n\n\(displayedEntry.rawText)"
        if !displayedEntry.tags.isEmpty {
            value += "\n\nTags: \(displayedEntry.tags.map(\.name).joined(separator: ", "))"
        }
        return value
    }

    private func reloadLocalEntry() async {
        isLoading = loadedEntry == nil
        if let localEntry = try? await DownloadedFavoriteStore.shared.entry(id: entry.id) {
            loadedEntry = localEntry
        } else if let pendingEntries = try? await LocalPendingStore.shared.pending(),
                  let pendingEntry = pendingEntries.first(where: { pending in pending.localID == entry.id }) {
            loadedEntry = pendingEntry.entry
        }
        isLoading = false
    }

        private func deletePhoto(_ photo: Photo) async {
            isUploading = true
            do {
            loadedEntry = try await store.deletePhoto(displayedEntry, photo: photo)
            } catch {
                photoError = error.localizedDescription
            }
            selectedPhoto = nil
            isUploading = false
        }

        private func addSelectedPhotos() async {
            guard !selectedPhotos.isEmpty else { return }
            isUploading = true
            let loaded = await withTaskGroup(of: (Int, Data?).self, returning: [(Int, Data?)].self) { group in
                for (index, item) in selectedPhotos.enumerated() {
                    group.addTask { (index, try? await item.loadTransferable(type: Data.self)) }
                }
                var result: [(Int, Data?)] = []
                for await item in group { result.append(item) }
                return result.sorted { $0.0 < $1.0 }
            }
            let images = loaded.compactMap(\.1)
            if !images.isEmpty {
                do {
                    loadedEntry = try await store.addPhotos(displayedEntry, images: images)
                } catch {
                    photoError = error.localizedDescription
                }
            }
            selectedPhotos = []
            isUploading = false
        }

        private func savePhotoOrder(_ orderedPhotos: [Photo]) async {
            guard orderedPhotos.map(\.id) != displayedEntry.photos.map(\.id) else { return }
            let previousScrollPoint = detailScrollPosition.point
            isUploading = true
            do {
                loadedEntry = try await store.reorderPhotos(displayedEntry, orderedPhotoIDs: orderedPhotos.map(\.id))
                if let previousScrollPoint {
                    await Task.yield()
                    detailScrollPosition.scrollTo(point: previousScrollPoint)
                }
            } catch {
                photoError = error.localizedDescription
            }
            isUploading = false
        }
}

private struct DetailDateEditor: View {
    @EnvironmentObject private var store: EntryStore
    let entry: Entry
    let onUpdate: (Entry) -> Void
    @State private var date: Date
    @State private var isSaving = false
    @State private var errorMessage: String?

    private static let formatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    init(entry: Entry, onUpdate: @escaping (Entry) -> Void) {
        self.entry = entry
        self.onUpdate = onUpdate
        _date = State(initialValue: Self.formatter.date(from: entry.entryDate) ?? Date())
    }

    var body: some View {
        DatePicker("", selection: $date, displayedComponents: .date)
            .labelsHidden()
            .disabled(isSaving)
            .onChange(of: date) { _, newDate in
                let value = Self.formatter.string(from: newDate)
                guard value != entry.entryDate, !isSaving else { return }
                Task {
                    isSaving = true
                    do {
                        let updated = try await store.updateEntry(
                            entry,
                            text: entry.rawText,
                            date: value,
                            tags: entry.tags.map(\.name).joined(separator: ", "),
                        )
                        onUpdate(updated)
                    } catch {
                        errorMessage = error.localizedDescription
                        date = Self.formatter.date(from: entry.entryDate) ?? date
                    }
                    isSaving = false
                }
            }
            .alert("Date Error", isPresented: Binding(
                get: { errorMessage != nil },
                set: { if !$0 { errorMessage = nil } }
            )) {
                Button("OK") { errorMessage = nil }
            } message: {
                Text(errorMessage ?? "")
            }
    }
}

private struct DetailTagInlineEditor: View {
    @EnvironmentObject private var store: EntryStore
    let entry: Entry
    let onUpdate: (Entry) -> Void
    @State private var newTag = ""
    @State private var suggestions: [String] = []
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(entry: Entry, onUpdate: @escaping (Entry) -> Void) {
        self.entry = entry
        self.onUpdate = onUpdate
    }

    private var currentQuery: String {
        newTag.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var tagNames: [String] {
        entry.tags.map(\.name)
    }

    private func addTag(_ suppliedName: String? = nil) {
        let name = (suppliedName ?? newTag).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty,
              !tagNames.contains(where: { $0.caseInsensitiveCompare(name) == .orderedSame }),
              !isSaving else { return }
        save(tags: tagNames + [name])
        newTag = ""
        suggestions = []
    }

    private func removeTag(_ name: String) {
        guard !isSaving else { return }
        save(tags: tagNames.filter { $0 != name })
    }

    private func save(tags: [String]) {
        isSaving = true
        Task {
            do {
                let updated = try await store.updateEntry(
                    entry,
                    text: entry.rawText,
                    date: entry.entryDate,
                    tags: tags.joined(separator: ", "),
                )
                onUpdate(updated)
            } catch {
                errorMessage = error.localizedDescription
            }
            isSaving = false
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        if tagNames.isEmpty {
                            Text("No tags")
                                .foregroundStyle(.secondary)
                        }
                        ForEach(tagNames, id: \.self) { tag in
                            HStack(spacing: 4) {
                                Text(tag)
                                Button {
                                    removeTag(tag)
                                } label: {
                                    Image(systemName: "xmark.circle.fill")
                                        .font(.caption)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("Remove tag \(tag)")
                            }
                            .padding(.horizontal, 9)
                            .padding(.vertical, 5)
                            .background(Color.accentColor.opacity(0.14), in: Capsule())
                        }
                    }
                }
                TextField("Add tag", text: $newTag)
                    .textInputAutocapitalization(.never)
                    .onSubmit { addTag() }
                    .frame(minWidth: 110, maxWidth: 170)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
            }

            if !suggestions.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(suggestions, id: \.self) { suggestion in
                            Button(suggestion) { addTag(suggestion) }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                        }
                    }
                }
            }
        }
        .task(id: currentQuery) {
            guard !currentQuery.isEmpty else {
                suggestions = []
                return
            }
            try? await Task.sleep(for: .milliseconds(150))
            guard !Task.isCancelled else { return }
            await store.loadTagSuggestions(for: currentQuery)
            suggestions = store.tagSuggestions.filter { suggestion in
                !tagNames.contains { tagName in
                    tagName.caseInsensitiveCompare(suggestion) == .orderedSame
                }
            }
        }
        .alert("Tag Error", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("OK") { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
    }
}

private struct EditEntryView: View {
    @EnvironmentObject private var store: EntryStore
    let entry: Entry
    let onSave: (Entry) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text: String
    @State private var textSelection: TextSelection?
    @State private var date: String
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(entry: Entry, onSave: @escaping (Entry) -> Void) {
        self.entry = entry
        self.onSave = onSave
        _text = State(initialValue: entry.rawText)
        _date = State(initialValue: entry.entryDate)
    }

    private var isValidDate: Bool {
        date.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil
    }

    private var dateBinding: Binding<Date> {
        Binding(
            get: { Self.entryDateFormatter.date(from: date) ?? Date() },
            set: { date = Self.entryDateFormatter.string(from: $0) },
        )
    }

    private static let entryDateFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    private func saveEntry() {
        Task {
            isSaving = true
            do {
                let normalizedText = normalizeImageHolders(text)
                let frontMatter = parseFrontMatterForSave(normalizedText)
                let updatedEntry = try await store.updateEntry(
                    entry,
                    text: frontMatter?.body ?? normalizedText,
                    date: frontMatter?.hasDate ? (frontMatter?.date ?? Self.entryDateFormatter.string(from: Date())) : date,
                    tags: frontMatter?.tags?.joined(separator: ", ") ?? entry.tags.map(\.name).joined(separator: ", "),
                )
                onSave(updatedEntry)
            } catch {
                errorMessage = error.localizedDescription
            }
            isSaving = false
        }
    }

    private func insertImageHolder() {
        let holder = "[img ]"
        let insertionRange: Range<String.Index>

        if let selection = textSelection,
           case let .selection(range) = selection.indices {
            insertionRange = range
        } else {
            insertionRange = text.endIndex..<text.endIndex
        }

        let insertionOffset = text.distance(from: text.startIndex, to: insertionRange.lowerBound)
        text.replaceSubrange(insertionRange, with: holder)
        let holderStart = text.index(text.startIndex, offsetBy: insertionOffset)
        let cursor = text.index(holderStart, offsetBy: holder.count - 1)
        textSelection = TextSelection(insertionPoint: cursor)
    }

    private func insertMarkdown(_ prefix: String, suffix: String = "") {
        let range: Range<String.Index>
        if let selection = textSelection,
           case let .selection(selectedRange) = selection.indices {
            range = selectedRange
        } else {
            range = text.endIndex..<text.endIndex
        }

        let startOffset = text.distance(from: text.startIndex, to: range.lowerBound)
        let selectedText = String(text[range])
        let replacement = "\(prefix)\(selectedText)\(suffix)"
        text.replaceSubrange(range, with: replacement)
        let cursorOffset = startOffset + (selectedText.isEmpty ? prefix.count : replacement.count)
        textSelection = TextSelection(insertionPoint: text.index(text.startIndex, offsetBy: cursorOffset))
    }

    private func insertLinePrefix(_ prefix: String) {
        let cursorOffset: Int
        if let selection = textSelection,
           case let .selection(range) = selection.indices {
            cursorOffset = text.distance(from: text.startIndex, to: range.lowerBound)
        } else {
            cursorOffset = text.count
        }

        let beforeCursor = String(text.prefix(cursorOffset))
        let lineStartOffset = beforeCursor.lastIndex(of: "\n").map {
            beforeCursor.distance(from: beforeCursor.startIndex, to: $0) + 1
        } ?? 0
        let lineStart = text.index(text.startIndex, offsetBy: lineStartOffset)
        text.insert(contentsOf: prefix, at: lineStart)
        textSelection = TextSelection(insertionPoint: text.index(text.startIndex, offsetBy: cursorOffset + prefix.count))
    }

    private func insertTextBlock() {
        let selectionRange: Range<String.Index>?
        if let selection = textSelection,
           case let .selection(range) = selection.indices {
            selectionRange = range
        } else {
            selectionRange = nil
        }

        let cursor = selectionRange?.lowerBound ?? text.endIndex
        let beforeCursor = String(text[..<cursor])
        let lineStartOffset = beforeCursor.lastIndex(of: "\n").map {
            beforeCursor.distance(from: beforeCursor.startIndex, to: $0) + 1
        } ?? 0
        let lineStart = text.index(text.startIndex, offsetBy: lineStartOffset)
        let lineEnd = text[lineStart...].firstIndex(of: "\n") ?? text.endIndex
        let contentEnd: String.Index
        if let selectionRange {
            contentEnd = text[selectionRange.upperBound...].firstIndex(of: "\n") ?? text.endIndex
        } else {
            contentEnd = lineEnd
        }
        let content = String(text[lineStart..<contentEnd])
        let replacement = "```text\n\(content)\n```"
        text.replaceSubrange(lineStart..<contentEnd, with: replacement)
        textSelection = TextSelection(insertionPoint: text.index(lineStart, offsetBy: "```text\n".count))
    }

    private var markdownToolbar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                Button { insertLinePrefix("### ") } label: {
                    Text("H").fontWeight(.bold)
                }
                .accessibilityLabel("Heading")

                Button { insertMarkdown("**", suffix: "**") } label: {
                    Text("B").fontWeight(.bold)
                }
                .accessibilityLabel("Bold")

                Button { insertMarkdown("*", suffix: "*") } label: {
                    Text("I").italic()
                }
                .accessibilityLabel("Italic")

                Button { insertLinePrefix("- ") } label: {
                    Image(systemName: "list.bullet")
                }
                .accessibilityLabel("Bulleted list")

                Button { insertLinePrefix("1. ") } label: {
                    Image(systemName: "list.number")
                }
                .accessibilityLabel("Numbered list")

                Button { insertLinePrefix("> ") } label: {
                    Image(systemName: "text.quote")
                }
                .accessibilityLabel("Quote")

                Button { insertTextBlock() } label: {
                    Image(systemName: "text.append")
                }
                .accessibilityLabel("Text block")

                Button { insertImageHolder() } label: {
                    Image(systemName: "photo")
                }
                .accessibilityLabel("Insert image holder")
            }
            .buttonStyle(.bordered)
            .controlSize(.small)
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .center, spacing: 12) {
                    DatePicker("", selection: dateBinding, displayedComponents: .date)
                        .labelsHidden()
                        .datePickerStyle(.compact)
                        .frame(width: 150, alignment: .leading)
                        .background(Color.white, in: RoundedRectangle(cornerRadius: 10))
                        .environment(\.colorScheme, .light)
                    Spacer(minLength: 8)
                    Text("Tags")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.secondary)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 10) {
                            if entry.tags.isEmpty {
                                Text("No tags")
                                    .foregroundStyle(.secondary)
                            }
                            ForEach(entry.tags, id: \.name) { tag in
                                Text(tag.name)
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 5)
                                    .background(Color.secondary.opacity(0.12), in: Capsule())
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(Color(uiColor: .systemGroupedBackground))
                Divider()
                    .frame(maxWidth: .infinity)
                VStack(alignment: .leading, spacing: 8) {
                    Text("Description")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    markdownToolbar
                    TextEditor(text: $text, selection: $textSelection)
                        .frame(height: 360)
                        .layoutPriority(1)
                        .scrollContentBackground(.hidden)
                        .background(Color.white)
                        .foregroundStyle(.black)
                        .environment(\.colorScheme, .light)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .overlay {
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(Color.black.opacity(0.1), lineWidth: 1)
                        }
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 12)
                .background(Color(uiColor: .systemGroupedBackground))
                if !entry.photos.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Images")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.secondary)
                        let columns = [GridItem(.adaptive(minimum: 84, maximum: 84), spacing: 8)]
                        LazyVGrid(columns: columns, spacing: 8) {
                            ForEach(Array(entry.photos.enumerated()), id: \.element.id) { index, photo in
                                ZStack(alignment: .topLeading) {
                                    if let url = LazyLogAPI.imageURL(path: photo.thumbnailPath ?? photo.filePath) {
                                        AsyncImage(url: url) { image in
                                            image.resizable().scaledToFill()
                                        } placeholder: {
                                            Color.secondary.opacity(0.12)
                                        }
                                        .frame(width: 72, height: 72)
                                        .clipped()
                                        .clipShape(RoundedRectangle(cornerRadius: 8))
                                    }
                                    Text("\(index + 1)")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(.white.opacity(0.68))
                                        .shadow(color: .black.opacity(0.7), radius: 2, x: 0, y: 1)
                                        .padding(6)
                                        .zIndex(2)
                                }
                                .frame(height: 84)
                                .padding(6)
                                .background(Color(uiColor: .systemGray6), in: RoundedRectangle(cornerRadius: 10))
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 12)
                }
                }
                .background(Color(uiColor: .systemGroupedBackground))
                .padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color(uiColor: .systemGroupedBackground))
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .navigationTitle("Edit Log")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { saveEntry() }
                        .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !isValidDate || isSaving)
                }
            }
            .overlay {
                if isSaving { ProgressView().controlSize(.large) }
            }
            .alert("Save Error", isPresented: Binding(
                get: { errorMessage != nil },
                set: { if !$0 { errorMessage = nil } }
            )) {
                Button("OK") { errorMessage = nil }
            } message: {
                Text(errorMessage ?? "")
            }
            .presentationBackground(Color(uiColor: .systemGroupedBackground))
        }
    }

}

private struct PhotoGallery: View {
    let photos: [Photo]
    let onPhotoTap: (Photo) -> Void

    var body: some View {
        Group {
            if !photos.isEmpty {
                ScrollView(.horizontal, showsIndicators: true) {
                    LazyHStack(spacing: 12) {
                        ForEach(photos) { photo in
                            PhotoTile(photo: photo) { onPhotoTap(photo) }
                        }
                    }
                }
                .frame(height: 300)
            }
        }
    }
}

private struct PhotoTile: View {
    let photo: Photo
    let onTap: () -> Void

    var body: some View {
        Group {
            if let imageURL = LazyLogAPI.imageURL(path: photo.filePath) {
                AsyncImage(url: imageURL) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    ProgressView()
                }
                .frame(width: 300, height: 300)
                .background(Color.secondary.opacity(0.12))
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .contentShape(RoundedRectangle(cornerRadius: 10))
                .onTapGesture { onTap() }
            }
        }
    }
}

private struct NewEntryView: View {
    @EnvironmentObject private var store: EntryStore
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var date: String
    @State private var isSaving = false

    private static let entryDateFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    init() {
        _date = State(initialValue: Self.entryDateFormatter.string(from: Date()))
    }

    private func saveEntry() {
        Task {
            isSaving = true
            let location = await LocationCaptureService.shared.capture()
            let normalizedText = normalizeImageHolders(text)
            let frontMatter = parseFrontMatterForSave(normalizedText)
            if await store.createEntry(
                text: frontMatter?.body ?? normalizedText,
                date: frontMatter?.hasDate ? (frontMatter?.date ?? Self.entryDateFormatter.string(from: Date())) : date,
                tags: frontMatter?.tags?.joined(separator: ", ") ?? "",
                images: [],
                location: location,
            ) {
                dismiss()
            }
            isSaving = false
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    Text("New Log")
                        .font(.headline)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button("Cancel") { dismiss() }
                        .buttonStyle(.bordered)
                    Button("Save") {
                        saveEntry()
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSaving)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 8)
                .background(Color(uiColor: .systemGroupedBackground))
                Divider()

                VStack(alignment: .leading, spacing: 8) {
                    Text("Description")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.secondary)
                    TextEditor(text: $text)
                        .frame(maxWidth: .infinity)
                        .frame(height: 360)
                        .scrollContentBackground(.hidden)
                        .background(Color.white)
                        .foregroundStyle(.black)
                        .environment(\.colorScheme, .light)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                        .overlay {
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(Color.black.opacity(0.1), lineWidth: 1)
                        }
                }
                .padding(.horizontal, 16)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            }
            .toolbar(.hidden, for: .navigationBar)
            .presentationBackground(Color(uiColor: .systemGroupedBackground))
            .overlay {
                if isSaving { ProgressView().controlSize(.large) }
            }
        }
    }
}
