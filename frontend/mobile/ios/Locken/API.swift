import Foundation
import Security
import SwiftUI

struct AppConfig: Decodable {
    let api: URL
    let auth: URL
    let publicKey: String
    let verification: URL
    let siteKey: String

    static func load() throws -> AppConfig {
        guard let file = Bundle.main.url(forResource: "Config", withExtension: "json") else {
            throw ClientError.configuration
        }
        let config = try JSONDecoder().decode(AppConfig.self, from: Data(contentsOf: file))
        let endpoints: [URL] = [config.api, config.auth, config.verification]
        for endpoint in endpoints {
            guard let parts = URLComponents(url: endpoint, resolvingAgainstBaseURL: false),
                  parts.scheme == "https", let host = parts.host, !host.isEmpty,
                  parts.user == nil, parts.password == nil else {
                throw ClientError.configuration
            }
        }
        return config
    }
}

enum ClientError: Error {
    case configuration, storage, expired, verification, invalid, unavailable, tooLarge
    case status(Int, String)
}

struct Credentials: Codable {
    let access_token: String
    let refresh_token: String
    let expires_in: Int
    let user: User
    struct User: Codable {
        let id: String
        let email: String?
    }
}

private enum Vault {
    private static let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: Bundle.main.bundleIdentifier ?? "app.locken.mobile",
        kSecAttrAccount as String: "session"
    ]
    static func read() throws -> Data? {
        var query = item
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw ClientError.storage }
        return data
    }
    static func save(_ data: Data) throws {
        var values: [String: Any] = [kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(item as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            values.merge(item) { _, new in new }
            guard SecItemAdd(values as CFDictionary, nil) == errSecSuccess else { throw ClientError.storage }
        } else if status != errSecSuccess { throw ClientError.storage }
    }
    static func clear() throws {
        let status = SecItemDelete(item as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw ClientError.storage }
    }
}

// Authenticated requests must never follow redirects to another endpoint.
private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

@MainActor
final class Account: ObservableObject {
    @Published private(set) var user: Credentials.User?
    @Published var error: String?
    @Published var english = UserDefaults.standard.string(forKey: "locken.language") == "en" {
        didSet { UserDefaults.standard.set(lang, forKey: "locken.language") }
    }
    var lang: String { english ? "en" : "ar" }
    func t(_ ar: String, _ en: String) -> String { english ? en : ar }
    let config = try? AppConfig.load()
    private let network = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)
    private struct Stored: Codable {
        let auth: URL
        let credentials: Credentials
        let expiry: Date
    }
    private var current: Stored?
    private var renewal: Task<Credentials, Error>?
    private var generation = UUID()

    init() {
        do {
            if let data = try Vault.read() {
                let saved = try JSONDecoder().decode(Stored.self, from: data)
                if saved.auth == config?.auth {
                    current = saved
                    user = saved.credentials.user
                } else { try Vault.clear() }
            }
        } catch { self.error = message(error) }
    }

    func message(_ issue: Error) -> String {
        guard let problem = issue as? ClientError else {
            if issue is URLError { return t("تعذّر الاتصال. تحقق من الشبكة وحاول مجددًا.", "Check your internet connection and try again.") }
            return t("تعذّر إكمال الطلب. حاول مجددًا.", "Could not complete this request. Try again.")
        }
        switch problem {
        case .configuration: return t("إعداد الاتصال غير مكتمل.", "Connection settings are missing.")
        case .storage: return t("تعذّر الوصول إلى جلسة الدخول المحمية.", "Could not access the protected session.")
        case .expired: return t("انتهت الجلسة. سجّل الدخول مجددًا.", "Your session expired. Sign in again.")
        case .verification: return t("لم يكتمل التحقق. حاول مجددًا.", "Verification did not finish. Try again.")
        case .tooLarge: return t("الملف أكبر من الحجم المسموح.", "This file is too large.")
        case .invalid: return t("تحقّق من البيانات المدخلة ونوع الملف.", "Check the input or file type.")
        case .unavailable: return t("الخدمة غير متاحة حاليًا.", "This service is currently unavailable.")
        case let .status(code, kind):
            if code == 429 { return t("طلبات كثيرة. انتظر قليلًا ثم أعد المحاولة.", "Too many requests. Try again later.") }
            if kind == "captcha_failed" { return message(ClientError.verification) }
            if kind == "invalid_credentials" { return t("تحقّق من البريد وكلمة المرور.", "Check your email and password.") }
            if kind == "email_not_confirmed" { return t("أكّد بريدك قبل الدخول.", "Confirm your email first.") }
            if code == 413 { return message(ClientError.tooLarge) }
            if code == 400 || code == 422 { return message(ClientError.invalid) }
            return t("تعذّر إكمال الطلب (\(code)).", "Request failed (\(code)).")
        }
    }

    private func send(_ request: URLRequest) async throws -> Data {
        let (data, response) = try await network.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw ClientError.unavailable }
        guard (200..<300).contains(http.statusCode) else {
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            throw ClientError.status(http.statusCode, json?["error_code"] as? String ?? "")
        }
        return data
    }

    private func auth(_ route: String, _ json: [String: Any], bearer: String? = nil) async throws -> Data {
        guard let config, let url = URL(string: "/auth/v1/" + route, relativeTo: config.auth)?.absoluteURL else {
            throw ClientError.configuration
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue(config.publicKey, forHTTPHeaderField: "apikey")
        if let bearer { request.setValue("Bearer " + bearer, forHTTPHeaderField: "Authorization") }
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: json)
        return try await send(request)
    }

    private func accept(_ credentials: Credentials) throws {
        guard let config else { throw ClientError.configuration }
        let record = Stored(auth: config.auth, credentials: credentials,
                            expiry: Date().addingTimeInterval(TimeInterval(credentials.expires_in)))
        try Vault.save(JSONEncoder().encode(record))
        current = record
        user = credentials.user
    }

    func signIn(email: String, password: String, name: String?, captcha: String) async throws {
        var body: [String: Any] = ["email":email, "password":password, "gotrue_meta_security":["captcha_token":captcha]]
        if let name { body["data"] = ["full_name": name] }
        let data = try await auth(name == nil ? "token?grant_type=password" : "signup", body)
        if name != nil, (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["access_token"] == nil { return }
        try accept(JSONDecoder().decode(Credentials.self, from: data))
    }

    func verify(email: String, code: String) async throws {
        let data = try await auth("verify", ["email":email, "token":code, "type":"signup"])
        try accept(JSONDecoder().decode(Credentials.self, from: data))
    }

    func signOut() {
        let token = current?.credentials.access_token
        generation = UUID()
        renewal?.cancel()
        renewal = nil
        current = nil
        user = nil
        do { try Vault.clear() } catch { self.error = message(error) }
        if let token { Task { _ = try? await auth("logout?scope=local", [:], bearer: token) } }
    }

    private func token(force: Bool = false) async throws -> String {
        guard let record = current else { throw ClientError.expired }
        if let renewal { return try await renewal.value.access_token }
        if !force && record.expiry.timeIntervalSinceNow > 60 { return record.credentials.access_token }
        let ticket = generation
        let task = Task { () throws -> Credentials in
            let data = try await auth("token?grant_type=refresh_token", ["refresh_token":record.credentials.refresh_token])
            let credentials = try JSONDecoder().decode(Credentials.self, from: data)
            guard ticket == generation && credentials.user.id == record.credentials.user.id else { throw CancellationError() }
            try accept(credentials)
            return credentials
        }
        renewal = task
        defer { if ticket == generation { renewal = nil } }
        do { return try await task.value.access_token }
        catch ClientError.status(let code, _) where [400,401,403].contains(code) {
            if ticket == generation { signOut() }
            throw ClientError.expired
        }
    }

    func data(_ route: String, method: String = "GET", body: Data? = nil, type: String = "application/json",
              headers: [String:String] = [:]) async throws -> Data {
        guard let config, let url = URL(string: "/api/" + route, relativeTo: config.api)?.absoluteURL else {
            throw ClientError.configuration
        }
        let ticket = generation
        var request = URLRequest(url: url, timeoutInterval: 240)
        request.httpMethod = method
        request.httpBody = body
        request.setValue(type, forHTTPHeaderField: "Content-Type")
        for (key, value) in headers { request.setValue(value, forHTTPHeaderField: key) }
        var key = try await token()
        for attempt in 0...1 {
            try Task.checkCancellation()
            guard ticket == generation else { throw CancellationError() }
            request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
            do {
                let bytes = try await send(request)
                guard ticket == generation else { throw CancellationError() }
                return bytes
            } catch ClientError.status(401, _) where attempt == 0 && ticket == generation {
                key = try await token(force: key == current?.credentials.access_token)
            }
        }
        throw ClientError.expired
    }

    func get<T: Decodable>(_ route: String, method: String = "GET", json: [String: Any]? = nil) async throws -> T {
        let body = try json.map { try JSONSerialization.data(withJSONObject: $0) }
        let response = try await data(route, method: method, body: body)
        return try JSONDecoder().decode(T.self, from: response)
    }
}
