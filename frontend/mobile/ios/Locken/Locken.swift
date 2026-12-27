import SwiftUI

@main
struct LockenApp: App {
    @StateObject private var account = Account()

    init() {
        UITabBar.appearance().unselectedItemTintColor = UIColor(Color.mist)
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if let user = account.user {
                    MainTabs().id(user.id)
                } else {
                    SignInView()
                }
            }
            .environmentObject(account)
            .environment(\.layoutDirection, account.english ? .leftToRight : .rightToLeft)
            .environment(\.locale, Locale(identifier: account.english ? "en" : "ar"))
            .tint(.brass)
            .foregroundStyle(Color.ivory)
            .preferredColorScheme(.dark)
            .alert(account.t("تنبيه", "Notice"), isPresented: Binding(
                get: { account.error != nil }, set: { if !$0 { account.error = nil } }
            ), actions: { Button(account.t("حسنًا", "OK")) { account.error = nil } },
               message: { Text(account.error ?? "") })
        }
    }
}

extension Color {
    static let slate = Color(red:15/255, green:26/255, blue:34/255)
    static let panel = Color(red:22/255, green:37/255, blue:48/255)
    static let brass = Color(red:201/255, green:162/255, blue:94/255)
    static let ivory = Color(red:244/255, green:240/255, blue:230/255)
    static let mist = Color(red:147/255, green:163/255, blue:175/255)
}

extension View {
    func card() -> some View {
        padding(16).background(Color.panel, in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(Color.brass.opacity(0.22)))
    }
    func canvas() -> some View {
        frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.slate.ignoresSafeArea())
            .toolbarBackground(Color.slate, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
    }
}

struct GoldButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).foregroundStyle(Color.slate)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(Color.brass.opacity(configuration.isPressed ? 0.72 : 1), in: RoundedRectangle(cornerRadius: 14))
    }
}

struct Orb: View {
    var body: some View {
        ZStack {
            ForEach(0..<18, id: \.self) { n in
                Ellipse().stroke(Color.brass.opacity(0.74), lineWidth: 0.75)
                    .frame(width: 83, height: 123)
                    .offset(x: 6).rotationEffect(.degrees(Double(n) * 20))
            }
        }
        .frame(width: 140, height: 140)
        .background(RadialGradient(colors: [.brass.opacity(0.14), .clear], center: .center, startRadius: 30, endRadius: 70))
        .accessibilityHidden(true)
    }
}

struct MainTabs: View {
    @EnvironmentObject var account: Account
    @State private var tab = 0
    @State private var draft = ""
    @StateObject private var work = WorkStore()
    @State private var logout = false

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack {
                ScrollView {
                    VStack(spacing: 18) {
                        Orb()
                        Text(account.t("كيف أقدر أساعدك اليوم؟", "How can I help today?"))
                            .font(.system(.title, design: .serif).weight(.semibold))
                            .multilineTextAlignment(.center)
                        Button { tab = 1 } label: {
                            HStack {
                                Image(systemName: "text.bubble")
                                Text(account.t("اسأل لوكين…", "Ask Locken…"))
                                Spacer()
                                Image(systemName: "arrow.forward.circle.fill").font(.title2)
                            }.card()
                        }
                        Button { tab = 1 } label: {
                            Label(account.t("نداء «يا لوكين» في المساعد", "Open assistant for “Hey Locken”"),
                                  systemImage: "waveform")
                        }.buttonStyle(.bordered)
                        HStack {
                            Text(account.t("مهامك", "Your tasks")).font(.headline)
                            Spacer()
                            Button(account.t("عرض الكل", "View all")) { tab = 2 }
                        }
                        if let notice = work.problem {
                            Text(notice).foregroundStyle(Color.mist)
                        } else if work.loading { ProgressView() }
                        else if work.todo.isEmpty { Text(account.t("ما عندك مهام معلقة.", "No pending tasks.")).foregroundStyle(Color.mist) }
                        ForEach(work.todo.prefix(3)) { item in
                            Button { tab = 2 } label: {
                                HStack {
                                    Image(systemName:"circle").foregroundStyle(Color.brass)
                                    Text(item.title).multilineTextAlignment(.leading)
                                    Spacer()
                                }.card()
                            }.buttonStyle(.plain)
                        }
                        Button { tab = 3 } label: {
                            Label(account.t("البحث والمحاضرات", "Research and lectures"), systemImage:"books.vertical")
                        }.buttonStyle(GoldButton())
                    }.padding(20)
                }
                .refreshable { await work.refresh(account) }
                .canvas()
                .navigationTitle(account.t("لوكين", "Locken."))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .navigationBarLeading) {
                        Button(account.english ? "عربي" : "EN") { account.english.toggle() }
                    }
                    ToolbarItem(placement: .navigationBarTrailing) {
                        Menu {
                            Text(account.user?.email ?? "")
                            Button(account.t("تسجيل الخروج", "Sign out"), role:.destructive) { logout = true }
                        } label: { Image(systemName:"person.crop.circle").font(.title2) }
                    }
                }
                .confirmationDialog(account.t("تسجيل الخروج؟", "Sign out?"), isPresented: $logout) {
                    Button(account.t("تسجيل الخروج", "Sign out"), role:.destructive) { account.signOut() }
                }
            }
            .tabItem { Label(account.t("الرئيسية", "Home"), systemImage:"house") }.tag(0)

            AssistantView(draft: $draft)
                .tabItem { Label(account.t("المساعد", "Assistant"), systemImage:"message") }.tag(1)
            WorkspaceView(work: work)
                .tabItem { Label(account.t("يومي", "Today"), systemImage:"calendar") }.tag(2)
            LibraryView()
                .tabItem { Label(account.t("المكتبة", "Library"), systemImage:"books.vertical") }.tag(3)
        }
        .task { await work.refresh(account) }
    }
}
