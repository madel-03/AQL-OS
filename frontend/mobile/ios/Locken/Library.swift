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

    static func saved(owner: String) throws -> [Lecture] {
        let files = try FileManager.default.contentsOfDirectory(at:directory(owner), includingPropertiesForKeys:nil)
        return try files.filter { $0.pathExtension == "json" }.map {
            try JSONDecoder().decode(Lecture.self, from: Data(contentsOf:$0))
        }
    }
}

struct LibraryView: View {
    @EnvironmentObject private var account: Account
    @Environment(\.scenePhase) private var phase
    @State private var lectures = false
    @State private var items: [Research] = []
    @State private var saved: [Lecture] = []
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
        Button { select = true } label: {
            Label(file?.name ?? account.t("اختر محاضرة PDF أو PPTX", "Choose PDF or PPTX"), systemImage:"doc.badge.plus")
        }.disabled(busy)
        if file != nil {
            Text(account.t("سيُرسل الملف للتحليل السحابي. تُحفظ المذكرة على هذا الجهاز.",
                           "Cloud analysis uploads the file. Notes are saved on this device.")).font(.footnote)
            Button(account.t("إرسال وتحليل", "Upload and analyze")) { Task { await analyze() } }
                .buttonStyle(GoldButton()).disabled(busy)
        }
        ForEach(saved) { lecture in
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
                saved = try Lecture.saved(owner: account.user?.id ?? "")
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

    @MainActor private func analyze() async {
        guard !busy, let file, let owner = account.user?.id else { return }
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
                    let record = Lecture(id:UUID(), name:file.name, notes:result)
                    try record.store(owner:owner)
                    saved.insert(record, at:0)
                    self.file = nil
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
