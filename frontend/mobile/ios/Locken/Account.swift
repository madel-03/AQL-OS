import SwiftUI
import AuthenticationServices

// The system browser is limited to the anti-bot check. It receives no account
// credentials and returns only a short-lived challenge proof for this attempt.
@MainActor
final class Verification: NSObject, ObservableObject, ASWebAuthenticationPresentationContextProviding {
    private var active: ASWebAuthenticationSession?
    private weak var window: UIWindow?

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        window ?? ASPresentationAnchor()
    }

    func proof(_ config: AppConfig?, lang: String) async throws -> String {
        guard let config, active == nil,
              let anchor = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive })?.windows.first(where: { $0.isKeyWindow })
        else { throw ClientError.configuration }
        window = anchor
        let state = UUID().uuidString
        var components = URLComponents(url: config.verification, resolvingAgainstBaseURL: false)
        components?.fragment = "state=\(state)&key=\(config.siteKey)&lang=\(lang)"
        guard let url = components?.url else { throw ClientError.configuration }
        defer { active = nil }
        return try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "locken-check") { url, _ in
                guard let url, url.scheme == "locken-check", url.host == "result",
                      let values = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
                      values.first(where: { $0.name == "state" })?.value == state,
                      let token = values.first(where: { $0.name == "proof" })?.value,
                      !token.isEmpty, token.count <= 2048 else {
                    continuation.resume(throwing: ClientError.verification)
                    return
                }
                continuation.resume(returning: token)
            }
            active = session
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = true
            if !session.start() { continuation.resume(throwing: ClientError.verification) }
        }
    }
}

struct SignInView: View {
    @EnvironmentObject var account: Account
    @StateObject private var verification = Verification()
    @State private var register = false
    @State private var confirming = false
    @State private var email = ""
    @State private var password = ""
    @State private var name = ""
    @State private var code = ""
    @State private var busy = false

    private var valid: Bool {
        confirming ? code.count == 6 : email.contains("@") && password.count >= 6 &&
            (!register || !name.trimmingCharacters(in: .whitespaces).isEmpty)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 18) {
                    Orb()
                    Text(account.t("لوكين", "Locken.")).font(.system(size: 44, weight: .semibold, design: .serif))
                    if confirming {
                        Text(account.t("أدخل الرمز المرسل إلى", "Enter the code sent to") + " " + email)
                        TextField(account.t("رمز التحقق", "Code"), text: $code)
                            .textContentType(.oneTimeCode).keyboardType(.numberPad).card()
                    } else {
                        if register {
                            TextField(account.t("الاسم", "Name"), text: $name).textContentType(.name).card()
                        }
                        TextField(account.t("البريد الإلكتروني", "Email"), text: $email)
                            .keyboardType(.emailAddress).textContentType(.username)
                            .textInputAutocapitalization(.never).autocorrectionDisabled().card()
                        SecureField(account.t("كلمة المرور", "Password"), text: $password)
                            .textContentType(register ? .newPassword : .password).card()
                        Text(account.t("تفتح نافذة تحقق مؤقتة لحماية حسابك.", "A short security check opens to protect your account."))
                            .font(.footnote).foregroundStyle(Color.mist)
                    }
                    Button { Task { await submit() } } label: {
                        if busy { ProgressView().tint(Color.slate) }
                        else {
                            Text(confirming ? account.t("تأكيد", "Verify") :
                                    register ? account.t("إنشاء حساب", "Create account") : account.t("تسجيل الدخول", "Sign in"))
                        }
                    }
                    .buttonStyle(GoldButton()).opacity(valid ? 1 : 0.55).disabled(!valid || busy)
                    Button(register ? account.t("العودة لتسجيل الدخول", "Back to sign in") : account.t("إنشاء حساب جديد", "Create an account")) {
                        register.toggle()
                        confirming = false
                        password = ""
                        code = ""
                    }.disabled(busy)
                }.padding(24).frame(maxWidth: 480)
            }
            .scrollDismissesKeyboard(.interactively)
            .canvas()
            .toolbar { Button(account.english ? "عربي" : "EN") { account.english.toggle() } }
        }
    }

    @MainActor private func submit() async {
        guard !busy, valid else { return }
        busy = true
        defer { busy = false }
        let address = email.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            if confirming { try await account.verify(email: address, code: code); return }
            let proof = try await verification.proof(account.config, lang: account.lang)
            try await account.signIn(email: address, password: password, name: register ? name : nil, captcha: proof)
            password = ""
            confirming = register && account.user == nil
        } catch { account.error = account.message(error) }
    }
}
