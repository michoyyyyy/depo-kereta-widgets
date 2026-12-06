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
    @Published var backgroundStartHex: String = WidgetSharedStore.defaults?.string(forKey: "depo.native.background.start") ?? "#080808"
    @Published var backgroundEndHex: String = WidgetSharedStore.defaults?.string(forKey: "depo.native.background.end") ?? "#202020"
    @Published var favoriteStationIDs: Set<String> = Set(WidgetSharedStore.defaults?.stringArray(forKey: "depo.native.favoriteStations") ?? [])

    func toggleFavorite(_ stationID: String) {
        if favoriteStationIDs.contains(stationID) {
            favoriteStationIDs.remove(stationID)
        } else {
            guard favoriteStationIDs.count < 6 else { return }
            favoriteStationIDs.insert(stationID)
        }
        WidgetSharedStore.defaults?.set(Array(favoriteStationIDs).sorted(), forKey: "depo.native.favoriteStations")
    }

    var favoriteStations: [StationDTO] {
        stations.filter { favoriteStationIDs.contains($0.id) }
    }

    var backgroundColors: [Color] {
        [Color(hexString: backgroundStartHex), Color(hexString: backgroundEndHex)]
    }

    func applyBackground(startHex: String, endHex: String) {
        setBackground(startHex: startHex, endHex: endHex, personalOverride: true)
    }

    private func applyGlobalBackground(startHex: String, endHex: String) {
        setBackground(startHex: startHex, endHex: endHex, personalOverride: false)
    }

    private func setBackground(startHex: String, endHex: String, personalOverride: Bool) {
        let start = Self.normalizedHex(startHex) ?? "#080808"
        let end = Self.normalizedHex(endHex) ?? "#202020"
        backgroundStartHex = start
        backgroundEndHex = end
        WidgetSharedStore.defaults?.set(start, forKey: "depo.native.background.start")
        WidgetSharedStore.defaults?.set(end, forKey: "depo.native.background.end")
        WidgetSharedStore.defaults?.set(personalOverride, forKey: "depo.native.background.personalOverride")
        WidgetCenter.shared.reloadAllTimelines()
    }

    func useGlobalBackground() async {
        do {
            let result = try await NativeManagementAPI.publicAction("getNativeAppTheme", payload: [:])
            let theme = result["theme"] as? [String: Any] ?? [:]
            applyGlobalBackground(startHex: theme["start"] as? String ?? "#080808", endHex: theme["end"] as? String ?? "#202020")
        } catch {
            lastError = WidgetSharedStore.diagnosticText(for: error)
        }
    }

    private static func normalizedHex(_ raw: String) -> String? {
        var value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if !value.hasPrefix("#") { value = "#" + value }
        guard value.count == 7, UInt32(value.dropFirst(), radix: 16) != nil else { return nil }
        return value.uppercased()
    }

    func bootstrap() async {
        let defaults = WidgetSharedStore.defaults
        let hasOverrideFlag = defaults?.object(forKey: "depo.native.background.personalOverride") != nil
        let hasLegacyPersonalTheme = defaults?.string(forKey: "depo.native.background.start") != nil || defaults?.string(forKey: "depo.native.background.end") != nil
        if !hasOverrideFlag && hasLegacyPersonalTheme {
            defaults?.set(true, forKey: "depo.native.background.personalOverride")
        }
        let hasPersonalOverride = defaults?.bool(forKey: "depo.native.background.personalOverride") ?? false
        if !hasPersonalOverride { await useGlobalBackground() }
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
    @State private var showRecruitment = false
    @State private var showSupport = false
    @State private var showAppearance = false

    var body: some View {
        ZStack(alignment: .bottom) {
            LinearGradient(colors: model.backgroundColors, startPoint: .topLeading, endPoint: .bottomTrailing)
                .overlay(alignment: .topTrailing) {
                    Circle().fill(Color.white.opacity(0.025)).frame(width: 250, height: 250).blur(radius: 78).offset(x: 90, y: -110)
                }
                .ignoresSafeArea()

            VStack(spacing: 0) {
                topBar
                Group {
                    switch selectedTab {
                    case .dashboard: NativeDashboardView(onRecruitment: { showRecruitment = true }, onSupport: { showSupport = true })
                    case .stations: NativeStationsView()
                    case .admin: NativeManagementConsoleView(mode: .admin)
                    case .director: NativeManagementConsoleView(mode: .director)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .safeAreaPadding(.bottom, 84)
                .transition(.opacity)
            }

            // Float above the live screen content so the system glass can refract and blur it.
            NativeLiquidTabBar(selection: $selectedTab)
                .padding(.horizontal, 12)
                .padding(.bottom, 5)
        }
        .sheet(isPresented: $showRecruitment) { NativeRecruitmentApplicantView() }
        .sheet(isPresented: $showSupport) { NativeSupportReportView(stations: model.stations) }
        .sheet(isPresented: $showAppearance) {
            NativeAppearancePickerView().environmentObject(model)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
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
                Image(systemName: "paintpalette")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 40, height: 40)
                    .background(.ultraThinMaterial, in: Circle())
                    .overlay(Circle().stroke(.white.opacity(0.24), lineWidth: 0.9))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Pilih background aplikasi")

            Button { Task { await model.refreshSchedule() } } label: {
                Image(systemName: model.isLoading ? "arrow.2.circlepath" : "arrow.clockwise")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 40, height: 40)
                    .background(.ultraThinMaterial, in: Circle())
                    .overlay(Circle().stroke(.white.opacity(0.24), lineWidth: 0.9))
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
        GeometryReader { proxy in
            Group {
#if compiler(>=6.2)
                if #available(iOS 26.0, *) { liquidGlassBar(width: proxy.size.width) }
                else { fallbackBar(width: proxy.size.width) }
#else
                fallbackBar(width: proxy.size.width)
#endif
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(height: 70)
        .padding(.bottom, 2)
    }

#if compiler(>=6.2)
    @available(iOS 26.0, *)
    private func liquidGlassBar(width: CGFloat) -> some View {
        GlassEffectContainer(spacing: 18) {
            HStack(spacing: 2) {
                ForEach(NativeTab.allCases) { tab in
                    Button {
                        withAnimation(.spring(response: 0.48, dampingFraction: 0.72, blendDuration: 0.18)) { selection = tab }
                    } label: {
                        ZStack {
                            if selection == tab {
                                Capsule()
                                    .fill(.clear)
                                    .glassEffect(.regular.interactive(), in: Capsule())
                                    .glassEffectID("depo-active-nav-lens", in: glassNamespace)
                                    .transition(.identity)
                            }
                            tabLabel(tab)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 8)
                        }
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(6)
            .glassEffect(.regular.interactive(), in: Capsule())
            .overlay(Capsule().stroke(.white.opacity(0.26), lineWidth: 0.8))
            .simultaneousGesture(DragGesture(minimumDistance: 5, coordinateSpace: .local)
                .onChanged { value in
                    let itemWidth = width / CGFloat(NativeTab.allCases.count)
                    let index = min(max(Int(value.location.x / max(itemWidth, 1)), 0), NativeTab.allCases.count - 1)
                    if selection.rawValue != index {
                        withAnimation(.interactiveSpring(response: 0.26, dampingFraction: 0.78)) {
                            selection = NativeTab(rawValue: index) ?? .dashboard
                        }
                    }
                }
                .onEnded { value in
                    let itemWidth = width / CGFloat(NativeTab.allCases.count)
                    let index = min(max(Int(value.location.x / max(itemWidth, 1)), 0), NativeTab.allCases.count - 1)
                    withAnimation(.spring(response: 0.46, dampingFraction: 0.70, blendDuration: 0.18)) {
                        selection = NativeTab(rawValue: index) ?? .dashboard
                    }
                })
        }
        .padding(.horizontal, 1)
    }
#endif

    private func fallbackBar(width: CGFloat) -> some View {
        HStack(spacing: 2) {
            ForEach(NativeTab.allCases) { tab in
                Button {
                    withAnimation(.spring(response: 0.48, dampingFraction: 0.72)) { selection = tab }
                } label: {
                    ZStack {
                        if selection == tab {
                            Capsule().fill(.white.opacity(0.13))
                                .overlay(Capsule().stroke(.white.opacity(0.27), lineWidth: 0.9))
                                .shadow(color: .white.opacity(0.08), radius: 9, y: 0)
                                .matchedGeometryEffect(id: "depo-fallback-nav-lens", in: glassNamespace)
                        }
                        tabLabel(tab).frame(maxWidth: .infinity).padding(.vertical, 8)
                    }
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(6)
        .background(.ultraThinMaterial, in: Capsule())
        .background(.black.opacity(0.10), in: Capsule())
        .overlay(Capsule().stroke(.white.opacity(0.25), lineWidth: 0.9))
        .shadow(color: .black.opacity(0.18), radius: 18, y: 7)
        .simultaneousGesture(DragGesture(minimumDistance: 5, coordinateSpace: .local)
            .onChanged { value in
                let itemWidth = width / CGFloat(NativeTab.allCases.count)
                let index = min(max(Int(value.location.x / max(itemWidth, 1)), 0), NativeTab.allCases.count - 1)
                if selection.rawValue != index {
                    withAnimation(.interactiveSpring(response: 0.26, dampingFraction: 0.78)) { selection = NativeTab(rawValue: index) ?? .dashboard }
                }
            }
            .onEnded { value in
                let itemWidth = width / CGFloat(NativeTab.allCases.count)
                let index = min(max(Int(value.location.x / max(itemWidth, 1)), 0), NativeTab.allCases.count - 1)
                withAnimation(.spring(response: 0.46, dampingFraction: 0.70)) { selection = NativeTab(rawValue: index) ?? .dashboard }
            })
        .padding(.horizontal, 1)
    }

    private func tabLabel(_ tab: NativeTab) -> some View {
        VStack(spacing: 5) {
            Image(systemName: tab.symbol)
                .font(.system(size: 17, weight: selection == tab ? .semibold : .regular))
                .symbolEffect(.bounce, value: selection == tab)
            Text(tab.title)
                .font(.system(size: 9, weight: selection == tab ? .bold : .medium, design: .rounded))
        }
        .foregroundStyle(selection == tab ? .white : .white.opacity(0.70))
        .frame(minHeight: 43)
    }
}

// MARK: - Dashboard

private struct NativeDashboardView: View {
    @EnvironmentObject private var model: NativeAppModel
    let onRecruitment: () -> Void
    let onSupport: () -> Void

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
                    favoriteStationStrip
                    scheduleCard(at: clock.date)
                    upcomingCard(at: clock.date)
                    Button(action: onRecruitment) {
                        HStack(spacing: 10) {
                            Image(systemName: "person.badge.plus").font(.system(size: 16, weight: .semibold))
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Recruitment Admin").font(.system(size: 12, weight: .semibold))
                                Text("Pendaftaran dan pemeriksaan status lamaran").font(.system(size: 9)).foregroundStyle(.white.opacity(0.62))
                            }
                            Spacer()
                            Image(systemName: "chevron.right").font(.system(size: 10, weight: .bold))
                        }
                        .foregroundStyle(.white)
                        .padding(14)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 17, style: .continuous).stroke(.white.opacity(0.22), lineWidth: 1))
                    }.buttonStyle(.plain)
                    Button(action: onSupport) {
                        HStack(spacing: 10) {
                            Image(systemName: "bubble.left.and.exclamationmark.bubble.right").font(.system(size: 16, weight: .semibold))
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Pusat Bantuan & Laporan").font(.system(size: 12, weight: .semibold))
                                Text("Laporkan insiden atau kirim saran").font(.system(size: 9)).foregroundStyle(.white.opacity(0.62))
                            }
                            Spacer()
                            Image(systemName: "chevron.right").font(.system(size: 10, weight: .bold))
                        }
                        .foregroundStyle(.white).padding(14)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 17, style: .continuous).stroke(.white.opacity(0.22), lineWidth: 1))
                    }.buttonStyle(.plain)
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
                Image(systemName: "tram.fill").font(.system(size: 15)).foregroundStyle(Color.white.opacity(0.78))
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

    private var favoriteStationStrip: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("STASIUN FAVORIT · PANTAU CEPAT").font(.system(size: 8, weight: .heavy, design: .monospaced)).tracking(1).foregroundStyle(.white.opacity(0.62))
                Spacer()
                Text("\(model.favoriteStations.count)/6").font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.5))
            }
            if model.favoriteStations.isEmpty {
                Text("Buka tab Stasiun lalu tekan bintang untuk menyimpan hingga 6 stasiun favorit.")
                    .font(.system(size: 10)).foregroundStyle(.white.opacity(0.58)).frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12).background(.white.opacity(0.055), in: RoundedRectangle(cornerRadius: 14))
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 7) {
                        ForEach(model.favoriteStations) { station in
                            Button { Task { await model.selectStation(station) } } label: {
                                HStack(spacing: 6) {
                                    Image(systemName: "star.fill").font(.system(size: 8))
                                    Text("\(station.code) · \(station.shortName)").font(.system(size: 10, weight: .semibold))
                                }
                                .foregroundStyle(.white).padding(.horizontal, 11).padding(.vertical, 9)
                                .background(.ultraThinMaterial, in: Capsule()).overlay(Capsule().stroke(.white.opacity(0.2), lineWidth: 0.8))
                            }.buttonStyle(.plain)
                        }
                    }
                }
            }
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
                    .background(Color.white.opacity(0.12), in: Capsule())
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
                        HStack(spacing: 8) {
                            Button { Task { await model.selectStation(station) } } label: {
                                HStack(spacing: 12) {
                                    Text(station.code.isEmpty ? "—" : station.code)
                                        .font(.system(size: 11, weight: .heavy, design: .monospaced))
                                        .foregroundStyle(.white).frame(width: 52, height: 48)
                                        .background(Color.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 13))
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(station.name).font(.system(size: 14, weight: .semibold, design: .rounded)).foregroundStyle(.white)
                                        Text(station.id == model.selectedStationID ? "Sedang dipantau" : station.id)
                                            .font(.system(size: 9, weight: .medium, design: .monospaced)).foregroundStyle(.white.opacity(0.58))
                                    }
                                    Spacer(minLength: 2)
                                    if station.id == model.selectedStationID { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.white.opacity(0.86)) }
                                    else { Image(systemName: "chevron.right").font(.system(size: 10, weight: .bold)).foregroundStyle(.white.opacity(0.42)) }
                                }
                                .padding(11).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            Button { model.toggleFavorite(station.id) } label: {
                                Image(systemName: model.favoriteStationIDs.contains(station.id) ? "star.fill" : "star")
                                    .font(.system(size: 16, weight: .semibold)).foregroundStyle(.white.opacity(0.86))
                                    .frame(width: 42, height: 48)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel(model.favoriteStationIDs.contains(station.id) ? "Hapus favorit" : "Tambah favorit")
                        }
                        .background(.white.opacity(station.id == model.selectedStationID ? 0.14 : 0.075), in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 17, style: .continuous).stroke(.white.opacity(station.id == model.selectedStationID ? 0.28 : 0.12), lineWidth: 1))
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
