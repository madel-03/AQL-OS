import SwiftUI
import UniformTypeIdentifiers

struct Attachment {
    let name: String
    let bytes: Data

    static func read(_ url: URL) throws -> Attachment {
        let access = url.startAccessingSecurityScopedResource()
        defer { if access { url.stopAccessingSecurityScopedResource() } }
        let limit = 12 * 1024 * 1024
        guard let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 0, size <= limit
        else { throw ClientError.tooLarge }
        let bytes = try Data(contentsOf: url)
        guard bytes.count <= limit else { throw ClientError.tooLarge }
        return Attachment(name: url.lastPathComponent, bytes: bytes)
    }

    static func header(_ value: String) -> String {
        value.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
    }
}

private struct Source: Decodable {
    let title: String?
    let url: String?
}
private struct Line: Identifiable {
    let id = UUID()
    let mine: Bool
    let text: String
    var links: [Source] = []
}
private struct History: Decodable {
    struct Entry: Decodable { let role: String; let content: String }
    let messages: [Entry]
}
private struct Answer: Decodable {
    let reply: String
    let results: [Source]?
    let searchQuery: String?
    let partial: Bool?
    let memorySuggestion: String?
}
private struct Transcript: Decodable { let text: String }

struct AssistantView: View {
    @EnvironmentObject private var account: Account
    @Environment(\.scenePhase) private var phase
    @Binding var draft: String
    @StateObject private var voice = Voice()
    @State private var lines: [Line] = []
    @State private var busy = false
    @State private var ready = false
    @State private var attachment: Attachment?
    @State private var picker = false
    @State private var search = ""
    @State private var reviewed = false
    @State private var recordingResult = false
    @State private var visible = false
    @FocusState private var focus: Bool

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(spacing: 15) {
                            if lines.isEmpty && ready {
                                Orb()
                                Text(account.t("وش في بالك؟", "What’s on your mind?")).font(.title2)
                            }
                            ForEach(lines) { line in bubble(line).id(line.id) }
                            if busy || !ready { ProgressView().padding() }
                            Color.clear.frame(height: 1).id("end")
                        }.padding(16)
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onChange(of: lines.count) { _ in
                        withAnimation { proxy.scrollTo("end", anchor: .bottom) }
                    }
                }
                composer
            }
            .canvas()
            .navigationTitle(account.t("المساعد", "Assistant"))
            .navigationBarTitleDisplayMode(.inline)
            .task {
                guard !ready else { return }
                do {
                    let history: History = try await account.get("chat")
                    lines = history.messages.map { Line(mine: $0.role == "user", text: Self.clean($0.content)) }
                } catch { if !Task.isCancelled { account.error = account.message(error) } }
                ready = true
            }
            .onChange(of: phase) { newPhase in if newPhase == .background { voice.cancel() } }
            .onAppear { visible = true }
            .onDisappear { voice.cancel(); visible = false }
            .onChange(of: draft) { value in
                if value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { recordingResult = false }
            }
            .fileImporter(isPresented: $picker, allowedContentTypes: [.pdf, .image, .plainText, .json, .commaSeparatedText, UTType(filenameExtension: "pptx") ?? .data]) { result in
                do { attachment = try Attachment.read(result.get()) }
                catch { account.error = account.message(error) }
            }
        }
    }

    private static func clean(_ text: String) -> String {
        text.replacingOccurrences(of: "【[0-9]+†L[0-9]+(?:-L?[0-9]+)?】", with: "", options: .regularExpression)
    }

    private func bubble(_ line: Line) -> some View {
        HStack {
            if line.mine { Spacer(minLength: 30) }
            VStack(alignment: .leading, spacing: 10) {
                Text(verbatim: line.text).textSelection(.enabled)
                ForEach(line.links.indices, id: \.self) { index in
                    let item = line.links[index]
                    if let link = URL(string: item.url ?? ""), link.scheme == "https", let host = link.host {
                        Link(item.title ?? host, destination: link).font(.footnote).foregroundStyle(Color.brass)
                    }
                }
                if !line.mine {
                    Button { voice.read(line.text, inEnglish: account.english) } label: {
                        Label(account.t("استمع أو أوقف", "Listen or stop"), systemImage:"speaker.wave.2").font(.caption)
                    }.disabled(voice.hasRecording || voice.listening || voice.starting)
                }
            }
            .padding(14)
            .background(line.mine ? Color.brass.opacity(0.16) : Color.panel, in: RoundedRectangle(cornerRadius: 16))
            if !line.mine { Spacer(minLength: 18) }
        }
    }

    private var composer: some View {
        VStack(alignment:.leading, spacing: 10) {
            if voice.listening {
                HStack {
                    Label(account.t("أنتظر «يا لوكين»", "Listening for “Hey Locken”"), systemImage: "waveform")
                    Spacer()
                    Button(account.t("إيقاف", "Stop")) { voice.cancel() }
                }
            } else if attachment == nil && !voice.hasRecording && !voice.starting && trimmed.isEmpty {
                Button { Task { await startWake() } } label: {
                    Label(account.t("فعّل نداء «يا لوكين»", "Enable “Hey Locken”"), systemImage: "waveform")
                }.disabled(busy || !ready)
                Text(account.t("قل النداء وسؤالك معًا. قد يُعالج الصوت سحابيًا قبل النداء. يتوقف بعد ٤٥ ثانية أو عند مغادرة المحادثة.",
                               "Say the phrase and question together. Speech may be processed online before the phrase. Stops after 45 seconds or when you leave."))
                    .font(.caption).foregroundStyle(Color.mist)
            }
            if let file = attachment {
                HStack {
                    Text(file.name).lineLimit(1)
                    Spacer()
                    Button { attachment = nil } label: { Image(systemName:"xmark.circle") }
                }
                Toggle(account.t("أوافق على إرسال الملف للتحليل السحابي", "Allow cloud analysis of this file"), isOn: $reviewed)
                    .font(.footnote)
            } else if voice.hasRecording {
                if busy {
                    ProgressView(account.t("جارٍ تحويل الصوت إلى نص…", "Transcribing…"))
                } else if voice.clip == .ready {
                    Text(account.t("توقف المايك. التسجيل جاهز للتحويل.", "Microphone off. Recording ready for transcription."))
                        .font(.footnote)
                } else {
                    Label(account.t("جارٍ التسجيل · حتى ٩٠ ثانية", "Recording · up to 90 seconds"), systemImage:"waveform")
                        .font(.footnote)
                }
                HStack {
                    Button(account.t("إلغاء", "Cancel")) { voice.cancel() }
                    Spacer()
                    Button(account.t("حوّل إلى نص للمراجعة", "Transcribe for review")) { Task { await transcribe() } }
                }.disabled(busy)
                Text(account.t("سيرسل التسجيل للتحليل السحابي فقط عند اختيار التحويل.",
                               "Only transcription sends audio to the cloud.")).font(.caption)
            } else if recordingResult {
                Text(account.t("راجع النص قبل إرساله.", "Review the text before sending.")).font(.footnote)
            }
            HStack(alignment:.bottom, spacing: 12) {
                Button { reviewed = false; picker = true } label: { Image(systemName:"paperclip") }
                    .accessibilityLabel(account.t("إرفاق ملف", "Attach file"))
                TextField(account.t("رسالتك", "Message"), text: $draft, axis: .vertical)
                    .lineLimit(1...5).focused($focus)
                if attachment == nil {
                    Button { Task { await startVoice() } } label: { Image(systemName:"mic") }
                        .accessibilityLabel(account.t("سجّل طلبك", "Record a request"))
                }
                Button { Task { await send() } } label: {
                    Image(systemName:"arrow.up.circle.fill").font(.title)
                }
                .accessibilityLabel(account.t("إرسال", "Send"))
                .disabled(attachment == nil ? trimmed.isEmpty : !reviewed)
            }
            .font(.title3)
            .disabled(busy || voice.hasRecording || voice.listening || voice.starting || !ready)
        }
        .card().padding(12)
    }
    private var trimmed: String { draft.trimmingCharacters(in: .whitespacesAndNewlines) }

    @MainActor private func startWake() async {
        guard phase == .active, !busy, ready, attachment == nil, trimmed.isEmpty else { return }
        focus = false
        await voice.listen(english: account.english) { question in
            draft = question
            recordingResult = true
        } onFailure: {
            account.error = account.t("تعذّر التقاط النداء. تحقق من أذونات المايك والتعرّف على الكلام، أو سجّل طلبًا.",
                                      "Check microphone and speech permissions or record a request.")
        }
    }

    @MainActor private func startVoice() async {
        focus = false
        do { try await voice.start() }
        catch { account.error = account.t("تعذّر التسجيل. تحقق من إذن الميكروفون.", "Check microphone access in Settings.") }
    }

    @MainActor private func transcribe() async {
        guard !busy, voice.hasRecording, visible, phase == .active else { return }
        busy = true
        defer { busy = false }
        do {
            let audio = try voice.finish()
            let bytes = try await account.data("speech/transcribe?language=" + account.lang,
                                               method:"POST", body:audio, type:"audio/mp4")
            let result = try JSONDecoder().decode(Transcript.self, from: bytes)
            guard voice.hasRecording, visible, !Task.isCancelled else { return }
            let text = result.text.trimmingCharacters(in: .whitespacesAndNewlines)
            voice.cancel()
            guard !text.isEmpty else {
                account.error = account.t("ما وصل كلام واضح. سجّل مرة ثانية.", "No speech detected. Record again.")
                return
            }
            draft = trimmed.isEmpty ? text : draft + " " + text
            recordingResult = true
        } catch {
            if visible && !Task.isCancelled { account.error = account.message(error) }
        }
    }

    @MainActor private func send() async {
        guard !busy, !voice.hasRecording, (attachment == nil ? !trimmed.isEmpty : reviewed) else { return }
        focus = false
        busy = true
        defer { busy = false }
        let question = trimmed
        let submitted = (attachment.map { $0.name + "\n" } ?? "") + question
        lines.append(Line(mine:true, text:submitted))
        do {
            let answer: Answer
            if let file = attachment {
                guard question.count <= 600 else { throw ClientError.invalid }
                let payload = try await account.data("attachments?lang=" + account.lang, method:"POST",
                    body:file.bytes, type:"application/octet-stream",
                    headers:["X-Locken-File": Attachment.header(file.name), "X-Locken-Question": Attachment.header(question)])
                answer = try JSONDecoder().decode(Answer.self, from: payload)
            } else {
                answer = try await account.get("chat", method:"POST", json:[
                    "message":question, "lang":account.lang, "smartRouting":true, "previousSearch":search
                ])
                if let query = answer.searchQuery { search = query }
            }
            var text = Self.clean(answer.reply)
            guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || answer.memorySuggestion != nil || answer.results?.isEmpty == false else { throw ClientError.unavailable }
            if answer.partial == true { text += account.t("\nالنتيجة جزئية.", "\nPartial result.") }
            if answer.memorySuggestion != nil { text = account.t("لم يُحفظ أي تفضيل. يمكنك إدارته من إعدادات الذاكرة على الموقع.", "Nothing was saved. Manage preferences in memory settings on the website.") }
            lines.append(Line(mine:false, text:text, links:answer.results ?? []))
            if visible && recordingResult && phase == .active && !Task.isCancelled {
                voice.read(text, inEnglish: account.english)
            }
            draft = ""
            reviewed = false
            recordingResult = false
            attachment = nil
        } catch {
            lines.removeLast()
            account.error = account.message(error)
        }
    }
}
