import SwiftUI

@main
struct LazyLogApp: App {
    @StateObject private var store = EntryStore()

    init() {
        Task {
            do {
                try await LocalDatabase.shared.initialize()
            } catch {
                // The existing Server-backed app remains available while the
                // local database foundation is being introduced.
                print(error.localizedDescription)
            }
        }
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(store)
        }
    }
}
