import SwiftUI

struct Todo: Decodable, Identifiable {
    let id: UUID
    let title: String
    let due_date: String?
    let completed: Bool
}

@MainActor
final class WorkStore: ObservableObject {
    private struct ListResponse: Decodable { let tasks: [Todo] }
    private struct Change: Decodable { let task: Todo }
    @Published var items: [Todo] = []
    @Published var loading = false
    @Published var problem: String?
    var todo: [Todo] { items.filter { !$0.completed } }

    func refresh(_ account: Account) async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let result: ListResponse = try await account.get("tasks")
            items = result.tasks
            problem = nil
        } catch { problem = account.message(error) }
    }

    func change(_ account: Account, id: UUID, title: String? = nil, completed: Bool = false) async -> Bool {
        guard !loading else { return false }
        loading = true
        defer { loading = false }
        do {
            let key = id.uuidString.lowercased()
            let response: Change
            if let title {
                response = try await account.get("tasks", method:"POST", json:["id":key, "title":title])
            } else {
                response = try await account.get("tasks/" + key, method:"PATCH", json:["completed":completed])
            }
            if let index = items.firstIndex(where: { $0.id == id }) { items[index] = response.task }
            else { items.insert(response.task, at: 0) }
            problem = nil
            return true
        } catch {
            problem = account.message(error)
            return false
        }
    }
}

private struct Appointment: Decodable, Identifiable {
    struct Start: Decodable {
        let date: String?
        let dateTime: String?
    }
    let id: String
    let title: String
    let start: Start
    var when: String {
        if let value = start.dateTime, let time = ISO8601DateFormatter().date(from: value) {
            return time.formatted(date:.abbreviated, time:.shortened)
        }
        return start.date ?? start.dateTime ?? ""
    }
}

struct WorkspaceView: View {
    @EnvironmentObject private var account: Account
    @Environment(\.scenePhase) private var phase
    @ObservedObject var work: WorkStore
    @State private var title = ""
    @State private var newID = UUID()
    @State private var calendar = false
    @State private var events: [Appointment] = []
    @State private var calendarError: String?
    @State private var connected = false
    @State private var syncing = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Picker(account.t("عرض", "Show"), selection: $calendar) {
                        Text(account.t("مهامي", "Tasks")).tag(false)
                        Text(account.t("التقويم", "Calendar")).tag(true)
                    }.pickerStyle(.segmented)
                    if calendar { agenda } else { tasks }
                }.padding(18)
            }
            .refreshable { await refresh() }
            .scrollDismissesKeyboard(.interactively)
            .canvas()
            .navigationTitle(account.t("يومي", "Today"))
            .task(id: calendar) { await refresh() }
            .onChange(of: phase) { state in
                if state == .active && calendar { Task { await refresh() } }
            }
        }
    }

    private var tasks: some View {
        VStack(alignment:.leading, spacing:14) {
            HStack {
                TextField(account.t("مهمة جديدة", "New task"), text:$title)
                    .onChange(of: title) { _ in newID = UUID() }
                Button(account.t("إضافة", "Add")) {
                    let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
                    Task { if await work.change(account, id:newID, title:name) { title = "" } }
                }
                .disabled(title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || title.count > 200)
            }.card()
            if let error = work.problem { Text(error).foregroundStyle(Color.mist) }
            if work.loading { ProgressView() }
            ForEach(work.items) { item in
                Button {
                    Task { _ = await work.change(account, id:item.id, completed:!item.completed) }
                } label: {
                    HStack {
                        Image(systemName: item.completed ? "checkmark.circle.fill" : "circle").foregroundStyle(Color.brass)
                        VStack(alignment:.leading) {
                            Text(item.title).strikethrough(item.completed)
                            if let due = item.due_date { Text(due).font(.caption).foregroundStyle(Color.mist) }
                        }
                        Spacer()
                    }.card()
                }.buttonStyle(.plain)
            }
        }.disabled(work.loading)
    }

    @ViewBuilder private var agenda: some View {
        if syncing { ProgressView() }
        else if let calendarError { Text(calendarError) }
        else if !connected {
            Button(account.t("ربط التقويم", "Connect calendar")) { Task { await connect() } }
                .buttonStyle(GoldButton())
        } else if events.isEmpty {
            Text(account.t("ما عندك مواعيد خلال الأسبوعين الجايين.", "No appointments in the next two weeks."))
        } else {
            ForEach(events) { event in
                VStack(alignment:.leading, spacing:6) {
                    Text(event.title).font(.headline)
                    Text(event.when).foregroundStyle(Color.mist)
                }.frame(maxWidth:.infinity, alignment:.leading).card()
            }
        }
    }

    private struct Status: Decodable { let connected: Bool }
    private struct Feed: Decodable { let events: [Appointment] }
    private struct Connect: Decodable { let url: URL }

    @MainActor private func refresh() async {
        if !calendar { await work.refresh(account); return }
        guard !syncing else { return }
        syncing = true
        defer { syncing = false }
        do {
            let status: Status = try await account.get("calendar/status")
            connected = status.connected
            if connected {
                let feed: Feed = try await account.get("calendar/events")
                events = feed.events
            }
            calendarError = nil
        } catch { calendarError = account.message(error) }
    }

    @MainActor private func connect() async {
        do {
            let connection: Connect = try await account.get("calendar/connect", method:"POST")
            guard connection.url.scheme == "https", connection.url.host == account.config?.api.host else {
                throw ClientError.configuration
            }
            _ = await UIApplication.shared.open(connection.url)
        } catch { account.error = account.message(error) }
    }
}
