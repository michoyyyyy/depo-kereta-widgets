import SwiftUI
import WidgetKit
import Combine

// MARK: - Native app model

@MainActor
final class NativeAppModel: ObservableObject {
    @Published var stations: [StationDTO] = WidgetSharedStore.cachedStations()
    @Published var selectedStationID: String = WidgetSharedStore.defaults?.string(forKey: "depo.native.selectedStation") ?? "delanggu"
    @Published var payload: WidgetPayload?
    @Published var isLoading = false
    @Published var lastError: String?
    @Published var theme: WidgetTheme = WidgetSharedStore.defaultTheme()

    func bootstrap() async {
        await refreshStations()
        await refreshSchedule()
    }

    func refreshStations() async {
        do {
            stations = try await WidgetSharedStore.fetchStations()
            if !stations.contains(where: { $0.id == selectedStationID }), let first = stations.first {
                selectedStationID = first.id
            }
            WidgetSharedStore.saveStations(stations)
        } catch {
            stations = WidgetSharedStore.cachedStations()
            if stations.isEmpty { lastError = WidgetSharedStore.diagnosticText(for: error) }
        }
    }

    func selectStation(_ station: StationDTO) async {
        selectedStationID = station.id
        WidgetSharedStore.defaults?.set(station.id, forKey: "depo.native.selectedStation")
        await refreshSchedule()
    }

    func refreshSchedule() async {
        guard !selectedStationID.isEmpty else { return }
        isLoading = true
        defer { isLoading = false }
        do {
            payload = try await WidgetSharedStore.fetchPayload(station: selectedStationID, event: "next")
            lastError = nil
            WidgetCenter.shared.reloadAllTimelines()
        } catch {
            payload = WidgetSharedStore.cachedPayload(station: selectedStationID, event: "next")
            lastError = WidgetSharedStore.diagnosticText(for: error)
        }
    }

    func chooseTheme(_ theme: WidgetTheme) {
        self.theme = theme == .systemDefault ? .violet : theme
        WidgetSharedStore.setDefaultTheme(self.theme)
        WidgetCenter.shared.reloadAllTimelines()
    }

    func currentState(at date: Date = .now) -> NativeTrainState {
        guard let payload else { return NativeTrainState(train: nil, event: nil, available: false) }
        let due = (payload.timeline ?? []).compactMap { snapshot -> (WidgetPayload.TimelineSnapshot, Date)? in
            guard let displayAt = WidgetSharedStore.parseDate(snapshot.displayAt), displayAt <= date.addingTimeInterval(0.25) else { return nil }
            return (snapshot, displayAt)
        }.max { $0.1 < $1.1 }?.0
        if let due {
            return NativeTrainState(train: due.train, event: due.event, available: due.available ?? (due.train != nil))
        }
        return NativeTrainState(train: payload.train, event: payload.event, available: payload.available ?? (payload.train != nil))
    }

    func upcomingTransitions(after date: Date = .now, limit: Int = 6) -> [WidgetPayload.TimelineSnapshot] {
        guard let timeline = payload?.timeline else { return [] }
        return timeline
            .filter { (WidgetSharedStore.parseDate($0.displayAt) ?? .distantPast) > date.addingTimeInterval(0.25) }
            .sorted { (WidgetSharedStore.parseDate($0.displayAt) ?? .distantPast) < (WidgetSharedStore.parseDate($1.displayAt) ?? .distantPast) }
            .prefix(limit)
            .map { $0 }
    }
}

struct NativeTrainState {
    let train: WidgetPayload.WidgetTrain?
    let event: WidgetPayload.WidgetEvent?
    let available: Bool
}

// MARK: - Root and navigation

private enum NativeTab: Int, CaseIterable, Identifiable {
    case dashboard, stations, admin, director
    var id: Int { rawValue }
    var title: String {
        switch self {
        case .dashboard: return "Dashboard"
        case .stations: return "Stasiun"
        case .admin: return "Admin"
        case .director: return "Direktur"
        }
    }
    var symbol: String {
        switch self {
        case .dashboard: return "square.grid.2x2.fill"
        case .stations: return "tram.fill"
        case .admin: return "lock.fill"
        case .director: return "checkmark.seal.fill"
        }
    }
}

struct NativeRootView: View {
    @EnvironmentObject private var model: NativeAppModel
    @State private var selectedTab: NativeTab = .dashboard
    @State private var showAppearance = false

    var body: some View {
        ZStack {
            LinearGradient(colors: model.theme.colors, startPoint: .topLeading, endPoint: .bottomTrailing)
                .overlay(alignment: .topTrailing) {
                    Circle().fill(Color.white.opacity(0.08)).frame(width: 250, height: 250).blur(radius: 65).offset(x: 90, y: -110)
                }
                .ignoresSafeArea()

            VStack(spacing: 0) {
                topBar
                Group {
                    switch selectedTab {
                    case .dashboard: NativeDashboardView()
                    case .stations: NativeStationsView()
                    case .admin: NativeAdminConsoleView(mode: .admin)
                    case .director: NativeAdminConsoleView(mode: .director)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .transition(.opacity)

                NativeLiquidTabBar(selection: $selectedTab)
                    .padding(.horizontal, 12)
                    .padding(.top, 8)
                    .padding(.bottom, 3)
            }
        }
        .sheet(isPresented: $showAppearance) { NativeAppearanceSheet() .environmentObject(model) }
        .animation(.spring(response: 0.38, dampingFraction: 0.86), value: selectedTab)
        .preferredColorScheme(.dark)
    }

    private var topBar: some View {
        HStack(spacing: 11) {
            Image("DepoKeretaLogo")
                .resizable().scaledToFit().frame(width: 40, height: 40)
                .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text("DEPO KERETA").font(.system(size: 14, weight: .black, design: .rounded)).tracking(1.2)
                Text("ONE APP · NATIVE EXPERIENCE").font(.system(size: 8, weight: .bold, design: .monospaced)).tracking(1.1).foregroundStyle(.white.opacity(0.62))
            }
            Spacer()
            Button { showAppearance = true } label: {
                Image(systemName: "circle.lefthalf.filled")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 42, height: 42)
                    .background(.white.opacity(0.12), in: Circle())
                    .overlay(Circle().stroke(.white.opacity(0.20), lineWidth: 1))
            }
            .buttonStyle(.plain)
            Button { Task { await model.refreshSchedule() } } label: {
                Image(systemName: model.isLoading ? "arrow.2.circlepath" : "arrow.clockwise")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 42, height: 42)
                    .background(.white.opacity(0.12), in: Circle())
                    .overlay(Circle().stroke(.white.opacity(0.20), lineWidth: 1))
            }
            .buttonStyle(.plain)
            .disabled(model.isLoading)
        }
        .padding(.horizontal, 18)
        .padding(.top, 8)
        .padding(.bottom, 12)
    }
}

private struct NativeLiquidTabBar: View {
    @Binding var selection: NativeTab
    @Namespace private var glassNamespace

    var body: some View {
        Group {
#if compiler(>=6.2)
            if #available(iOS 26.0, *) {
                liquidGlassBar
            } else {
                fallbackBar
            }
#else
            fallbackBar
#endif
        }
        .padding(.bottom, 2)
    }

#if compiler(>=6.2)
    @available(iOS 26.0, *)
    private var liquidGlassBar: some View {
        GlassEffectContainer(spacing: 12) {
            HStack(spacing: 3) {
                ForEach(NativeTab.allCases) { tab in
                    Button {
                        withAnimation(.spring(response: 0.42, dampingFraction: 0.78)) { selection = tab }
                    } label: {
                        tabLabel(tab)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 10)
                            .contentShape(Capsule())
                            .glassEffect(
                                .regular.tint(selection == tab ? Color(red: 0.48, green: 0.34, blue: 0.82).opacity(0.48) : nil).interactive(),
                                in: Capsule()
                            )
                            .glassEffectID(tab.rawValue, in: glassNamespace)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(7)
            .glassEffect(.regular, in: Capsule())
        }
        .padding(.horizontal, 2)
    }
#endif

    private var fallbackBar: some View {
        HStack(spacing: 3) {
            ForEach(NativeTab.allCases) { tab in
                Button {
                    withAnimation(.spring(response: 0.38, dampingFraction: 0.82)) { selection = tab }
                } label: {
                    tabLabel(tab)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background {
                            if selection == tab {
                                Capsule().fill(.white.opacity(0.15))
                                    .overlay(Capsule().stroke(.white.opacity(0.24), lineWidth: 1))
                            }
                        }
                }
                .buttonStyle(.plain)
            }
        }
        .padding(7)
        .background(.ultraThinMaterial, in: Capsule())
        .overlay(Capsule().stroke(.white.opacity(0.30), lineWidth: 1))
        .shadow(color: .black.opacity(0.22), radius: 18, y: 8)
    }

    private func tabLabel(_ tab: NativeTab) -> some View {
        VStack(spacing: 5) {
            Image(systemName: tab.symbol).font(.system(size: 17, weight: selection == tab ? .semibold : .regular))
            Text(tab.title).font(.system(size: 9, weight: selection == tab ? .bold : .medium, design: .rounded))
        }
        .foregroundStyle(selection == tab ? .white : .white.opacity(0.66))
        .frame(minHeight: 42)
    }
}

// MARK: - Dashboard

private struct NativeDashboardView: View {
    @EnvironmentObject private var model: NativeAppModel

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { clock in
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 17) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Perjalanan hari ini").font(.system(size: 28, weight: .bold, design: .rounded)).tracking(-0.8)
                        Text("Pantau kereta dan transisi countdown secara langsung.")
                            .font(.system(size: 12)).foregroundStyle(.white.opacity(0.68))
                    }
                    stationPicker
                    scheduleCard(at: clock.date)
                    upcomingCard(at: clock.date)
                    HStack(spacing: 8) {
                        Image(systemName: "iphone.gen3.radiowaves.left.and.right")
                        Text("Widget Home Screen sudah termasuk di dalam aplikasi. Tambahkan melalui galeri widget iOS.")
                    }
                    .font(.system(size: 10, weight: .medium)).foregroundStyle(.white.opacity(0.66))
                    .padding(13).frame(maxWidth: .infinity, alignment: .leading)
                    .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    if let error = model.lastError {
                        Text(error).font(.system(size: 10)).foregroundStyle(.white.opacity(0.58))
                    }
                }
                .padding(.horizontal, 18)
                .padding(.top, 9)
                .padding(.bottom, 18)
            }
        }
        .refreshable { await model.refreshSchedule() }
    }

    private var stationPicker: some View {
        Menu {
            ForEach(model.stations) { station in
                Button {
                    Task { await model.selectStation(station) }
                } label: {
                    if station.id == model.selectedStationID { Label(station.name, systemImage: "checkmark") }
                    else { Text(station.name) }
                }
            }
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "tram.fill").font(.system(size: 15)).foregroundStyle(Color(red: 0.83, green: 0.77, blue: 1))
                VStack(alignment: .leading, spacing: 2) {
                    Text("STASIUN YANG DIPANTAU").font(.system(size: 8, weight: .heavy, design: .monospaced)).tracking(1).foregroundStyle(.white.opacity(0.58))
                    Text(selectedStation?.name ?? "Stasiun Delanggu").font(.system(size: 14, weight: .semibold, design: .rounded))
                }
                Spacer()
                Image(systemName: "chevron.up.chevron.down").font(.system(size: 11, weight: .bold)).foregroundStyle(.white.opacity(0.7))
            }
            .foregroundStyle(.white)
            .padding(13)
            .background(.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 17, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 17, style: .continuous).stroke(.white.opacity(0.20), lineWidth: 1))
        }
    }

    private var selectedStation: StationDTO? { model.stations.first(where: { $0.id == model.selectedStationID }) }

    private func scheduleCard(at date: Date) -> some View {
        let state = model.currentState(at: date)
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(state.event?.label ?? (state.available ? "JADWAL BERIKUTNYA" : "MENUNGGU JADWAL"))
                    .font(.system(size: 9, weight: .heavy, design: .monospaced)).tracking(1)
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(Color(red: 0.42, green: 0.31, blue: 0.71).opacity(0.45), in: Capsule())
                Spacer()
                Text(selectedStation?.code ?? "DL").font(.system(size: 10, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.72))
            }
            if let train = state.train {
                HStack(alignment: .firstTextBaseline, spacing: 9) {
                    Text(train.no).font(.system(size: 13, weight: .heavy, design: .monospaced))
                        .padding(.horizontal, 9).padding(.vertical, 7)
                        .background(.white.opacity(0.13), in: RoundedRectangle(cornerRadius: 9))
                    Text(train.name).font(.system(size: 20, weight: .bold, design: .rounded)).lineLimit(2)
                }
                Text("\(train.relation)  ·  \(train.status)").font(.system(size: 11, weight: .medium)).foregroundStyle(.white.opacity(0.68))
            } else {
                Text(model.isLoading ? "Memuat jadwal…" : "Jadwal belum tersedia")
                    .font(.system(size: 19, weight: .bold, design: .rounded))
            }
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("HITUNG MUNDUR").font(.system(size: 9, weight: .heavy, design: .monospaced)).tracking(1).foregroundStyle(.white.opacity(0.63))
                    Spacer()
                    if let time = state.event?.time { Text("TARGET \(time) WIB").font(.system(size: 9, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.70)) }
                }
                Text(countdownText(target: state.event?.targetAt, now: date))
                    .font(.system(size: 42, weight: .bold, design: .rounded).monospacedDigit())
                    .tracking(-1.2)
                    .contentTransition(.numericText())
                    .foregroundStyle(.white)
                if let error = model.lastError {
                    Text("Cache lokal digunakan · \(error)").font(.system(size: 9)).foregroundStyle(.white.opacity(0.54)).lineLimit(2)
                } else {
                    Text("Jadwal diperbarui dari server dan disimpan di perangkat.").font(.system(size: 9)).foregroundStyle(.white.opacity(0.54))
                }
            }
            .padding(14)
            .background(Color.black.opacity(0.23), in: RoundedRectangle(cornerRadius: 17, style: .continuous))
        }
        .padding(17)
        .background {
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .fill(LinearGradient(colors: [.white.opacity(0.15), .white.opacity(0.055)], startPoint: .topLeading, endPoint: .bottomTrailing))
        }
        .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(.white.opacity(0.24), lineWidth: 1))
        .shadow(color: .black.opacity(0.16), radius: 20, y: 9)
    }

    private func upcomingCard(at date: Date) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                Text("TRANSISI BERIKUTNYA").font(.system(size: 9, weight: .heavy, design: .monospaced)).tracking(1).foregroundStyle(.white.opacity(0.68))
                Spacer()
                Text("TIMELINE SERVER").font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.46))
            }
            let upcoming = model.upcomingTransitions(after: date)
            if upcoming.isEmpty {
                Text("Belum ada transisi tambahan di cache.").font(.system(size: 11)).foregroundStyle(.white.opacity(0.65)).padding(.vertical, 6)
            } else {
                ForEach(Array(upcoming.enumerated()), id: \.offset) { _, item in
                    HStack(spacing: 10) {
                        Text(item.event?.time ?? "—")
                            .font(.system(size: 11, weight: .bold, design: .monospaced))
                            .frame(width: 64, alignment: .leading)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(item.train?.no ?? "—") · \(item.train?.name ?? "Kereta berikutnya")")
                                .font(.system(size: 12, weight: .semibold, design: .rounded)).lineLimit(1)
                            Text("\(item.event?.label ?? "TRANSISI") · \(item.train?.relation ?? "")")
                                .font(.system(size: 9, weight: .medium)).foregroundStyle(.white.opacity(0.58))
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.vertical, 5)
                    if item.displayAt != upcoming.last?.displayAt { Divider().overlay(.white.opacity(0.08)) }
                }
            }
        }
        .padding(15)
        .background(.white.opacity(0.075), in: RoundedRectangle(cornerRadius: 19, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 19, style: .continuous).stroke(.white.opacity(0.14), lineWidth: 1))
    }

    private func countdownText(target: String?, now: Date) -> String {
        guard let target, let date = WidgetSharedStore.parseDate(target) else { return "--:--" }
        let seconds = max(0, Int(ceil(date.timeIntervalSince(now))))
        let h = seconds / 3600, m = (seconds % 3600) / 60, s = seconds % 60
        return h > 0 ? String(format: "%02d:%02d:%02d", h, m, s) : String(format: "%02d:%02d", m, s)
    }
}

// MARK: - Stations

private struct NativeStationsView: View {
    @EnvironmentObject private var model: NativeAppModel
    @State private var query = ""

    private var filtered: [StationDTO] {
        guard !query.isEmpty else { return model.stations }
        return model.stations.filter { $0.name.localizedCaseInsensitiveContains(query) || $0.code.localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 5) {
                    Text("Stasiun").font(.system(size: 28, weight: .bold, design: .rounded))
                    Text("Pilih stasiun untuk memantau perjalanan.").font(.system(size: 12)).foregroundStyle(.white.opacity(0.67))
                }
                HStack(spacing: 9) {
                    Image(systemName: "magnifyingglass").foregroundStyle(.white.opacity(0.6))
                    TextField("Cari nama atau kode stasiun", text: $query).textInputAutocapitalization(.never)
                }
                .padding(13)
                .background(.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 15))
                .overlay(RoundedRectangle(cornerRadius: 15).stroke(.white.opacity(0.16), lineWidth: 1))
                LazyVStack(spacing: 9) {
                    ForEach(filtered) { station in
                        Button {
                            Task { await model.selectStation(station) }
                        } label: {
                            HStack(spacing: 12) {
                                Text(station.code.isEmpty ? "—" : station.code)
                                    .font(.system(size: 11, weight: .heavy, design: .monospaced))
                                    .foregroundStyle(.white)
                                    .frame(width: 52, height: 48)
                                    .background(Color.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 13))
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(station.name).font(.system(size: 14, weight: .semibold, design: .rounded)).foregroundStyle(.white)
                                    Text(station.id == model.selectedStationID ? "Sedang dipantau" : station.id)
                                        .font(.system(size: 9, weight: .medium, design: .monospaced)).foregroundStyle(.white.opacity(0.58))
                                }
                                Spacer()
                                if station.id == model.selectedStationID { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color(red: 0.72, green: 0.96, blue: 0.84)) }
                                else { Image(systemName: "chevron.right").font(.system(size: 10, weight: .bold)).foregroundStyle(.white.opacity(0.42)) }
                            }
                            .padding(11)
                            .background(.white.opacity(station.id == model.selectedStationID ? 0.14 : 0.075), in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 17, style: .continuous).stroke(.white.opacity(station.id == model.selectedStationID ? 0.28 : 0.12), lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                    }
                }
                if filtered.isEmpty {
                    Text("Stasiun tidak ditemukan.").font(.system(size: 12)).foregroundStyle(.white.opacity(0.65)).padding(.top, 12)
                }
                Button { Task { await model.refreshStations() } } label: {
                    Label("Perbarui daftar stasiun", systemImage: "arrow.clockwise")
                        .font(.system(size: 11, weight: .semibold))
                        .frame(maxWidth: .infinity).padding(13)
                        .background(.white.opacity(0.11), in: RoundedRectangle(cornerRadius: 14))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 18).padding(.top, 10).padding(.bottom, 18)
        }
        .refreshable { await model.refreshStations() }
    }
}

// MARK: - Appearance palette (same theme family as native widgets and website presets)

private struct NativeAppearanceSheet: View {
    @EnvironmentObject private var model: NativeAppModel
    @Environment(\.dismiss) private var dismiss
    private let columns = [GridItem(.flexible()), GridItem(.flexible())]

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVGrid(columns: columns, spacing: 11) {
                    ForEach(WidgetTheme.allCases.filter { $0 != .systemDefault }, id: \.rawValue) { theme in
                        Button {
                            model.chooseTheme(theme)
                        } label: {
                            VStack(alignment: .leading, spacing: 8) {
                                LinearGradient(colors: theme.colors, startPoint: .topLeading, endPoint: .bottomTrailing)
                                    .frame(height: 58).clipShape(RoundedRectangle(cornerRadius: 12))
                                HStack {
                                    Text(theme.label).font(.system(size: 11, weight: .semibold, design: .rounded))
                                    Spacer()
                                    if model.theme == theme { Image(systemName: "checkmark.circle.fill").foregroundStyle(.mint) }
                                }
                            }
                            .padding(9)
                            .background(.white.opacity(0.075), in: RoundedRectangle(cornerRadius: 16))
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(.white.opacity(model.theme == theme ? 0.36 : 0.12), lineWidth: 1))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(16)
            }
            .background(LinearGradient(colors: model.theme.colors, startPoint: .topLeading, endPoint: .bottomTrailing))
            .navigationTitle("Warna latar")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Selesai") { dismiss() } } }
        }
        .preferredColorScheme(.dark)
        .presentationDetents([.medium, .large])
    }
}

// MARK: - Native Admin and Director consoles

private struct NativeAdminConsoleView: View {
    enum Mode { case admin, director }
    let mode: Mode
    @EnvironmentObject private var model: NativeAppModel
    @State private var role = "station"
    @State private var stationID = "delanggu"
    @State private var password = ""
    @State private var token = ""
    @State private var selectedAction = "saveSchedules"
    @State private var payloadText = ""
    @State private var status = "Masuk menggunakan akun yang sesuai. Sesi hanya disimpan di memori aplikasi."
    @State private var busy = false

    private var isDirector: Bool { mode == .director }
    private var actions: [String] {
        if isDirector {
            return ["getRecruitmentAdminData", "saveRecruitmentSettings", "listRecruitmentApplications", "updateRecruitmentApplicationStatus", "deleteRecruitmentApplication", "resendRecruitmentDecisionEmail", "saveSetting", "saveStation", "createStation", "deleteStation", "setStationPassword"]
        }
        return ["saveSchedules", "saveBanner", "setStationPassword"]
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 5) {
                    Text(isDirector ? "Direktur" : "Admin").font(.system(size: 28, weight: .bold, design: .rounded))
                    Text(isDirector ? "Ruang kendali Direktur Depo Kereta." : "Pengelolaan operasional stasiun.")
                        .font(.system(size: 12)).foregroundStyle(.white.opacity(0.66))
                }
                if token.isEmpty { loginCard } else { actionCard }
            }
            .padding(.horizontal, 18).padding(.top, 10).padding(.bottom, 20)
        }
    }

    private var loginCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("AUTENTIKASI", systemImage: "lock.shield.fill")
                .font(.system(size: 10, weight: .heavy, design: .monospaced)).foregroundStyle(Color(red: 0.83, green: 0.77, blue: 1))
            if !isDirector {
                Picker("Jenis akun", selection: $role) {
                    Text("Admin Stasiun").tag("station")
                    Text("Admin Master").tag("master")
                }
                .pickerStyle(.segmented)
                if role == "station" {
                    Picker("Stasiun", selection: $stationID) {
                        ForEach(model.stations) { station in Text("\(station.name) · \(station.code)").tag(station.id) }
                    }
                    .tint(.white)
                }
            } else {
                Text("Login menggunakan kredensial Direktur yang diverifikasi oleh server.")
                    .font(.system(size: 11)).foregroundStyle(.white.opacity(0.64))
            }
            SecureField("Password", text: $password)
                .textContentType(.password)
                .padding(13)
                .background(.white.opacity(0.10), in: RoundedRectangle(cornerRadius: 13))
            Button {
                Task { await login() }
            } label: {
                HStack { if busy { ProgressView().tint(.white) }; Text("Masuk") }
                    .font(.system(size: 13, weight: .bold)).frame(maxWidth: .infinity).padding(13)
                    .background(LinearGradient(colors: [Color(red: 0.43, green: 0.32, blue: 0.73), Color(red: 0.31, green: 0.25, blue: 0.56)], startPoint: .topLeading, endPoint: .bottomTrailing), in: RoundedRectangle(cornerRadius: 14))
            }
            .buttonStyle(.plain).disabled(busy || password.isEmpty)
            Text(status).font(.system(size: 10)).foregroundStyle(.white.opacity(0.68))
        }
        .padding(16)
        .background(.white.opacity(0.09), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(.white.opacity(0.18), lineWidth: 1))
    }

    private var actionCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text("SESI AKTIF").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.mint)
                    Text(isDirector ? "Direktur" : (role == "master" ? "Admin Master" : "Admin Stasiun · \(stationID)"))
                        .font(.system(size: 16, weight: .bold, design: .rounded))
                }
                Spacer()
                Button("Keluar") { token = ""; password = ""; status = "Sesi sudah ditutup." }
                    .font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.78))
            }
            Picker("Operasi native", selection: $selectedAction) {
                ForEach(actions, id: \.self) { Text($0).tag($0) }
            }
            .tint(.white)
            Text("Payload JSON").font(.system(size: 10, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.66))
            TextEditor(text: $payloadText)
                .font(.system(size: 11, weight: .medium, design: .monospaced))
                .scrollContentBackground(.hidden)
                .padding(8)
                .frame(minHeight: 150)
                .background(.black.opacity(0.24), in: RoundedRectangle(cornerRadius: 13))
                .overlay(RoundedRectangle(cornerRadius: 13).stroke(.white.opacity(0.14), lineWidth: 1))
            Button {
                Task { await runAction() }
            } label: {
                HStack { if busy { ProgressView().tint(.white) }; Text("Jalankan operasi") }
                    .font(.system(size: 12, weight: .bold)).frame(maxWidth: .infinity).padding(12)
                    .background(Color(red: 0.36, green: 0.30, blue: 0.64), in: RoundedRectangle(cornerRadius: 13))
            }
            .buttonStyle(.plain).disabled(busy)
            Text(status).font(.system(size: 10, design: .monospaced)).foregroundStyle(.white.opacity(0.72)).textSelection(.enabled)
            Text("Server tetap memeriksa token, role, dan izin setiap operasi. Payload harus berupa JSON sesuai aksi yang dipilih. Untuk saveSchedules, field schedules wajib berupa array agar data jadwal lama tidak terhapus akibat payload kosong.")
                .font(.system(size: 9)).foregroundStyle(.white.opacity(0.52))
        }
        .padding(16)
        .background(.white.opacity(0.09), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(.white.opacity(0.18), lineWidth: 1))
    }

    private func login() async {
        busy = true; defer { busy = false }
        do {
            let selectedRole = isDirector ? "zero" : role
            let selectedStation = !isDirector && selectedRole == "station" ? stationID : nil
            token = try await NativeManagementAPI.login(role: selectedRole, stationID: selectedStation, password: password)
            password = ""
            selectedAction = isDirector ? "getRecruitmentAdminData" : "saveSchedules"
            status = "Sesi aktif. Pilih operasi native yang ingin dijalankan."
        } catch { status = error.localizedDescription }
    }

    private func runAction() async {
        guard let data = payloadText.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data),
              let object = json as? [String: Any] else {
            status = "Payload harus berupa objek JSON yang valid."
            return
        }
        if selectedAction == "saveSchedules" && !(object["schedules"] is [Any]) {
            status = "Ditolak: saveSchedules wajib mengirim array schedules. Tidak ada perubahan dilakukan."
            return
        }
        if role == "station", let target = object["stationId"] as? String, target != stationID {
            status = "Ditolak: sesi Admin Stasiun hanya dapat mengelola \(stationID)."
            return
        }
        busy = true; defer { busy = false }
        do {
            let response = try await NativeManagementAPI.run(action: selectedAction, payload: object, token: token)
            let data = try JSONSerialization.data(withJSONObject: response, options: [.prettyPrinted, .sortedKeys])
            status = String(data: data, encoding: .utf8) ?? "Operasi berhasil."
        } catch { status = "Gagal: \(error.localizedDescription)" }
    }
}
