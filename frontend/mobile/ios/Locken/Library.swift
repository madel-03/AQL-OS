import SwiftUI
import UniformTypeIdentifiers

private struct Research: Decodable, Identifiable {
    let id: UUID
    let topic: String
    let status: String
    let report: String?
    var running: Bool { !["failed", "completed"].contains(status) }
}

private struct Notes: Codable {
    let summary: String
    let explanation: String
    let questions: String
}

private struct Lecture: Identifiable, Codable {
    let id: UUID
    let name: String
    let notes: Notes
    let savedAt: Date? // Older local notes have no date.

    static func directory(_ owner: String) throws -> URL {
        guard let user = UUID(uuidString: owner) else { throw ClientError.invalid }
        let storage = try FileManager.default.url(for: .applicationSupportDirectory, in:.userDomainMask,
                                                  appropriateFor:nil, create:true)
        var folder = storage.appendingPathComponent(user.uuidString, isDirectory:true)
        try FileManager.default.createDirectory(at:folder, withIntermediateDirectories:true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        return folder
    }

    func store(owner: String) throws {
        let file = try Self.directory(owner).appendingPathComponent(id.uuidString + ".json")
        try JSONEncoder().encode(self).write(to:file, options:[.atomic, .completeFileProtection])
    }

    static func saved(owner: String) throws -> (items: [Lecture], unreadable: Int) {
        let files = try FileManager.default.contentsOfDirectory(at:directory(owner), includingPropertiesForKeys:nil)
        var items: [Lecture] = []
        var unreadable = 0
        for url in files where url.pathExtension == "json" {
            do {
                let item = try JSONDecoder().decode(Lecture.self, from: Data(contentsOf:url))
                items.append(item)
            } catch { unreadable += 1 }
        }
        items.sort { ($0.savedAt ?? .distantPast) > ($1.savedAt ?? .distantPast) }
        return (items, unreadable)
    }
}

struct LibraryView: View {
    @EnvironmentObject private var account: Account
    @Environment(\.scenePhase) private var phase
    @State private var lectures = false
    @State private var items: [Research] = []
    @State private var saved: [Lecture] = []
    @State private var pendingSave: Lecture?
    @State private var confirmDiscard = false

    private var available: [Lecture] {
        guard let pendingSave else { return saved }
        return [pendingSave] + saved.filter { $0.id != pendingSave.id }
    }
    @State private var topic = ""
    @State private var busy = false
    @State private var notice: String?
    @State private var select = false
    @State private var file: Attachment?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment:.leading, spacing:16) {
                    Picker(account.t("المكتبة", "Library"), selection:$lectures) {
                        Text(account.t("البحث", "Research")).tag(false)
                        Text(account.t("محاضراتي", "Lectures")).tag(true)
                    }.pickerStyle(.segmented)
                    if busy { ProgressView() }
                    if let notice { Text(notice).font(.footnote).foregroundStyle(Color.mist) }
                    if lectures { study } else { reports }
                }.padding(18)
            }
            .canvas()
            .navigationTitle(account.t("المكتبة", "Library"))
            .refreshable { await refresh() }
            .task(id: lectures) { await refresh() }
            .task(id: phase) {
                guard phase == .active else { return }
                while !Task.isCancelled {
                    do { try await Task.sleep(nanoseconds: 10_000_000_000) } catch { return }
                    if !lectures && !busy && items.contains(where: { $0.running }) { await refresh() }
                }
            }
            .fileImporter(isPresented:$select, allowedContentTypes:[.pdf, UTType(filenameExtension:"pptx") ?? .data]) { result in
                do { file = try Attachment.read(result.get()) }
                catch { account.error = account.message(error) }
            }
        }
    }

    @ViewBuilder private var reports: some View {
        VStack(spacing:14) {
            TextField(account.t("اكتب موضوع البحث", "Research topic"), text:$topic, axis:.vertical)
                .lineLimit(2...5)
            Button(account.t("ابدأ البحث", "Start research")) { Task { await create() } }
                .buttonStyle(GoldButton())
                .disabled(topic.trimmingCharacters(in:.whitespacesAndNewlines).count < 3 || topic.count > 500)
        }.card().disabled(busy)
        ForEach(items) { report in
            NavigationLink {
                ReportView(item:report)
            } label: {
                HStack {
                    Image(systemName:report.running ? "clock" : report.status == "completed" ? "doc.text" : "exclamationmark.circle")
                        .foregroundStyle(Color.brass)
                    Text(report.topic).multilineTextAlignment(.leading)
                    Spacer()
                    if report.running { ProgressView() }
                    else { Image(systemName:"chevron.forward") }
                }.card()
            }
            .buttonStyle(.plain).disabled(report.running)
        }
    }

    @ViewBuilder private var study: some View {
        if let pending = pendingSave {
            VStack(alignment: .leading, spacing: 12) {
                Text(account.t("المذكرة جاهزة لكن تعذّر حفظها. أعد الحفظ أو افتحها لمشاركة نسخة قبل إغلاق التطبيق.",
                               "Notes are ready but unsaved. Retry or open them to share a copy before closing the app."))
                Button(account.t("أعد الحفظ على الجهاز", "Retry local save")) {
                    if let owner = account.user?.id { persist(pending, owner:owner) }
                }.buttonStyle(GoldButton())
                Button(account.t("تجاهل المذكرة", "Discard notes")) { confirmDiscard = true }
                    .confirmationDialog(account.t("تجاهل المذكرة غير المحفوظة؟", "Discard these unsaved notes?"),
                                        isPresented:$confirmDiscard, titleVisibility:.visible) {
                        Button(account.t("تجاهل", "Discard"), role:.destructive) { pendingSave = nil }
                    }
            }.card().disabled(busy)
        }
        Button { select = true } label: {
            Label(file?.name ?? account.t("اختر محاضرة PDF أو PPTX", "Choose PDF or PPTX"), systemImage:"doc.badge.plus")
        }.disabled(busy || pendingSave != nil)
        if file != nil {
            Text(account.t("سيُرسل الملف للتحليل السحابي. تُحفظ المذكرة على هذا الجهاز.",
                           "Cloud analysis uploads the file. Notes are saved on this device.")).font(.footnote)
            Button(account.t("إرسال وتحليل", "Upload and analyze")) { Task { await analyze() } }
                .buttonStyle(GoldButton()).disabled(busy)
        }
        ForEach(available) { lecture in
            NavigationLink {
                ScrollView {
                    VStack(alignment:.leading, spacing:16) {
                        Text(account.t("الخلاصة", "Summary")).font(.headline).foregroundStyle(Color.brass)
                        Text(verbatim:lecture.notes.summary)
                        Text(account.t("الشرح", "Explanation")).font(.headline).foregroundStyle(Color.brass)
                        Text(verbatim:lecture.notes.explanation)
                        Text(account.t("أسئلة المراجعة", "Review questions")).font(.headline).foregroundStyle(Color.brass)
                        Text(verbatim:lecture.notes.questions)
                        ShareLink(item:[lecture.notes.summary,lecture.notes.explanation,lecture.notes.questions].joined(separator:"\n\n"))
                    }.textSelection(.enabled).padding()
                }.canvas().navigationTitle(lecture.name).navigationBarTitleDisplayMode(.inline)
            } label: {
                Label(lecture.name, systemImage:"book.closed").frame(maxWidth:.infinity, alignment:.leading).card()
            }
        }
    }

    private struct Reports: Decodable { let tasks: [Research] }
    private struct Created: Decodable { let id: UUID }
    private struct Update: Decodable { let result: Notes?; let error: String? }

    @MainActor private func refresh() async {
        notice = nil
        do {
            if lectures {
                let library = try Lecture.saved(owner: account.user?.id ?? "")
                saved = library.items
                if library.unreadable > 0 {
                    notice = account.t("تعذّرت قراءة بعض المذكرات. ما زالت ملفاتها محفوظة على الجهاز.",
                                       "Some notes could not be read. Their files are still on this device.")
                }
            } else {
                let response: Reports = try await account.get("research")
                items = response.tasks
            }
        } catch { if !Task.isCancelled { notice = account.message(error) } }
    }

    @MainActor private func create() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let _: Created = try await account.get("research", method:"POST", json:["topic":topic, "lang":account.lang])
            topic = ""
            await refresh()
        } catch { account.error = account.message(error) }
    }

    @MainActor private func persist(_ record: Lecture, owner: String) {
        guard account.user?.id == owner else { return }
        do {
            try record.store(owner:owner)
            saved.removeAll { $0.id == record.id }
            saved.insert(record, at:0)
            pendingSave = nil
        } catch { pendingSave = record }
    }

    @MainActor private func analyze() async {
        guard !busy, pendingSave == nil, let file, let owner = account.user?.id else { return }
        busy = true
        defer { busy = false }
        do {
            let bytes = try await account.data("lectures/analyze?language=" + account.lang,
                method:"POST", body:file.bytes, type:"application/octet-stream",
                headers:["X-Lecture-Name":Attachment.header(file.name)])
            for line in bytes.split(separator: 10).reversed() {
                let update = try JSONDecoder().decode(Update.self, from: Data(line))
                if update.error != nil { throw ClientError.unavailable }
                if let result = update.result {
                    guard account.user?.id == owner else { return }
                    let record = Lecture(id:UUID(), name:file.name, notes:result, savedAt:Date())
                    self.file = nil
                    persist(record, owner:owner)
                    return
                }
            }
            throw ClientError.unavailable
        } catch { account.error = account.message(error) }
    }
}

private struct ReportView: View {
    @EnvironmentObject private var account: Account
    let item: Research
    @State private var report: String?
    @State private var file: URL?
    @State private var busy = false
    private var route: String { "research/" + item.id.uuidString.lowercased() }

    var body: some View {
        ScrollView {
            VStack(alignment:.leading, spacing:16) {
                Text(item.topic).font(.title2.bold())
                if let report {
                    HStack {
                        Button("PDF") { Task { await exportFile("pdf") } }
                        Button("Word") { Task { await exportFile("docx") } }
                        if busy { ProgressView() }
                        if let file { ShareLink(item:file) }
                    }.disabled(busy)
                    Text(verbatim:report).textSelection(.enabled)
                } else if item.status == "failed" {
                    Text(account.t("تعذّر إكمال البحث.", "Research could not be completed."))
                } else { ProgressView() }
            }.padding()
        }
        .canvas()
        .task {
            guard item.status == "completed" else { return }
            do {
                let result: Research = try await account.get(route)
                report = result.report
            } catch { if !Task.isCancelled { account.error = account.message(error) } }
        }
        .onDisappear { if let file { try? FileManager.default.removeItem(at:file) } }
    }

    @MainActor private func exportFile(_ format: String) async {
        busy = true
        defer { busy = false }
        do {
            let bytes = try await account.data(route + "/export?format=" + format)
            let location = FileManager.default.temporaryDirectory
                .appendingPathComponent("Locken-" + UUID().uuidString + "." + format)
            try bytes.write(to:location, options:[.atomic, .completeFileProtection])
            if let file { try? FileManager.default.removeItem(at:file) }
            file = location
        } catch { account.error = account.message(error) }
    }
}
