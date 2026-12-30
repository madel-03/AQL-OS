import SwiftUI
import AVFoundation
import Speech

@MainActor
final class Voice: ObservableObject {
    enum ClipState { case idle, recording, ready }
    @Published private(set) var clip: ClipState = .idle
    var hasRecording: Bool { clip != .idle }
    @Published var starting = false
    @Published private(set) var listening = false
    private var engine: AVAudioEngine?
    private var recognizer: SFSpeechRecognizer?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var recognitionInput: SFSpeechAudioBufferRecognitionRequest?
    private var settled: Task<Void, Never>?
    private var recorder: AVAudioRecorder?
    private var timeout: Task<Void, Never>?
    private var request = UUID()
    private let speaker = AVSpeechSynthesizer()

    func read(_ text: String, inEnglish: Bool) {
        let wasSpeaking = speaker.isSpeaking
        speaker.stopSpeaking(at: .immediate)
        guard !wasSpeaking, !hasRecording, !listening, !starting else { return }
        let phrase = AVSpeechUtterance(string: String(text.prefix(5000)))
        phrase.voice = AVSpeechSynthesisVoice(language: inEnglish ? "en-US" : "ar-SA")
        speaker.speak(phrase)
    }

    func start() async throws {
        guard !hasRecording, !starting, !listening else { return }
        speaker.stopSpeaking(at: .immediate)
        let id = UUID()
        request = id
        starting = true
        defer { if request == id { starting = false } }
        let session = AVAudioSession.sharedInstance()
        let allowed = await withCheckedContinuation { continuation in
            session.requestRecordPermission { granted in continuation.resume(returning: granted) }
        }
        guard request == id else { return }
        guard allowed else { throw ClientError.unavailable }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".m4a")
        do {
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try session.setActive(true)
            let input = try AVAudioRecorder(url: url, settings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100,
                AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 64000
            ])
            guard input.record(forDuration: 90) else { throw ClientError.unavailable }
            recorder = input
            clip = .recording
            timeout = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 90_000_000_000)
                guard let self, !Task.isCancelled, self.request == id else { return }
                self.stopCapture()
            }
        } catch {
            try? FileManager.default.removeItem(at: url)
            try? session.setActive(false)
            throw error
        }
    }

    // One foreground utterance. An explicit tap is required for every session.
    func listen(english: Bool, onDraft: @escaping (String) -> Void,
                onFailure: @escaping () -> Void) async {
        guard !hasRecording, !starting, !listening else { return }
        cancel()
        let id = request
        starting = true
        defer { if request == id { starting = false } }
        let authorized = await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0) }
        }
        guard id == request else { return }
        guard authorized == .authorized else { onFailure(); return }
        let session = AVAudioSession.sharedInstance()
        let permission = await withCheckedContinuation { continuation in
            session.requestRecordPermission { continuation.resume(returning: $0) }
        }
        guard id == request else { return }
        guard permission,
              let service = SFSpeechRecognizer(locale: Locale(identifier: english ? "en-US" : "ar-SA")),
              service.isAvailable else { onFailure(); return }
        do {
            try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker])
            try session.setActive(true)
            let audio = AVAudioEngine()
            let input = SFSpeechAudioBufferRecognitionRequest()
            input.shouldReportPartialResults = true
            input.contextualStrings = ["يا لوكين", "يا لوكن", "يا لو كين", "Hey Locken", "Hey Loken"]
            input.requiresOnDeviceRecognition = service.supportsOnDeviceRecognition
            let node = audio.inputNode
            let format = node.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else { throw ClientError.unavailable }
            node.installTap(onBus: 0, bufferSize: 1024, format: format) { samples, _ in
                input.append(samples)
            }
            engine = audio
            recognizer = service
            recognitionInput = input
            audio.prepare()
            try audio.start()
            listening = true
            recognitionTask = service.recognitionTask(with: input) { [weak self] result, error in
                let transcript = result?.bestTranscription.formattedString ?? ""
                let final = result?.isFinal == true
                let failed = error != nil
                Task { @MainActor in
                    guard let self, self.request == id else { return }
                    if failed { self.cancel(); onFailure(); return }
                    self.settled?.cancel()
                    let normalized = transcript.lowercased()
                        .replacingOccurrences(of: "[ً-ْـ]", with: "", options: .regularExpression)
                    guard let match = normalized.range(
                        of: #"^\s*(?:يا+\s*|ي(?=لو)|(?:هاي|هي|hey|hi|okay|ok)\s+)(?:لو+\s*(?:ك(?:ي+|ا|و)?ن|ك\s+[اإ]ن|كي|قين|گين|جين|غين)|لكين|lo+c?k(?:e|i|a)?n|lock\s+(?:in|en)|lo\s+ken)(?:[\s،,.!؟?:-]+|$)"#,
                        options: .regularExpression
                    ) else {
                        if final { self.cancel(); onFailure() }
                        return
                    }
                    // Preserve capitalization and diacritics in the user's question.
                    let amount = normalized[..<match.upperBound].count
                    let question = String(transcript.dropFirst(amount)).trimmingCharacters(in: .whitespacesAndNewlines)
                    self.settled = Task { [weak self] in
                        if !final { try? await Task.sleep(nanoseconds: 1_250_000_000) }
                        guard let self, !Task.isCancelled, self.request == id else { return }
                        self.cancel()
                        if !question.isEmpty { onDraft(question) }
                        let response = question.isEmpty
                            ? (english ? "Yes? What can I help you with?" : "تفضّل، وش تحتاج؟")
                            : (english ? "Check your question, then send it." : "راجع سؤالك ثم أرسله.")
                        self.read(response, inEnglish: english)
                    }
                }
            }
            timeout = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 45_000_000_000)
                guard let self, !Task.isCancelled, self.request == id else { return }
                self.cancel()
            }
        } catch {
            cancel()
            try? session.setActive(false, options: .notifyOthersOnDeactivation)
            onFailure()
        }
    }

    // A time limit stops the microphone. Only the review button requests transcription.
    private func stopCapture() {
        guard clip == .recording, let input = recorder else { return }
        input.stop()
        clip = .ready
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    func finish() throws -> Data {
        guard let input = recorder else { throw ClientError.invalid }
        timeout?.cancel()
        timeout = nil
        stopCapture()
        let audio = try Data(contentsOf: input.url)
        guard !audio.isEmpty else { cancel(); throw ClientError.invalid }
        return audio
    }

    func cancel() {
        request = UUID()
        starting = false
        timeout?.cancel()
        timeout = nil
        settled?.cancel()
        settled = nil
        if let audio = engine {
            audio.stop()
            audio.inputNode.removeTap(onBus: 0)
            recognitionInput?.endAudio()
            recognitionTask?.cancel()
            recognitionTask = nil
            recognitionInput = nil
            recognizer = nil
            engine = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        listening = false
        speaker.stopSpeaking(at: .immediate)
        if let input = recorder {
            input.stop()
            try? FileManager.default.removeItem(at: input.url)
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
        clip = .idle
        recorder = nil
    }
}
