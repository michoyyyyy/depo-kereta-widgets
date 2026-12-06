import SwiftUI
import WidgetKit
import UniformTypeIdentifiers

// Native admin, director and Recruitment workspaces.
// All actions use the existing role-checked API; no WebView or JSON payload editor is exposed.

struct NativeManagementConsoleView: View {
    enum Mode { case admin, director }
    let mode: Mode

    @EnvironmentObject private var model: NativeAppModel
    @State private var role = "station"
    @State private var stationID = "delanggu"
    @State private var password = ""
    @State private var token = ""
    @State private var busy = false
    @State private var notice = "Masuk menggunakan akun yang sesuai."
    @State private var section = "Jadwal"

    // Station operations
    @State private var scheduleRows: [NativeScheduleDraft] = []
    @State private var bannerActive = false
    @State private var bannerTitle = ""
    @State private var bannerText = ""
    @State private var bannerTone = "neutral"
    @State private var newStationPassword = ""

    // Director / Recruitment
    @State private var applications: [NativeRecruitmentApplication] = []
    @State private var recruitmentEnabled = false
    @State private var recruitmentUseCountdown = false
    @State private var recruitmentOpensAt = Date.now.addingTimeInterval(3600)
    @State private var recruitmentFilter = "ALL"
    @State private var recruitmentCounts: [String: Int] = [:]
    @State private var stationsAdmin: [NativeStationDraft] = []
    @State private var newStationID = ""
    @State private var newStationCode = ""
    @State private var newStationName = ""
    @State private var newStationElev = ""
    @State private var newStationDaop = "DAOP 6 Yogyakarta"
    @State private var newStationCorridor = ""
    @State private var ongoingActive = false
    @State private var ongoingTitle = ""
    @State private var ongoingSubtitle = ""
    @State private var ongoingEta = ""
    @State private var ongoingEtaMode = "text"
    @State private var ongoingTargetAt = Date.now.addingTimeInterval(3600)
    @State private var showDeleteStation = false
    @State private var stationToDelete: NativeStationDraft?
    @State private var editingStation: NativeStationDraft?
    @Namespace private var sectionGlassNamespace
    @State private var publicCountdownActive = false
    @State private var publicCountdownTitle = ""
    @State private var publicCountdownSubtitle = ""
    @State private var publicCountdownTargetAt = Date.now.addingTimeInterval(3600)
    @State private var lastUpdatedMapText = ""
    @State private var lastUpdatedMap: [String: String] = [:]
    @State private var selectedMapStationID = ""

    // Global controls and native Locotrack
    @State private var globalBannerTitle = "Informasi Operasional Depo Kereta"
    @State private var globalBannerText = ""
    @State private var globalBannerTone = "neutral"
    @State private var globalBannerActive = true
    @State private var globalThemeStart = "#080808"
    @State private var globalThemeEnd = "#202020"
    @State private var locotrackAccess: [NativeLocotrackAccess] = []
    @State private var locotrackUserID = ""
    @State private var locotrackDisplayName = ""
    @State private var locotrackAutoRefresh = true
    @State private var locotrackRefreshInterval = 5
    @State private var locotrackTrains: [NativeLocotrackTrain] = []
    @State private var locotrackServerCount = 0
    @State private var locotrackPlayerCount = 0
    @State private var locotrackTopSpeed = 0.0
    @State private var locotrackUpdatedAt: Date?
    @State private var locotrackAccessDeleteID = ""
    @State private var showDeleteLocotrackAccess = false
    @State private var showScheduleImporter = false

    // Native system tools: protected monitoring and Web Push administration.
    @State private var systemMonitoring: [String: Any] = [:]
    @State private var analyticsPayload: [String: Any] = [:]
    @State private var pushHistory: [[String: Any]] = []
    @State private var pushTitle = ""
    @State private var pushBody = ""
    @State private var pushCategory = "announcements"
    @State private var pushURL = "/"
    @State private var supportReports: [[String: Any]] = []
    @State private var auditLogs: [[String: Any]] = []
    @State private var supportFilter = "open"

    private var isDirector: Bool { mode == .director }
    private var canManageSystem: Bool { isDirector || role == "master" }
    private var displayRole: String {
        if isDirector { return "Direktur" }
        return role == "master" ? "Admin Master" : "Admin Stasiun · \(stationID)"
    }
    private var availableSections: [String] {
        if isDirector { return ["Recruitment", "Stasiun", "Update", "Global", "Locotrack", "Laporan", "Audit", "Sistem"] }
        if role == "master" { return ["Jadwal", "Banner", "Password", "Laporan", "Sistem"] }
        return ["Jadwal", "Banner", "Password"]
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 17) {
                header
                if token.isEmpty { loginCard } else { workspace }
            }
            .padding(.horizontal, 18)
            .padding(.top, 12)
            .padding(.bottom, 28)
        }
        .onAppear {
            if stationsAdmin.isEmpty { stationID = model.selectedStationID }
            locotrackAutoRefresh = UserDefaults.standard.object(forKey: "depo.locotrack.autoRefresh") as? Bool ?? true
            locotrackRefreshInterval = UserDefaults.standard.object(forKey: "depo.locotrack.interval") as? Int ?? 5
        }
        .confirmationDialog("Hapus stasiun ini?", isPresented: $showDeleteStation, titleVisibility: .visible) {
            Button("Hapus stasiun", role: .destructive) {
                if let item = stationToDelete { Task { await deleteStation(item) } }
            }
            Button("Batal", role: .cancel) { stationToDelete = nil }
        } message: {
            Text("Penghapusan dapat ikut menghapus jadwal, banner, dan akun admin stasiun. Stasiun inti akan ditolak oleh server.")
        }
        .confirmationDialog("Hapus akses Locotrack?", isPresented: $showDeleteLocotrackAccess, titleVisibility: .visible) {
            Button("Hapus akses", role: .destructive) { Task { await mutateLocotrackAccess(action: "delete-access", payload: ["user_id": locotrackAccessDeleteID]) } }
            Button("Batal", role: .cancel) { locotrackAccessDeleteID = "" }
        } message: {
            Text("Akun tersebut tidak akan dapat mengakses Locotrack setelah dihapus.")
        }
        .sheet(item: $editingStation) { station in
            NativeStationEditSheet(station: station) { code, name, shortName, elevation, daop, corridor in
                Task { await saveStation(stationID: station.id, code: code, name: name, shortName: shortName, elevation: elevation, daop: daop, corridor: corridor) }
            }
        }
        .fileImporter(isPresented: $showScheduleImporter, allowedContentTypes: [.json, .commaSeparatedText], allowsMultipleSelection: false) { result in
            do {
                let urls = try result.get()
                guard let url = urls.first else { return }
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                let data = try Data(contentsOf: url)
                if url.pathExtension.lowercased() == "csv" {
                    scheduleRows = try parseScheduleCSV(data)
                    notice = "CSV dibaca: \(scheduleRows.count) jadwal. Periksa data lalu tekan Simpan semua jadwal."
                } else {
                    guard let raw = try JSONSerialization.jsonObject(with: data) as? [[String: Any]], !raw.isEmpty, raw.count <= 10000 else {
                        throw NativeManagementError.server("Backup harus berupa array jadwal berisi 1–10.000 perjalanan.")
                    }
                    scheduleRows = raw.map(NativeScheduleDraft.init(dictionary:))
                    notice = "Backup dibaca: \(scheduleRows.count) jadwal. Tekan Simpan semua jadwal untuk menerapkannya ke server."
                }
            } catch { notice = "Restore gagal: \(error.localizedDescription)" }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(isDirector ? "Direktur" : "Admin")
                .font(.system(size: 30, weight: .bold, design: .rounded)).tracking(-0.8)
            Text(isDirector ? "Ruang kendali dan pengelolaan Depo Kereta." : "Kelola jadwal, pengumuman, dan akses stasiun.")
                .font(.system(size: 12)).foregroundStyle(.white.opacity(0.68))
        }
    }

    private var loginCard: some View {
        VStack(alignment: .leading, spacing: 13) {
            Label("AUTENTIKASI AMAN", systemImage: "lock.shield")
                .font(.system(size: 10, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.72))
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
                Text("Login Direktur diverifikasi oleh server. Hak Recruitment dan pengaturan global tetap diperiksa pada setiap permintaan.")
                    .font(.system(size: 11)).foregroundStyle(.white.opacity(0.65))
            }
            SecureField("Password", text: $password)
                .textContentType(.password)
                .nativeFieldStyle()
            Button {
                Task { await login() }
            } label: {
                HStack(spacing: 8) {
                    if busy { ProgressView().tint(.white) }
                    Text("Masuk")
                }
                .font(.system(size: 13, weight: .semibold))
                .frame(maxWidth: .infinity).padding(.vertical, 14)
                .foregroundStyle(.white)
                .background(.white.opacity(0.14), in: Capsule())
                .overlay(Capsule().stroke(.white.opacity(0.30), lineWidth: 1))
            }
            .buttonStyle(.plain).disabled(busy || password.isEmpty)
            Text(notice).font(.system(size: 10)).foregroundStyle(.white.opacity(0.65))
        }
        .nativeGlassPanel()
    }

    private var workspace: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("SESI AKTIF").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.65))
                    Text(displayRole).font(.system(size: 15, weight: .bold, design: .rounded))
                }
                Spacer()
                Button("Keluar") { logout() }
                    .font(.system(size: 11, weight: .semibold)).foregroundStyle(.white.opacity(0.76))
            }
            if !isDirector && role == "master" {
                Picker("Stasiun yang dikelola", selection: $stationID) {
                    ForEach(model.stations) { station in Text("\(station.name) · \(station.code)").tag(station.id) }
                }
                .tint(.white)
                .nativeGlassPanel()
                .onChange(of: stationID) { _, _ in Task { await loadStationData() } }
            }
            sectionPicker
            Group {
                if section == "Sistem" && canManageSystem {
                    systemSection
                } else if isDirector {
                    switch section {
                    case "Stasiun": directorStationsSection
                    case "Update": ongoingUpdateSection
                    case "Global": globalControlSection
                    case "Locotrack": locotrackSection
                    case "Laporan": supportReportsSection
                    case "Audit": auditSection
                    default: recruitmentSection
                    }
                } else {
                    switch section {
                    case "Banner": bannerSection
                    case "Password": passwordSection
                    default: schedulesSection
                    }
                }
            }
            Text(notice)
                .font(.system(size: 10, weight: .medium, design: .rounded))
                .foregroundStyle(.white.opacity(0.65))
                .textSelection(.enabled)
        }
        .task { await loadWorkspace() }
        .task(id: section) {
            guard section == "Locotrack", isDirector, !token.isEmpty else { return }
            await loadLocotrackAccess()
            while !Task.isCancelled && !token.isEmpty {
                await loadLocotrackSnapshot()
                guard locotrackAutoRefresh else { break }
                try? await Task.sleep(nanoseconds: UInt64(max(5, min(30, locotrackRefreshInterval))) * 1_000_000_000)
            }
        }
        .task(id: section) {
            guard isDirector, !token.isEmpty else { return }
            if section == "Laporan" { await loadSupportReports() }
            if section == "Audit" { await loadAuditLogs() }
        }
    }

    private var sectionPicker: some View {
        GeometryReader { geometry in
            Group {
#if compiler(>=6.2)
                if #available(iOS 26.0, *) {
                    glassSectionPicker(width: geometry.size.width)
                } else {
                    fallbackSectionPicker(width: geometry.size.width)
                }
#else
                fallbackSectionPicker(width: geometry.size.width)
#endif
            }
        }
        .frame(height: 48)
    }

#if compiler(>=6.2)
    @available(iOS 26.0, *)
    private func glassSectionPicker(width: CGFloat) -> some View {
        GlassEffectContainer(spacing: 12) {
            HStack(spacing: 3) {
                ForEach(availableSections, id: \.self) { item in
                    Button {
                        withAnimation(.spring(response: 0.48, dampingFraction: 0.70, blendDuration: 0.18)) { section = item }
                    } label: {
                        ZStack {
                            if section == item {
                                Capsule().fill(.clear)
                                    .glassEffect(.regular.interactive(), in: Capsule())
                                    .glassEffectID("depo-management-section-lens", in: sectionGlassNamespace)
                            }
                            Text(item)
                                .font(.system(size: 11, weight: section == item ? .bold : .medium))
                                .foregroundStyle(.white.opacity(section == item ? 1 : 0.68))
                                .frame(maxWidth: .infinity).padding(.horizontal, 8).padding(.vertical, 10)
                        }
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(5)
            .glassEffect(.regular, in: Capsule())
            .overlay(Capsule().stroke(.white.opacity(0.22), lineWidth: 0.8))
            .simultaneousGesture(sectionDrag(width: width))
        }
    }
#endif

    private func fallbackSectionPicker(width: CGFloat) -> some View {
        HStack(spacing: 3) {
            ForEach(availableSections, id: \.self) { item in
                Button {
                    withAnimation(.spring(response: 0.48, dampingFraction: 0.70)) { section = item }
                } label: {
                    ZStack {
                        if section == item {
                            Capsule().fill(.white.opacity(0.13))
                                .overlay(Capsule().stroke(.white.opacity(0.28), lineWidth: 0.8))
                                .matchedGeometryEffect(id: "depo-management-fallback-lens", in: sectionGlassNamespace)
                        }
                        Text(item).font(.system(size: 11, weight: section == item ? .bold : .medium))
                            .foregroundStyle(.white.opacity(section == item ? 1 : 0.68))
                            .frame(maxWidth: .infinity).padding(.horizontal, 8).padding(.vertical, 10)
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .padding(5)
        .background(.ultraThinMaterial, in: Capsule())
        .background(.black.opacity(0.10), in: Capsule())
        .overlay(Capsule().stroke(.white.opacity(0.22), lineWidth: 0.8))
        .simultaneousGesture(sectionDrag(width: width))
    }

    private func sectionDrag(width: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 8)
            .onChanged { value in
                let itemWidth = max(1, (width - 10) / CGFloat(max(availableSections.count, 1)))
                let relativeX = max(0, min(width - 10, value.location.x - 5))
                let index = min(max(Int(relativeX / itemWidth), 0), availableSections.count - 1)
                if availableSections[index] != section {
                    withAnimation(.interactiveSpring(response: 0.24, dampingFraction: 0.78)) { section = availableSections[index] }
                }
            }
            .onEnded { value in
                let itemWidth = max(1, (width - 10) / CGFloat(max(availableSections.count, 1)))
                let relativeX = max(0, min(width - 10, value.location.x - 5))
                let index = min(max(Int(relativeX / itemWidth), 0), availableSections.count - 1)
                withAnimation(.spring(response: 0.46, dampingFraction: 0.70)) { section = availableSections[index] }
            }
    }

    // MARK: Admin station workspace

    private var schedulesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionTitle("Jadwal kereta", subtitle: "Edit perjalanan secara langsung. Jadwal lama tidak dihapus sebelum tombol simpan ditekan.")
            Button { scheduleRows.append(NativeScheduleDraft()) } label: {
                Label("Tambah perjalanan", systemImage: "plus")
                    .font(.system(size: 11, weight: .semibold)).frame(maxWidth: .infinity).padding(12)
                    .background(.black.opacity(0.10), in: Capsule()).overlay(Capsule().stroke(.white.opacity(0.20), lineWidth: 1))
            }.buttonStyle(.plain)
            HStack(spacing: 8) {
                ShareLink(item: scheduleBackupText, preview: SharePreview("Backup jadwal \(stationID.uppercased())")) {
                    Label("Backup", systemImage: "square.and.arrow.up").font(.system(size: 10, weight: .semibold)).frame(maxWidth: .infinity).padding(11)
                        .background(.white.opacity(0.07), in: Capsule()).overlay(Capsule().stroke(.white.opacity(0.20), lineWidth: 1))
                }.disabled(scheduleRows.isEmpty)
                Button { showScheduleImporter = true } label: {
                    Label("Restore JSON", systemImage: "square.and.arrow.down").font(.system(size: 10, weight: .semibold)).frame(maxWidth: .infinity).padding(11)
                        .background(.white.opacity(0.07), in: Capsule()).overlay(Capsule().stroke(.white.opacity(0.20), lineWidth: 1))
                }
            }.buttonStyle(.plain)
            Button { showScheduleImporter = true } label: {
                Label("Import CSV (jadwal massal)", systemImage: "tablecells")
                    .font(.system(size: 10, weight: .semibold)).frame(maxWidth: .infinity).padding(11)
                    .background(.white.opacity(0.07), in: Capsule()).overlay(Capsule().stroke(.white.opacity(0.20), lineWidth: 1))
            }.buttonStyle(.plain)
            HStack(spacing: 8) {
                Button("Aktifkan semua") { for index in scheduleRows.indices { scheduleRows[index].active = true } }
                    .font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.82))
                Button("Urutkan waktu") { scheduleRows.sort { $0.sortMinutes < $1.sortMinutes } }
                    .font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.82))
            }
            if scheduleRows.isEmpty {
                Text("Belum ada data jadwal pada stasiun ini atau data sedang dimuat.")
                    .font(.system(size: 11)).foregroundStyle(.white.opacity(0.62)).padding(14).nativeGlassPanel()
            }
            ForEach($scheduleRows) { $row in
                VStack(alignment: .leading, spacing: 9) {
                    HStack {
                        Text("PERJALANAN KA").font(.system(size: 9, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.60))
                        Spacer()
                        Toggle("Aktif", isOn: $row.active).labelsHidden().tint(.white.opacity(0.75))
                        Button(role: .destructive) { scheduleRows.removeAll { $0.id == row.id } } label: {
                            Image(systemName: "trash").font(.system(size: 12, weight: .semibold)).foregroundStyle(.white.opacity(0.70))
                        }
                    }
                    HStack {
                        field("Nomor KA", text: $row.number)
                        field("Relasi", text: $row.relation)
                    }
                    field("Nama kereta", text: $row.name)
                    HStack {
                        field("Datang (jam/Ls)", text: $row.arrival)
                        field("Berangkat", text: $row.departure)
                    }
                    Picker("Status", selection: $row.status) {
                        ForEach(["REGULER", "FAKULTATIF", "KLB", "DINAS"], id: \.self) { Text($0).tag($0) }
                    }
                    .tint(.white)
                }
                .nativeGlassPanel()
            }
            Button { Task { await saveSchedules() } } label: { actionLabel("Simpan semua jadwal") }
                .buttonStyle(.plain).disabled(busy || scheduleRows.isEmpty)
        }
    }

    private var bannerSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionTitle("Pengumuman stasiun", subtitle: "Kelola banner informasi yang tampil di publik.")
            Toggle("Aktifkan banner", isOn: $bannerActive).tint(.white.opacity(0.78))
            field("Judul pengumuman", text: $bannerTitle)
            textArea("Isi pengumuman", text: $bannerText, minHeight: 116)
            Picker("Jenis", selection: $bannerTone) {
                Text("Netral").tag("neutral")
                Text("Operasional").tag("amber")
                Text("Layanan").tag("cyan")
                Text("Peringatan").tag("rose")
            }.tint(.white)
            Button { Task { await saveBanner() } } label: { actionLabel("Simpan pengumuman") }
                .buttonStyle(.plain).disabled(busy)
        }
        .nativeGlassPanel()
    }

    private var passwordSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionTitle("Keamanan akun", subtitle: "Ganti password admin stasiun yang sedang dikelola.")
            SecureField("Password baru (minimal 10 karakter)", text: $newStationPassword).nativeFieldStyle()
            Button { Task { await saveStationPassword() } } label: { actionLabel("Perbarui password") }
                .buttonStyle(.plain).disabled(busy || newStationPassword.count < 10)
        }
        .nativeGlassPanel()
    }

    // MARK: Director workspace

    private var recruitmentSection: some View {
        VStack(alignment: .leading, spacing: 13) {
            sectionTitle("Recruitment", subtitle: "Buka pendaftaran, atur countdown, tinjau pelamar, dan kirim keputusan.")
            VStack(alignment: .leading, spacing: 10) {
                Toggle("Aktifkan halaman Recruitment", isOn: $recruitmentEnabled).tint(.white.opacity(0.78))
                Toggle("Gunakan countdown pembukaan", isOn: $recruitmentUseCountdown).tint(.white.opacity(0.78))
                if recruitmentUseCountdown {
                    DatePicker("Waktu pembukaan", selection: $recruitmentOpensAt, displayedComponents: [.date, .hourAndMinute])
                        .datePickerStyle(.compact)
                }
                Button { Task { await saveRecruitmentSettings() } } label: { actionLabel("Simpan pengaturan Recruitment") }
                    .buttonStyle(.plain).disabled(busy)
            }
            .nativeGlassPanel()

            HStack {
                sectionTitle("Lamaran masuk", subtitle: "Perbarui status dan catatan untuk pelamar.")
                Spacer()
                Button { Task { await loadRecruitment() } } label: { Image(systemName: "arrow.clockwise").foregroundStyle(.white) }
                    .buttonStyle(.plain)
            }
            Picker("Filter status", selection: $recruitmentFilter) {
                Text("Semua").tag("ALL")
                Text("Pending").tag("pending")
                Text("Ditinjau").tag("reviewing")
                Text("Disetujui").tag("approved")
                Text("Ditolak").tag("rejected")
            }
            .tint(.white)
            HStack(spacing: 7) {
                countPill("Pending", value: recruitmentCounts["pending"] ?? 0)
                countPill("Ditinjau", value: recruitmentCounts["reviewing"] ?? 0)
                countPill("Setuju", value: recruitmentCounts["approved"] ?? 0)
                countPill("Tolak", value: recruitmentCounts["rejected"] ?? 0)
            }
            if applications.isEmpty {
                Text("Belum ada lamaran pada filter ini.").font(.system(size: 11)).foregroundStyle(.white.opacity(0.62)).nativeGlassPanel()
            }
            ForEach(applications) { item in
                NativeRecruitmentApplicationCard(
                    application: item,
                    onSave: { status, note in Task { await updateApplication(item.id, status: status, note: note) } },
                    onResend: { Task { await resendDecision(item.id) } },
                    onDelete: { Task { await deleteApplication(item.id) } }
                )
            }
        }
        .onChange(of: recruitmentFilter) { _, _ in Task { await loadRecruitment() } }
    }

    private var directorStationsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionTitle("Manajemen stasiun", subtitle: "Tambah stasiun baru atau hapus stasiun yang tidak dilindungi sistem.")
            VStack(spacing: 9) {
                field("ID stasiun (huruf kecil)", text: $newStationID)
                    .textInputAutocapitalization(.never)
                field("Kode stasiun", text: $newStationCode).textInputAutocapitalization(.characters)
                field("Nama stasiun", text: $newStationName)
                field("Elevasi", text: $newStationElev)
                field("DAOP", text: $newStationDaop)
                field("Koridor", text: $newStationCorridor)
                Button { Task { await createStation() } } label: { actionLabel("Tambah stasiun") }
                    .buttonStyle(.plain).disabled(busy || newStationID.isEmpty || newStationCode.isEmpty || newStationName.isEmpty)
            }
            .nativeGlassPanel()
            ForEach(stationsAdmin) { station in
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(station.name).font(.system(size: 13, weight: .semibold))
                        Text("\(station.code) · \(station.id)").font(.system(size: 9, design: .monospaced)).foregroundStyle(.white.opacity(0.60))
                    }
                    Spacer()
                    Button("Edit") { editingStation = station }
                        .font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.82))
                        .padding(.horizontal, 10).padding(.vertical, 8)
                        .background(.white.opacity(0.08), in: Capsule())
                    Button(role: .destructive) {
                        stationToDelete = station; showDeleteStation = true
                    } label: { Image(systemName: "trash").foregroundStyle(.white.opacity(0.72)).padding(9).background(.white.opacity(0.08), in: Circle()) }
                }
                .nativeGlassPanel()
            }
        }
    }

    private var ongoingUpdateSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionTitle("Informasi & maintenance", subtitle: "Kelola pengumuman berjalan dan countdown publik website.")
            Toggle("Aktifkan informasi update", isOn: $ongoingActive).tint(.white.opacity(0.78))
            field("Judul", text: $ongoingTitle)
            textArea("Deskripsi", text: $ongoingSubtitle, minHeight: 92)
            Picker("Mode estimasi", selection: $ongoingEtaMode) {
                Text("Teks manual").tag("text")
                Text("Countdown otomatis").tag("timer")
            }.tint(.white)
            if ongoingEtaMode == "timer" {
                DatePicker("Target selesai", selection: $ongoingTargetAt, displayedComponents: [.date, .hourAndMinute])
            } else {
                field("Teks estimasi", text: $ongoingEta)
            }
            Divider().overlay(.white.opacity(0.16))
            Text("COUNTDOWN PUBLIK").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.65))
            Toggle("Aktifkan countdown publik", isOn: $publicCountdownActive).tint(.white.opacity(0.78))
            field("Judul countdown publik", text: $publicCountdownTitle)
            field("Deskripsi countdown publik", text: $publicCountdownSubtitle)
            DatePicker("Target countdown publik", selection: $publicCountdownTargetAt, displayedComponents: [.date, .hourAndMinute])
            Divider().overlay(.white.opacity(0.16))
            Text("PEMBARUAN PETA STASIUN").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.65))
            Picker("Stasiun", selection: $selectedMapStationID) {
                ForEach(stationsAdmin) { station in Text("\(station.name) · \(station.code)").tag(station.id) }
            }.tint(.white)
                .onChange(of: selectedMapStationID) { _, stationID in lastUpdatedMapText = lastUpdatedMap[stationID] ?? "" }
            field("Keterangan pembaruan (contoh: 6 Des 2026, 09.30 WIB)", text: $lastUpdatedMapText)
            Button { Task { await saveMapUpdate() } } label: { actionLabel("Simpan waktu pembaruan peta") }
                .buttonStyle(.plain).disabled(busy)
            Button { Task { await saveOngoingUpdate() } } label: { actionLabel("Simpan informasi update") }
                .buttonStyle(.plain).disabled(busy)
        }
        .nativeGlassPanel()
    }

    // MARK: Director global controls

    private var globalControlSection: some View {
        VStack(alignment: .leading, spacing: 13) {
            sectionTitle("Kontrol global", subtitle: "Broadcast pengumuman dan operasi jadwal lintas stasiun. Setiap perubahan tetap diperiksa oleh API server.")
            VStack(alignment: .leading, spacing: 10) {
                Text("BROADCAST BANNER SELURUH STASIUN").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.62))
                Toggle("Aktifkan banner global", isOn: $globalBannerActive).tint(.white.opacity(0.78))
                field("Judul pengumuman", text: $globalBannerTitle)
                textArea("Isi pengumuman", text: $globalBannerText, minHeight: 90)
                Picker("Jenis", selection: $globalBannerTone) {
                    Text("Netral").tag("neutral")
                    Text("Operasional").tag("amber")
                    Text("Peringatan").tag("rose")
                }.tint(.white)
                Button { Task { await applyGlobalBanner(active: globalBannerActive) } } label: { actionLabel("Terapkan ke seluruh stasiun") }
                    .buttonStyle(.plain).disabled(busy || globalBannerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Button(role: .destructive) { Task { await applyGlobalBanner(active: false) } } label: { actionLabel("Matikan semua banner") }
                    .buttonStyle(.plain).disabled(busy)
            }
            .nativeGlassPanel()

            VStack(alignment: .leading, spacing: 10) {
                Text("GLOBAL APP APPEARANCE").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.62))
                Text("Tema standar aplikasi native. Pengguna tetap dapat memilih background personal; material Liquid Glass tetap netral.")
                    .font(.system(size: 10)).foregroundStyle(.white.opacity(0.62))
                field("Background awal HEX", text: $globalThemeStart)
                field("Background akhir HEX", text: $globalThemeEnd)
                Button { Task { await saveGlobalAppTheme() } } label: { actionLabel("Simpan tema global aplikasi") }
                    .buttonStyle(.plain).disabled(busy || !isValidHex(globalThemeStart) || !isValidHex(globalThemeEnd))
            }
            .nativeGlassPanel()

            VStack(alignment: .leading, spacing: 10) {
                Text("OPERASI JADWAL GLOBAL").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.62))
                Text("Sumber jadwal dibaca ulang dari server sebelum ditulis. Jadwal non-KLB dipertahankan. Proses berjalan per stasiun dan melaporkan kegagalan parsial.")
                    .font(.system(size: 10)).foregroundStyle(.white.opacity(0.62))
                Button { Task { await runGlobalScheduleOperation(enableKLB: true, sort: false) } } label: { actionLabel("Aktifkan semua jadwal KLB") }
                    .buttonStyle(.plain).disabled(busy || stationsAdmin.isEmpty)
                Button(role: .destructive) { Task { await runGlobalScheduleOperation(enableKLB: false, sort: false) } } label: { actionLabel("Sembunyikan semua jadwal KLB") }
                    .buttonStyle(.plain).disabled(busy || stationsAdmin.isEmpty)
                Button { Task { await runGlobalScheduleOperation(enableKLB: nil, sort: true) } } label: { actionLabel("Urutkan jadwal semua stasiun") }
                    .buttonStyle(.plain).disabled(busy || stationsAdmin.isEmpty)
            }
            .nativeGlassPanel()
        }
    }

    // MARK: Native Locotrack

    private var locotrackSection: some View {
        VStack(alignment: .leading, spacing: 13) {
            sectionTitle("Locotrack Live", subtitle: "Ringkasan server dan kereta bergerak dari Firebase Realtime Database. Aplikasi native membaca langsung; tidak membuka website.")
            HStack(spacing: 8) {
                countPill("SERVER", value: locotrackServerCount)
                countPill("KERETA", value: locotrackTrains.count)
                countPill("PEMAIN", value: locotrackPlayerCount)
            }
            HStack {
                Text("Top speed").font(.system(size: 10)).foregroundStyle(.white.opacity(0.62))
                Spacer()
                Text(String(format: "%.1f km/j", locotrackTopSpeed)).font(.system(size: 13, weight: .bold, design: .rounded).monospacedDigit())
            }
            .nativeGlassPanel()
            HStack {
                Text(locotrackUpdatedAt.map { "Firebase · \($0.formatted(date: .omitted, time: .shortened))" } ?? "Menunggu data Firebase…")
                    .font(.system(size: 9)).foregroundStyle(.white.opacity(0.62))
                Spacer()
                Button { Task { await loadLocotrackSnapshot() } } label: { Image(systemName: "arrow.clockwise").foregroundStyle(.white) }
                    .buttonStyle(.plain)
            }
            Toggle("Pembaruan otomatis", isOn: $locotrackAutoRefresh).tint(.white.opacity(0.78))
                .onChange(of: locotrackAutoRefresh) { _, value in UserDefaults.standard.set(value, forKey: "depo.locotrack.autoRefresh") }
            Picker("Interval pembaruan", selection: $locotrackRefreshInterval) {
                Text("5 detik").tag(5); Text("10 detik").tag(10); Text("20 detik").tag(20); Text("30 detik").tag(30)
            }.tint(.white)
                .onChange(of: locotrackRefreshInterval) { _, value in UserDefaults.standard.set(value, forKey: "depo.locotrack.interval") }
            if locotrackTrains.isEmpty {
                Text("Tidak ada kereta bergerak pada heartbeat terbaru.").font(.system(size: 11)).foregroundStyle(.white.opacity(0.62)).frame(maxWidth: .infinity, alignment: .leading).nativeGlassPanel()
            } else {
                ForEach(locotrackTrains) { train in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack { Text(train.name).font(.system(size: 13, weight: .semibold)); Spacer(); Text(String(format: "%.1f km/j", train.speed)).font(.system(size: 10, weight: .bold, design: .monospaced)) }
                        Text("\(train.driver) · \(train.locomotive)").font(.system(size: 9)).foregroundStyle(.white.opacity(0.65))
                        Text("\(train.route) · \(train.location) · Server \(train.serverID)").font(.system(size: 9)).foregroundStyle(.white.opacity(0.56))
                    }.nativeGlassPanel()
                }
            }

            VStack(alignment: .leading, spacing: 9) {
                sectionTitle("Akses Locotrack", subtitle: "Kelola akun Supabase yang diizinkan menggunakan layanan Locotrack.")
                field("User ID UUID Supabase", text: $locotrackUserID).textInputAutocapitalization(.never)
                field("Nama tampilan", text: $locotrackDisplayName)
                Button { Task { await addLocotrackAccess() } } label: { actionLabel("Tambah / perbarui akses") }
                    .buttonStyle(.plain).disabled(busy || locotrackUserID.isEmpty || locotrackDisplayName.isEmpty)
                Button { Task { await loadLocotrackAccess() } } label: { actionLabel("Muat ulang daftar akses") }
                    .buttonStyle(.plain).disabled(busy)
                ForEach(locotrackAccess) { item in
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(item.displayName).font(.system(size: 11, weight: .semibold))
                            Text(item.userID).font(.system(size: 8, design: .monospaced)).foregroundStyle(.white.opacity(0.58)).textSelection(.enabled)
                            Text(item.isActive ? "AKTIF" : "NONAKTIF").font(.system(size: 8, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.75))
                        }
                        Spacer(minLength: 4)
                        Button(item.isActive ? "Nonaktifkan" : "Aktifkan") {
                            Task { await mutateLocotrackAccess(action: "set-access", payload: ["user_id": item.userID, "is_active": !item.isActive]) }
                        }.font(.system(size: 9, weight: .semibold)).foregroundStyle(.white.opacity(0.8))
                        Button(role: .destructive) { locotrackAccessDeleteID = item.userID; showDeleteLocotrackAccess = true } label: {
                            Image(systemName: "trash").foregroundStyle(.white.opacity(0.76))
                        }
                    }.nativeGlassPanel()
                }
                if locotrackAccess.isEmpty { Text("Belum ada akun akses atau daftar belum dimuat.").font(.system(size: 10)).foregroundStyle(.white.opacity(0.6)) }
            }
            .nativeGlassPanel()

            VStack(alignment: .leading, spacing: 9) {
                sectionTitle("Tes integrasi Discord", subtitle: "Tes Status Live dan Event Logger yang sudah terhubung ke webhook server.")
                Button { Task { await testLocotrackDiscord(logger: false) } } label: { actionLabel("Tes Status Live") }.buttonStyle(.plain).disabled(busy)
                Button { Task { await testLocotrackDiscord(logger: true) } } label: { actionLabel("Tes Event Logger") }.buttonStyle(.plain).disabled(busy)
            }
            .nativeGlassPanel()
        }
    }

    // MARK: Native system monitoring and Web Push

    private var supportReportsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionTitle("Pusat Laporan", subtitle: "Insiden, maintenance, dan saran yang dikirim dari aplikasi native.")
            Picker("Status laporan", selection: $supportFilter) {
                Text("Terbuka").tag("open")
                Text("Ditinjau").tag("triaged")
                Text("Selesai").tag("resolved")
                Text("Ditolak").tag("rejected")
                Text("Semua").tag("ALL")
            }.tint(.white).onChange(of: supportFilter) { _, _ in Task { await loadSupportReports() } }
            Button { Task { await loadSupportReports() } } label: { actionLabel("Muat ulang laporan") }.buttonStyle(.plain).disabled(busy)
            if supportReports.isEmpty {
                Text("Belum ada laporan pada filter ini.").font(.system(size: 11)).foregroundStyle(.white.opacity(0.62)).nativeGlassPanel()
            }
            ForEach(Array(supportReports.enumerated()), id: \.offset) { _, item in
                supportReportCard(item)
            }
        }
    }

    private func supportReportCard(_ item: [String: Any]) -> some View {
        let id = item["id"] as? String ?? ""
        let status = item["status"] as? String ?? "open"
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text((item["category"] as? String ?? "feedback").uppercased()).font(.system(size: 8, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.62))
                Spacer()
                Text(status.uppercased()).font(.system(size: 8, weight: .heavy, design: .monospaced)).padding(.horizontal, 8).padding(.vertical, 5).background(.white.opacity(0.1), in: Capsule())
            }
            Text(item["title"] as? String ?? "Laporan").font(.system(size: 13, weight: .bold, design: .rounded))
            Text(item["description"] as? String ?? "").font(.system(size: 10)).foregroundStyle(.white.opacity(0.72)).textSelection(.enabled)
            Text("Stasiun: \(item["station_id"] as? String ?? "—") · \(item["created_at"] as? String ?? "")")
                .font(.system(size: 8, design: .monospaced)).foregroundStyle(.white.opacity(0.52))
            if let contact = item["contact"] as? String, !contact.isEmpty { Text("Kontak: \(contact)").font(.system(size: 9)).foregroundStyle(.white.opacity(0.65)) }
            HStack(spacing: 8) {
                Button("Tinjau") { Task { await updateSupportReport(id: id, status: "triaged") } }
                Button("Selesai") { Task { await updateSupportReport(id: id, status: "resolved") } }
                Button("Tolak") { Task { await updateSupportReport(id: id, status: "rejected") } }
            }
            .font(.system(size: 9, weight: .semibold)).foregroundStyle(.white.opacity(0.88))
        }.nativeGlassPanel()
    }

    private var auditSection: some View {
        VStack(alignment: .leading, spacing: 11) {
            sectionTitle("Audit Trail", subtitle: "Riwayat perubahan server untuk tindakan Admin dan Direktur. Hanya Direktur yang dapat membaca.")
            Button { Task { await loadAuditLogs() } } label: { actionLabel("Muat ulang audit") }.buttonStyle(.plain).disabled(busy)
            if auditLogs.isEmpty { Text("Belum ada log atau migrasi Operations Center belum dijalankan.").font(.system(size: 11)).foregroundStyle(.white.opacity(0.62)).nativeGlassPanel() }
            ForEach(Array(auditLogs.enumerated()), id: \.offset) { _, item in
                VStack(alignment: .leading, spacing: 5) {
                    HStack {
                        Text((item["action"] as? String ?? "aksi").replacingOccurrences(of: "_", with: " ").uppercased())
                            .font(.system(size: 9, weight: .heavy, design: .monospaced))
                        Spacer()
                        Text((item["actor_role"] as? String ?? "-").uppercased()).font(.system(size: 8, weight: .bold)).foregroundStyle(.white.opacity(0.64))
                    }
                    Text("\(item["entity"] as? String ?? "") · \(item["entity_id"] as? String ?? "—")").font(.system(size: 10)).foregroundStyle(.white.opacity(0.72))
                    Text(item["created_at"] as? String ?? "").font(.system(size: 8, design: .monospaced)).foregroundStyle(.white.opacity(0.5))
                }.nativeGlassPanel()
            }
        }
    }

    private func loadSupportReports() async {
        guard !token.isEmpty else { return }
        busy = true; defer { busy = false }
        do {
            let data = try await NativeManagementAPI.run(action: "getSupportReports", payload: ["status": supportFilter, "limit": 75], token: token)
            supportReports = data["items"] as? [[String: Any]] ?? []
            notice = "Laporan dimuat: \(supportReports.count)."
        } catch { notice = error.localizedDescription }
    }

    private func updateSupportReport(id: String, status: String) async {
        guard !id.isEmpty else { return }
        busy = true; defer { busy = false }
        do {
            _ = try await NativeManagementAPI.run(action: "updateSupportReport", payload: ["reportId": id, "status": status], token: token)
            notice = "Status laporan diperbarui: \(status)."
            await loadSupportReports()
        } catch { notice = error.localizedDescription }
    }

    private func loadAuditLogs() async {
        guard !token.isEmpty else { return }
        busy = true; defer { busy = false }
        do {
            let data = try await NativeManagementAPI.run(action: "getAuditLogs", payload: ["limit": 75], token: token)
            auditLogs = data["items"] as? [[String: Any]] ?? []
            notice = "Audit trail dimuat: \(auditLogs.count) aktivitas."
        } catch { notice = error.localizedDescription }
    }

    private var systemSection: some View {
        let checks = systemMonitoring["checks"] as? [String: Any] ?? [:]
        let serviceNames: [(String, String)] = [
            ("website_api", "Website API"), ("supabase", "Supabase"),
            ("web_push", "Web Push"), ("push_worker", "Push worker"),
            ("vercel_deploy", "Vercel deploy"), ("recruitment_email", "Email Recruitment"),
            ("discord_webhook", "Discord webhook"), ("locotrack_logger_webhook", "Locotrack logger")
        ]
        return VStack(alignment: .leading, spacing: 13) {
            sectionTitle("Sistem & notifikasi", subtitle: "Pantau layanan dan kelola Web Push. Detail sensitif server tidak ditampilkan di aplikasi.")
            HStack {
                Text("STATUS LAYANAN").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.63))
                Spacer()
                Button { Task { await loadSystemData() } } label: { Label("Perbarui", systemImage: "arrow.clockwise") }
                    .font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.86))
            }
            VStack(spacing: 0) {
                if checks.isEmpty {
                    Text("Status sistem belum dimuat. Ketuk Perbarui untuk mencoba lagi.")
                        .font(.system(size: 11)).foregroundStyle(.white.opacity(0.65)).frame(maxWidth: .infinity, alignment: .leading).padding(12)
                } else {
                    ForEach(Array(serviceNames.enumerated()), id: \.offset) { entry in
                        let key = entry.element.0
                        let label = entry.element.1
                        systemStatusRow(label, status: (checks[key] as? [String: Any])?["status"] as? String ?? "unknown")
                        if key != serviceNames.last?.0 { Divider().overlay(.white.opacity(0.10)).padding(.leading, 12) }
                    }
                    if let db = checks["supabase"] as? [String: Any] {
                        let latency = db["latency_ms"] as? Int
                        let stationCount = db["station_count"] as? Int
                        let scheduleCount = db["schedule_count"] as? Int
                        Text("Latency \(latency.map { "\($0) ms" } ?? "—") · Stasiun \(stationCount.map(String.init) ?? "—") · Jadwal \(scheduleCount.map(String.init) ?? "—")")
                            .font(.system(size: 9, weight: .medium, design: .monospaced)).foregroundStyle(.white.opacity(0.62)).frame(maxWidth: .infinity, alignment: .leading).padding(12)
                        if let queue = db["push_queue"] as? [String: Any] {
                            Text("Antrean Push: \(queue["status"] as? String ?? "unknown") · terbuka \(queue["open_count"] as? Int ?? 0)")
                                .font(.system(size: 9)).foregroundStyle(.white.opacity(0.62)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 12).padding(.bottom, 12)
                        }
                    }
                }
            }
            .background(.black.opacity(0.12), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(.white.opacity(0.18), lineWidth: 0.8))

            let analytics = analyticsPayload["data"] as? [String: Any] ?? [:]
            let analytics24 = analytics["last24Hours"] as? [String: Any] ?? [:]
            let analytics7 = analytics["last7Days"] as? [String: Any] ?? [:]
            let analyticsAll = analytics["allTime"] as? [String: Any] ?? [:]
            VStack(alignment: .leading, spacing: 9) {
                sectionTitle("Analitik pengunjung website", subtitle: "Ringkasan Web Analytics dari Vercel. Token rahasia tetap berada di server.")
                HStack(spacing: 7) {
                    metricTile("24 JAM", value: "\(analytics24["visitors"] as? Int ?? 0)", detail: "pengunjung")
                    metricTile("7 HARI", value: "\(analytics7["visitors"] as? Int ?? 0)", detail: "pengunjung")
                    metricTile("TOTAL", value: "\(analyticsAll["pageviews"] as? Int ?? 0)", detail: "pageviews")
                }
                Text(analyticsPayload["ok"] as? Bool == true ? "24 jam: \(analytics24["pageviews"] as? Int ?? 0) halaman · 7 hari: \(analytics7["pageviews"] as? Int ?? 0) halaman" : (analyticsPayload["error"] as? String ?? "Analitik belum dimuat atau konfigurasi Vercel belum tersedia."))
                    .font(.system(size: 9)).foregroundStyle(.white.opacity(0.6))
            }
            .nativeGlassPanel()

            sectionTitle("Kirim notifikasi", subtitle: "Notifikasi dikirim ke browser/perangkat yang sudah berlangganan Web Push.")
            VStack(alignment: .leading, spacing: 10) {
                field("Judul · maksimal 80 karakter", text: $pushTitle)
                    .onChange(of: pushTitle) { _, value in if value.count > 80 { pushTitle = String(value.prefix(80)) } }
                textArea("Isi · maksimal 220 karakter", text: $pushBody, minHeight: 86)
                    .onChange(of: pushBody) { _, value in if value.count > 220 { pushBody = String(value.prefix(220)) } }
                Picker("Kategori", selection: $pushCategory) {
                    Text("Pengumuman").tag("announcements")
                    Text("Pembaruan jadwal").tag("schedule")
                    Text("Pemeliharaan").tag("maintenance")
                }.tint(.white)
                field("URL tujuan (opsional)", text: $pushURL)
                Button { Task { await sendNativePush() } } label: { actionLabel("Kirim ke antrean notifikasi") }
                    .buttonStyle(.plain).disabled(busy || pushTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || pushBody.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Text("Catatan: fitur ini mengelola Web Push yang sudah ada. Push native FCM/APNs untuk aplikasi belum dikonfigurasi dan tidak akan dilaporkan aktif tanpa kredensial serta integrasi servernya.")
                    .font(.system(size: 9)).foregroundStyle(.white.opacity(0.55))
            }
            .nativeGlassPanel()

            HStack {
                sectionTitle("Riwayat notifikasi", subtitle: "20 pengiriman terakhir yang tercatat di server.")
                Spacer()
                Button { Task { await loadSystemData() } } label: { Image(systemName: "arrow.clockwise").foregroundStyle(.white) }.buttonStyle(.plain)
            }
            if pushHistory.isEmpty {
                Text("Belum ada riwayat, atau tabel riwayat belum tersedia.")
                    .font(.system(size: 11)).foregroundStyle(.white.opacity(0.62)).nativeGlassPanel()
            } else {
                ForEach(Array(pushHistory.prefix(10).enumerated()), id: \.offset) { entry in
                    let item = entry.element
                    VStack(alignment: .leading, spacing: 5) {
                        Text(item["title"] as? String ?? "Notifikasi").font(.system(size: 12, weight: .semibold))
                        Text(item["body"] as? String ?? "").font(.system(size: 10)).foregroundStyle(.white.opacity(0.70))
                        Text("\(item["category"] as? String ?? "info") · \(item["created_at"] as? String ?? "")")
                            .font(.system(size: 8, design: .monospaced)).foregroundStyle(.white.opacity(0.52))
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .nativeGlassPanel()
                }
            }
        }
    }

    private func metricTile(_ title: String, value: String, detail: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.system(size: 8, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.58))
            Text(value).font(.system(size: 19, weight: .bold, design: .rounded)).foregroundStyle(.white)
            Text(detail).font(.system(size: 8)).foregroundStyle(.white.opacity(0.58))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(9)
        .background(.black.opacity(0.12), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(.white.opacity(0.18), lineWidth: 0.8))
    }

    private func systemStatusRow(_ title: String, status: String) -> some View {
        HStack {
            Text(title).font(.system(size: 11, weight: .medium)).foregroundStyle(.white.opacity(0.88))
            Spacer()
            Text(status.replacingOccurrences(of: "_", with: " ").uppercased())
                .font(.system(size: 8, weight: .bold, design: .monospaced))
                .foregroundStyle(.white.opacity(0.86))
                .padding(.horizontal, 9).padding(.vertical, 5)
                .background(.white.opacity(0.075), in: Capsule())
                .overlay(Capsule().stroke(.white.opacity(0.18), lineWidth: 0.8))
        }.padding(.horizontal, 12).padding(.vertical, 9)
    }

    private func loadLocotrackAccess() async {
        guard !token.isEmpty else { return }
        do {
            let response = try await NativeManagementAPI.locotrackAccessList(token: token)
            let rows = response["items"] as? [[String: Any]] ?? []
            locotrackAccess = rows.compactMap { row in
                guard let id = row["user_id"] as? String, !id.isEmpty else { return nil }
                return NativeLocotrackAccess(userID: id, displayName: row["display_name"] as? String ?? "Pengguna Locotrack", isActive: row["is_active"] as? Bool ?? false)
            }
        } catch { notice = error.localizedDescription }
    }

    private func addLocotrackAccess() async {
        let id = locotrackUserID.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let name = locotrackDisplayName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard id.range(of: "^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", options: .regularExpression) != nil else {
            notice = "Masukkan User ID UUID dari Supabase Authentication."; return
        }
        guard !name.isEmpty, name.count <= 80 else { notice = "Nama tampilan wajib diisi maksimal 80 karakter."; return }
        await mutateLocotrackAccess(action: "add-access", payload: ["user_id": id, "display_name": name])
        if notice.contains("berhasil") { locotrackUserID = ""; locotrackDisplayName = "" }
    }

    private func mutateLocotrackAccess(action: String, payload: [String: Any]) async {
        busy = true; defer { busy = false }
        do {
            _ = try await NativeManagementAPI.locotrackAccessMutation(action: action, payload: payload, token: token)
            notice = "Perubahan akses Locotrack berhasil disimpan."
            await loadLocotrackAccess()
        } catch { notice = error.localizedDescription }
    }

    private func testLocotrackDiscord(logger: Bool) async {
        busy = true; defer { busy = false }
        do {
            _ = try await NativeManagementAPI.locotrackTest(logger: logger, token: token)
            notice = logger ? "Tes Event Logger berhasil diterima server." : "Tes Status Live berhasil diterima server."
        } catch { notice = error.localizedDescription }
    }

    private func loadLocotrackSnapshot() async {
        do {
            let raw = try await NativeManagementAPI.locotrackSnapshot()
            let now = Date()
            var trains: [NativeLocotrackTrain] = []
            var servers = 0
            var players = 0
            var topSpeed = 0.0
            var latest = Date.distantPast
            for (serverID, rawValue) in raw {
                guard let server = rawValue as? [String: Any] else { continue }
                let timestamp = (server["t"] as? NSNumber)?.doubleValue ?? (server["updatedAt"] as? NSNumber)?.doubleValue ?? (server["last_seen_at"] as? NSNumber)?.doubleValue ?? 0
                let milliseconds = timestamp > 1_000_000_000_000 ? timestamp : timestamp * 1000
                guard milliseconds > 0 else { continue }
                let stamp = Date(timeIntervalSince1970: milliseconds / 1000)
                let age = now.timeIntervalSince(stamp)
                guard age >= -30, age <= 60 else { continue }
                guard let trainMap = server["tr"] as? [String: Any] else { continue }
                var serverHasMovingTrain = false
                for (trainID, rawTrainValue) in trainMap {
                    guard let rawTrain = rawTrainValue as? [String: Any] else { continue }
                    let speed = max(0, (rawTrain["v"] as? NSNumber)?.doubleValue ?? (rawTrain["speed_kmh"] as? NSNumber)?.doubleValue ?? 0)
                    guard speed > 0 else { continue }
                    serverHasMovingTrain = true
                    topSpeed = max(topSpeed, speed)
                    trains.append(NativeLocotrackTrain(
                        id: "\(serverID)-\(trainID)", serverID: serverID,
                        name: rawTrain["n"] as? String ?? rawTrain["train_name"] as? String ?? "Kereta tanpa nama",
                        driver: rawTrain["d"] as? String ?? rawTrain["driver_name"] as? String ?? "Tidak diketahui",
                        locomotive: rawTrain["k"] as? String ?? rawTrain["loco"] as? String ?? rawTrain["locomotive"] as? String ?? "—",
                        route: rawTrain["l"] as? String ?? rawTrain["route_label"] as? String ?? "Rute tidak tersedia",
                        location: rawTrain["s"] as? String ?? rawTrain["location"] as? String ?? "—",
                        speed: speed
                    ))
                }
                if serverHasMovingTrain {
                    servers += 1
                    players += max(0, (server["p"] as? NSNumber)?.intValue ?? (server["player_count"] as? NSNumber)?.intValue ?? 0)
                    latest = max(latest, stamp)
                }
            }
            locotrackTrains = trains.sorted { $0.speed > $1.speed }
            locotrackServerCount = servers
            locotrackPlayerCount = players
            locotrackTopSpeed = topSpeed
            locotrackUpdatedAt = latest == .distantPast ? nil : latest
        } catch { notice = "Firebase Locotrack: \(error.localizedDescription)" }
    }

    private func applyGlobalBanner(active: Bool) async {
        guard !stationsAdmin.isEmpty else { notice = "Daftar stasiun belum dimuat."; return }
        if active && globalBannerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { notice = "Isi pengumuman tidak boleh kosong."; return }
        busy = true; defer { busy = false }
        var success = 0; var failures: [String] = []
        for station in stationsAdmin {
            do {
                _ = try await NativeManagementAPI.run(action: "saveBanner", payload: [
                    "stationId": station.id,
                    "banner": ["active": active, "title": globalBannerTitle, "text": globalBannerText, "tone": globalBannerTone]
                ], token: token)
                success += 1
            } catch { failures.append("\(station.id): \(error.localizedDescription)") }
        }
        notice = "Banner global tersimpan di \(success)/\(stationsAdmin.count) stasiun." + (failures.isEmpty ? "" : " Gagal: " + failures.prefix(3).joined(separator: "; "))
    }

    private func runGlobalScheduleOperation(enableKLB: Bool?, sort: Bool) async {
        guard !stationsAdmin.isEmpty else { notice = "Daftar stasiun belum dimuat."; return }
        busy = true; defer { busy = false }
        var success = 0; var changed = 0; var failures: [String] = []
        for station in stationsAdmin {
            do {
                let data = try await NativeManagementAPI.run(action: "getStationAdminData", payload: ["stationId": station.id], token: token)
                guard let current = data["schedules"] as? [[String: Any]] else {
                    throw NativeManagementError.server("Data jadwal \(station.id) tidak lengkap; tidak ada perubahan yang dikirim.")
                }
                if current.isEmpty { success += 1; continue }
                var records: [[String: Any]] = []
                for (index, item) in current.enumerated() {
                    var schedule = item["schedule_data"] as? [String: Any] ?? [:]
                    var active = item["is_active"] as? Bool ?? true
                    if let enableKLB, (schedule["status"] as? String)?.uppercased() == "KLB", active != enableKLB {
                        active = enableKLB; changed += 1
                    }
                    schedule["active"] = active
                    records.append([
                        "sort_order": item["sort_order"] as? Int ?? index,
                        "sort_minutes": Self.scheduleMinutes(arrival: schedule["datang"] as? String ?? "", departure: schedule["berangkat"] as? String ?? ""),
                        "is_active": active,
                        "schedule_data": schedule
                    ])
                }
                if sort { records.sort { ($0["sort_minutes"] as? Int ?? 0) < ($1["sort_minutes"] as? Int ?? 0) } }
                for index in records.indices { records[index]["sort_order"] = index }
                _ = try await NativeManagementAPI.run(action: "saveSchedules", payload: ["stationId": station.id, "schedules": records], token: token)
                success += 1
            } catch { failures.append("\(station.id): \(error.localizedDescription)") }
        }
        notice = "Operasi global selesai: \(success)/\(stationsAdmin.count) stasiun, \(changed) jadwal KLB berubah." + (failures.isEmpty ? "" : " Gagal: " + failures.prefix(3).joined(separator: "; "))
        await loadDirectorData()
    }

    private static func scheduleMinutes(arrival: String, departure: String) -> Int {
        let value = arrival.lowercased() == "ls" || arrival.isEmpty || arrival == "-" ? departure : arrival
        let parts = value.split(separator: ":").compactMap { Int($0) }
        guard parts.count >= 2, parts[0] < 48, parts[1] < 60 else { return 0 }
        return parts[0] * 60 + parts[1]
    }

    private func loadSystemData() async {
        guard canManageSystem, !token.isEmpty else { return }
        var messages: [String] = []
        do { systemMonitoring = try await NativeManagementAPI.monitoring(token: token) }
        catch { messages.append("Monitoring: \(error.localizedDescription)") }
        do { analyticsPayload = try await NativeManagementAPI.analytics() }
        catch { analyticsPayload = ["ok": false, "error": error.localizedDescription]; messages.append("Analitik: \(error.localizedDescription)") }
        do {
            let history = try await NativeManagementAPI.pushHistory()
            pushHistory = history["history"] as? [[String: Any]] ?? []
            if history["history_available"] as? Bool == false {
                messages.append(history["history_error"] as? String ?? "Riwayat Push belum tersedia.")
            }
        } catch { messages.append("Riwayat Push: \(error.localizedDescription)") }
        notice = messages.isEmpty ? "Status sistem dan riwayat notifikasi diperbarui." : messages.joined(separator: " · ")
    }

    private func sendNativePush() async {
        let title = pushTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        let message = pushBody.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty, !message.isEmpty else { notice = "Judul dan isi notifikasi wajib diisi."; return }
        guard title.count <= 80, message.count <= 220 else { notice = "Judul maksimal 80 dan isi maksimal 220 karakter."; return }
        busy = true; defer { busy = false }
        do {
            let result = try await NativeManagementAPI.sendPush(title: title, body: message, category: pushCategory, url: pushURL.isEmpty ? "/" : pushURL, token: token)
            notice = result["message"] as? String ?? "Notifikasi dimasukkan ke antrean."
            pushTitle = ""; pushBody = ""
            await loadSystemData()
        } catch { notice = error.localizedDescription }
    }

    // MARK: Shared UI helpers

    private func sectionTitle(_ title: String, subtitle: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.system(size: 18, weight: .bold, design: .rounded))
            Text(subtitle).font(.system(size: 10)).foregroundStyle(.white.opacity(0.62))
        }
    }

    private func field(_ label: String, text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label.uppercased()).font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.56))
            TextField(label, text: text).nativeFieldStyle()
        }
    }

    private func textArea(_ label: String, text: Binding<String>, minHeight: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label.uppercased()).font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.56))
            TextEditor(text: text).scrollContentBackground(.hidden).padding(8).frame(minHeight: minHeight)
                .background(.black.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(.white.opacity(0.18), lineWidth: 1))
        }
    }

    private func actionLabel(_ title: String) -> some View {
        HStack(spacing: 8) { if busy { ProgressView().tint(.white) }; Text(title); Spacer(); Image(systemName: "arrow.up.right") }
            .font(.system(size: 12, weight: .semibold)).foregroundStyle(.white)
            .padding(13).background(.black.opacity(0.16), in: Capsule())
            .overlay(Capsule().stroke(.white.opacity(0.28), lineWidth: 1))
    }

    private func countPill(_ label: String, value: Int) -> some View {
        VStack(spacing: 3) {
            Text("\(value)").font(.system(size: 15, weight: .bold, design: .rounded).monospacedDigit())
            Text(label).font(.system(size: 8, weight: .medium))
        }
        .frame(maxWidth: .infinity).padding(.vertical, 9)
        .background(.white.opacity(0.075), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(.white.opacity(0.13), lineWidth: 1))
    }

    // MARK: API actions

    private func login() async {
        busy = true; defer { busy = false }
        do {
            let selectedRole = isDirector ? "zero" : role
            let selectedStation = !isDirector && selectedRole == "station" ? stationID : nil
            token = try await NativeManagementAPI.login(role: selectedRole, stationID: selectedStation, password: password)
            password = ""
            section = isDirector ? "Recruitment" : "Jadwal"
            notice = "Sesi berhasil diverifikasi server."
            await loadWorkspace()
        } catch { notice = error.localizedDescription }
    }

    private func loadWorkspace() async {
        guard !token.isEmpty else { return }
        if isDirector { await loadDirectorData(); await loadRecruitment() }
        else { await loadStationData() }
        if canManageSystem { await loadSystemData() }
    }

    private func makeScheduleDraft(from row: [String: Any]) -> NativeScheduleDraft? {
        guard let raw = row["schedule_data"] as? [String: Any] else { return nil }

        var draft = NativeScheduleDraft()
        let number = raw["no"] as? String
        let relation = raw["relasi"] as? String
        let name = raw["nama"] as? String
        let arrival = raw["datang"] as? String
        let departure = raw["berangkat"] as? String
        let status = raw["status"] as? String
        let scheduleActive = raw["active"] as? Bool
        let rowActive = row["is_active"] as? Bool

        draft.number = number ?? ""
        draft.relation = relation ?? ""
        draft.name = name ?? ""
        draft.arrival = arrival ?? "Ls"
        draft.departure = departure ?? ""
        draft.status = status ?? "REGULER"
        draft.active = scheduleActive ?? rowActive ?? true
        return draft
    }

    private func loadStationData() async {
        guard !token.isEmpty else { return }
        busy = true; defer { busy = false }
        do {
            let data = try await NativeManagementAPI.run(action: "getStationAdminData", payload: ["stationId": stationID], token: token)
            let rows = data["schedules"] as? [[String: Any]] ?? []
            var parsedSchedules: [NativeScheduleDraft] = []
            parsedSchedules.reserveCapacity(rows.count)
            for row in rows {
                guard let draft = makeScheduleDraft(from: row) else { continue }
                parsedSchedules.append(draft)
            }
            scheduleRows = parsedSchedules
            let banner = data["banner"] as? [String: Any] ?? [:]
            bannerActive = banner["active"] as? Bool ?? false
            bannerTitle = banner["title"] as? String ?? ""
            bannerText = banner["text"] as? String ?? ""
            bannerTone = banner["tone"] as? String ?? "neutral"
            notice = "Data stasiun berhasil dimuat. \(scheduleRows.count) perjalanan tersedia."
        } catch { notice = error.localizedDescription }
    }

    private func loadDirectorData() async {
        do {
            let data = try await NativeManagementAPI.run(action: "getDirectorAdminData", payload: [:], token: token)
            let rows = data["stations"] as? [[String: Any]] ?? []
            stationsAdmin = rows.map { NativeStationDraft(id: $0["id"] as? String ?? "", code: $0["code"] as? String ?? "", name: $0["name"] as? String ?? "", shortName: $0["short_name"] as? String ?? ($0["name"] as? String ?? ""), elev: $0["elevation"] as? String ?? "", daop: $0["daop"] as? String ?? "", corridor: $0["corridor"] as? String ?? "") }
            let settings = data["settings"] as? [String: Any] ?? [:]
            let ongoing = settings["on_going_update"] as? [String: Any] ?? [:]
            ongoingActive = ongoing["active"] as? Bool ?? false
            ongoingTitle = ongoing["title"] as? String ?? ""
            ongoingSubtitle = ongoing["subtitle"] as? String ?? ""
            ongoingEta = ongoing["eta"] as? String ?? ""
            ongoingEtaMode = ongoing["etaMode"] as? String ?? "text"
            if let target = ongoing["etaTargetAt"] as? String, let date = ISO8601DateFormatter().date(from: target) { ongoingTargetAt = date }
            let publicValue = ongoing["publicCountdown"] as? [String: Any] ?? [:]
            publicCountdownActive = publicValue["active"] as? Bool ?? false
            publicCountdownTitle = publicValue["title"] as? String ?? ""
            publicCountdownSubtitle = publicValue["subtitle"] as? String ?? ""
            if let target = publicValue["targetAt"] as? String, let date = ISO8601DateFormatter().date(from: target) { publicCountdownTargetAt = date }
            if let mapValues = settings["last_updated_map"] as? [String: String] { lastUpdatedMap = mapValues }
            if let globalTheme = settings["native_app_theme"] as? [String: Any] {
                globalThemeStart = globalTheme["start"] as? String ?? "#080808"
                globalThemeEnd = globalTheme["end"] as? String ?? "#202020"
            }
            if selectedMapStationID.isEmpty { selectedMapStationID = stationsAdmin.first?.id ?? model.selectedStationID }
            lastUpdatedMapText = lastUpdatedMap[selectedMapStationID] ?? ""
        } catch { notice = error.localizedDescription }
    }

    private func loadRecruitment() async {
        guard !token.isEmpty else { return }
        do {
            let data = try await NativeManagementAPI.run(action: "getRecruitmentAdminData", payload: ["status": recruitmentFilter, "limit": 50, "offset": 0], token: token)
            let settings = data["settings"] as? [String: Any] ?? [:]
            recruitmentEnabled = settings["enabled"] as? Bool ?? false
            recruitmentUseCountdown = settings["useCountdown"] as? Bool ?? false
            if let opensAt = settings["opensAt"] as? String, let date = ISO8601DateFormatter().date(from: opensAt) { recruitmentOpensAt = date }
            let counts = data["counts"] as? [String: Int] ?? [:]
            recruitmentCounts = counts
            let items = data["items"] as? [[String: Any]] ?? []
            applications = items.map(NativeRecruitmentApplication.init)
            notice = "Recruitment dimuat · \(data["total"] as? Int ?? items.count) lamaran."
        } catch { notice = error.localizedDescription }
    }

    private func parseScheduleCSV(_ data: Data) throws -> [NativeScheduleDraft] {
        guard let source = String(data: data, encoding: .utf8) else { throw NativeManagementError.server("File CSV harus menggunakan UTF-8.") }
        var rows: [[String]] = []
        var row: [String] = []
        var cell = ""
        var quoted = false
        let chars = Array(source.replacingOccurrences(of: "\u{FEFF}", with: ""))
        var index = 0
        while index < chars.count {
            let character = chars[index]
            if character == "\"" {
                if quoted && index + 1 < chars.count && chars[index + 1] == "\"" { cell.append("\""); index += 1 }
                else { quoted.toggle() }
            } else if character == "," && !quoted {
                row.append(cell); cell = ""
            } else if (character == "\n" || character == "\r") && !quoted {
                if character == "\r" && index + 1 < chars.count && chars[index + 1] == "\n" { index += 1 }
                row.append(cell); cell = ""; rows.append(row); row = []
            } else { cell.append(character) }
            index += 1
        }
        guard !quoted else { throw NativeManagementError.server("CSV memiliki tanda kutip yang tidak berpasangan.") }
        if !cell.isEmpty || !row.isEmpty { row.append(cell); rows.append(row) }
        guard rows.count >= 2, rows.count <= 10001 else { throw NativeManagementError.server("CSV harus berisi header dan 1–10.000 baris jadwal.") }
        let headers = rows[0].map { $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
        func column(_ names: [String]) -> Int? { headers.firstIndex(where: { names.contains($0) }) }
        guard let no = column(["no", "nomor", "nomor_ka"]), let name = column(["nama", "name", "nama_kereta"]),
              let arrival = column(["datang", "arrival"]), let departure = column(["berangkat", "departure"]) else {
            throw NativeManagementError.server("Header CSV wajib memuat no/nomor, nama, datang, dan berangkat.")
        }
        let relation = column(["relasi", "relation"]), status = column(["status"]), active = column(["active", "aktif", "is_active"])
        func value(_ record: [String], _ position: Int?) -> String {
            guard let position, position < record.count else { return "" }
            return record[position].trimmingCharacters(in: .whitespacesAndNewlines)
        }
        var output: [NativeScheduleDraft] = []
        for (offset, record) in rows.dropFirst().enumerated() {
            if record.count == 1 && record[0].trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { continue }
            let number = value(record, no), trainName = value(record, name)
            guard !number.isEmpty, !trainName.isEmpty else { throw NativeManagementError.server("Nomor dan nama kereta wajib di baris CSV \(offset + 2).") }
            var draft = NativeScheduleDraft()
            draft.number = number; draft.name = trainName; draft.relation = value(record, relation)
            draft.arrival = value(record, arrival).isEmpty ? "Ls" : value(record, arrival)
            draft.departure = value(record, departure)
            let statusValue = value(record, status).uppercased()
            draft.status = ["REGULER", "FAKULTATIF", "KLB", "DINAS"].contains(statusValue) ? statusValue : "REGULER"
            let activeValue = value(record, active).lowercased()
            draft.active = activeValue.isEmpty || !["false", "0", "no", "nonaktif"].contains(activeValue)
            output.append(draft)
        }
        guard !output.isEmpty else { throw NativeManagementError.server("Tidak ada jadwal valid dalam file CSV.") }
        return output
    }

    private var scheduleBackupText: String {
        let values: [[String: Any]] = scheduleRows.map { [
            "no": $0.number, "relasi": $0.relation, "nama": $0.name,
            "datang": $0.arrival, "berangkat": $0.departure,
            "status": $0.status, "active": $0.active
        ] }
        guard let data = try? JSONSerialization.data(withJSONObject: values, options: [.prettyPrinted, .sortedKeys]),
              let value = String(data: data, encoding: .utf8) else { return "[]" }
        return value
    }

    private func saveSchedules() async {
        guard !scheduleRows.isEmpty else { notice = "Minimal satu jadwal diperlukan."; return }
        busy = true; defer { busy = false }
        let records: [[String: Any]] = scheduleRows.enumerated().map { index, row in
            let raw: [String: Any] = ["no": row.number, "relasi": row.relation, "nama": row.name, "datang": row.arrival, "berangkat": row.departure, "status": row.status, "active": row.active]
            return ["sort_order": index, "sort_minutes": row.sortMinutes, "is_active": row.active, "schedule_data": raw]
        }
        do {
            let response = try await NativeManagementAPI.run(action: "saveSchedules", payload: ["stationId": stationID, "schedules": records], token: token)
            notice = "Jadwal disimpan. \(response["count"] as? Int ?? records.count) perjalanan dipublikasikan."
            await model.refreshSchedule()
        } catch { notice = error.localizedDescription }
    }

    private func saveBanner() async {
        busy = true; defer { busy = false }
        do {
            _ = try await NativeManagementAPI.run(action: "saveBanner", payload: ["stationId": stationID, "banner": ["active": bannerActive, "title": bannerTitle, "text": bannerText, "tone": bannerTone]], token: token)
            notice = "Pengumuman berhasil disimpan."
        } catch { notice = error.localizedDescription }
    }

    private func saveStationPassword() async {
        busy = true; defer { busy = false }
        do {
            _ = try await NativeManagementAPI.run(action: "setStationPassword", payload: ["stationId": stationID, "password": newStationPassword], token: token)
            newStationPassword = ""; notice = "Password admin stasiun berhasil diperbarui."
        } catch { notice = error.localizedDescription }
    }

    private func saveRecruitmentSettings() async {
        busy = true; defer { busy = false }
        let iso = ISO8601DateFormatter().string(from: recruitmentOpensAt)
        do {
            _ = try await NativeManagementAPI.run(action: "saveRecruitmentSettings", payload: ["enabled": recruitmentEnabled, "useCountdown": recruitmentUseCountdown, "opensAt": iso], token: token)
            notice = "Pengaturan Recruitment berhasil disimpan."
            await loadRecruitment()
        } catch { notice = error.localizedDescription }
    }

    private func updateApplication(_ id: String, status: String, note: String) async {
        busy = true; defer { busy = false }
        do {
            let response = try await NativeManagementAPI.run(action: "updateRecruitmentApplicationStatus", payload: ["applicationId": id, "status": status, "adminNote": note], token: token)
            notice = response["message"] as? String ?? "Status lamaran diperbarui."
            await loadRecruitment()
        } catch { notice = error.localizedDescription }
    }

    private func resendDecision(_ id: String) async {
        busy = true; defer { busy = false }
        do {
            let response = try await NativeManagementAPI.run(action: "resendRecruitmentDecisionEmail", payload: ["applicationId": id], token: token)
            notice = response["message"] as? String ?? "Permintaan kirim ulang diproses."
        } catch { notice = error.localizedDescription }
    }

    private func deleteApplication(_ id: String) async {
        busy = true; defer { busy = false }
        do {
            _ = try await NativeManagementAPI.run(action: "deleteRecruitmentApplication", payload: ["applicationId": id], token: token)
            notice = "Lamaran dihapus."; await loadRecruitment()
        } catch { notice = error.localizedDescription }
    }

    private func createStation() async {
        let id = newStationID.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let code = newStationCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard id.range(of: "^[a-z][a-z0-9]*$", options: .regularExpression) != nil,
              code.range(of: "^[A-Z0-9]{2,5}$", options: .regularExpression) != nil else {
            notice = "ID harus huruf kecil/angka dan kode 2–5 karakter."; return
        }
        busy = true; defer { busy = false }
        let station: [String: Any] = [
            "id": id, "code": code, "name": newStationName, "short_name": newStationName,
            "elevation": newStationElev, "daop": newStationDaop, "corridor": newStationCorridor,
            "metadata": ["id": id, "code": code, "name": newStationName, "shortName": newStationName, "elev": newStationElev, "daop": newStationDaop, "corridor": newStationCorridor],
            "default_banner": ["active": false, "tone": "neutral", "title": "", "text": ""], "is_active": true
        ]
        do {
            _ = try await NativeManagementAPI.run(action: "createStation", payload: ["station": station, "schedules": [], "banner": ["active": false]], token: token)
            newStationID = ""; newStationCode = ""; newStationName = ""; newStationElev = ""; newStationCorridor = ""
            notice = "Stasiun berhasil ditambahkan."; await loadDirectorData()
        } catch { notice = error.localizedDescription }
    }

    private func saveStation(stationID: String, code: String, name: String, shortName: String, elevation: String, daop: String, corridor: String) async {
        busy = true; defer { busy = false }
        let metadata: [String: Any] = ["id": stationID, "code": code, "name": name, "shortName": shortName, "elev": elevation, "daop": daop, "corridor": corridor]
        let station: [String: Any] = ["id": stationID, "code": code, "name": name, "short_name": shortName, "elevation": elevation, "daop": daop, "corridor": corridor, "metadata": metadata]
        do {
            _ = try await NativeManagementAPI.run(action: "saveStation", payload: ["station": station], token: token)
            notice = "Metadata stasiun berhasil diperbarui."
            await loadDirectorData()
        } catch { notice = error.localizedDescription }
    }

    private func deleteStation(_ station: NativeStationDraft) async {
        busy = true; defer { busy = false }
        do {
            _ = try await NativeManagementAPI.run(action: "deleteStation", payload: ["stationId": station.id], token: token)
            notice = "Stasiun \(station.name) berhasil dihapus."; await loadDirectorData()
        } catch { notice = error.localizedDescription }
        stationToDelete = nil
    }

    private func isValidHex(_ raw: String) -> Bool {
        raw.trimmingCharacters(in: .whitespacesAndNewlines).uppercased().range(of: "^#[0-9A-F]{6}$", options: .regularExpression) != nil
    }

    private func saveGlobalAppTheme() async {
        guard isValidHex(globalThemeStart), isValidHex(globalThemeEnd) else { notice = "Gunakan HEX #RRGGBB untuk kedua warna."; return }
        busy = true; defer { busy = false }
        do {
            _ = try await NativeManagementAPI.run(action: "saveSetting", payload: [
                "key": "native_app_theme",
                "value": ["start": globalThemeStart.uppercased(), "end": globalThemeEnd.uppercased()]
            ], token: token)
            notice = "Tema global tersimpan. Perangkat tanpa tema personal akan menerapkannya saat sinkronisasi."
        } catch { notice = error.localizedDescription }
    }

    private func saveOngoingUpdate() async {
        busy = true; defer { busy = false }
        var value: [String: Any] = [
            "active": ongoingActive, "scope": "WEBSITE", "lockDashboard": true,
            "title": ongoingTitle, "subtitle": ongoingSubtitle, "eta": ongoingEta,
            "etaMode": ongoingEtaMode, "etaTargetAt": ongoingEtaMode == "timer" ? ISO8601DateFormatter().string(from: ongoingTargetAt) : "",
            "etaDurationSeconds": 0, "updatedBy": "Direktur", "startedAt": Date().formatted(date: .abbreviated, time: .shortened), "items": [ongoingSubtitle]
        ]
        value["publicCountdown"] = [
            "active": publicCountdownActive,
            "eyebrow": "INFORMASI OPERASIONAL",
            "title": publicCountdownTitle,
            "subtitle": publicCountdownSubtitle,
            "note": "",
            "targetAt": ISO8601DateFormatter().string(from: publicCountdownTargetAt),
            "durationSeconds": 0
        ]
        do {
            _ = try await NativeManagementAPI.run(action: "saveSetting", payload: ["key": "on_going_update", "value": value], token: token)
            notice = "Informasi update berhasil disimpan."
        } catch { notice = error.localizedDescription }
    }

    private func saveMapUpdate() async {
        guard !selectedMapStationID.isEmpty else { notice = "Pilih stasiun terlebih dahulu."; return }
        busy = true; defer { busy = false }
        var next = lastUpdatedMap
        next[selectedMapStationID] = lastUpdatedMapText
        do {
            _ = try await NativeManagementAPI.run(action: "saveSetting", payload: ["key": "last_updated_map", "value": next], token: token)
            lastUpdatedMap = next
            notice = "Waktu pembaruan peta untuk \(selectedMapStationID.uppercased()) berhasil disimpan."
        } catch { notice = error.localizedDescription }
    }

    private func logout() {
        token = ""; password = ""; scheduleRows = []; applications = []; stationsAdmin = []
        notice = "Sesi sudah ditutup."
    }
}

private struct NativeLocotrackAccess: Identifiable {
    var id: String { userID }
    let userID: String
    let displayName: String
    let isActive: Bool
}

private struct NativeLocotrackTrain: Identifiable {
    let id: String
    let serverID: String
    let name: String
    let driver: String
    let locomotive: String
    let route: String
    let location: String
    let speed: Double
}

private struct NativeScheduleDraft: Identifiable {
    let id = UUID()
    var number = ""
    var relation = ""
    var name = ""
    var arrival = "Ls"
    var departure = ""
    var status = "REGULER"
    var active = true

    init() { }

    init(dictionary: [String: Any]) {
        number = dictionary["no"] as? String ?? ""
        relation = dictionary["relasi"] as? String ?? ""
        name = dictionary["nama"] as? String ?? ""
        arrival = dictionary["datang"] as? String ?? "Ls"
        departure = dictionary["berangkat"] as? String ?? ""
        status = dictionary["status"] as? String ?? "REGULER"
        active = dictionary["active"] as? Bool ?? true
    }
    var sortMinutes: Int {
        let value = arrival.lowercased() == "ls" || arrival.isEmpty || arrival == "-" ? departure : arrival
        let parts = value.split(separator: ":").compactMap { Int($0) }
        guard parts.count >= 2, parts[0] < 48, parts[1] < 60 else { return 0 }
        return parts[0] * 60 + parts[1]
    }
}

private struct NativeStationDraft: Identifiable {
    var id: String
    var code: String
    var name: String
    var shortName: String
    var elev: String
    var daop: String
    var corridor: String
}

private struct NativeStationEditSheet: View {
    let station: NativeStationDraft
    let onSave: (String, String, String, String, String, String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var code: String
    @State private var name: String
    @State private var shortName: String
    @State private var elevation: String
    @State private var daop: String
    @State private var corridor: String

    init(station: NativeStationDraft, onSave: @escaping (String, String, String, String, String, String) -> Void) {
        self.station = station; self.onSave = onSave
        _code = State(initialValue: station.code)
        _name = State(initialValue: station.name)
        _shortName = State(initialValue: station.shortName)
        _elevation = State(initialValue: station.elev)
        _daop = State(initialValue: station.daop)
        _corridor = State(initialValue: station.corridor)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text("ID: \(station.id)").font(.system(size: 10, design: .monospaced)).foregroundStyle(.white.opacity(0.6))
                    editField("Kode stasiun", text: $code)
                    editField("Nama stasiun", text: $name)
                    editField("Nama pendek", text: $shortName)
                    editField("Elevasi", text: $elevation)
                    editField("DAOP", text: $daop)
                    editField("Koridor", text: $corridor)
                    Button {
                        onSave(code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased(), name.trimmingCharacters(in: .whitespacesAndNewlines), shortName.trimmingCharacters(in: .whitespacesAndNewlines), elevation, daop, corridor)
                        dismiss()
                    } label: { Text("Simpan perubahan stasiun").frame(maxWidth: .infinity).padding(14) }
                        .nativeActionButton()
                        .disabled(code.trimmingCharacters(in: .whitespaces).count < 2 || name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
                .padding(18)
            }
            .background(Color.black.opacity(0.94).ignoresSafeArea())
            .navigationTitle("Edit Stasiun")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Tutup") { dismiss() }.foregroundStyle(.white) } }
        }
        .preferredColorScheme(.dark)
    }

    private func editField(_ title: String, text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(title.uppercased()).font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.6))
            TextField(title, text: text).nativeFieldStyle()
        }
        .nativeGlassPanel()
    }
}

private struct NativeRecruitmentApplication: Identifiable {
    var id: String
    var name: String
    var email: String
    var phone: String
    var reason: String
    var experience: String
    var channelURL: String
    var status: String
    var note: String
    var receiptEmail: String
    var decisionEmail: String
    var createdAt: String

    init(_ raw: [String: Any]) {
        id = raw["id"] as? String ?? UUID().uuidString
        name = raw["full_name"] as? String ?? "Tanpa nama"
        email = raw["email"] as? String ?? ""
        phone = raw["phone"] as? String ?? ""
        reason = raw["reason"] as? String ?? ""
        experience = raw["channel_experience"] as? String ?? ""
        channelURL = raw["channel_url"] as? String ?? ""
        status = raw["status"] as? String ?? "pending"
        note = raw["admin_note"] as? String ?? ""
        receiptEmail = raw["receipt_email_status"] as? String ?? "unknown"
        decisionEmail = raw["decision_email_status"] as? String ?? "unknown"
        createdAt = raw["created_at"] as? String ?? ""
    }
}

private struct NativeRecruitmentApplicationCard: View {
    let application: NativeRecruitmentApplication
    let onSave: (String, String) -> Void
    let onResend: () -> Void
    let onDelete: () -> Void
    @State private var draftStatus: String
    @State private var draftNote: String
    @State private var confirmDelete = false

    init(application: NativeRecruitmentApplication, onSave: @escaping (String, String) -> Void, onResend: @escaping () -> Void, onDelete: @escaping () -> Void) {
        self.application = application; self.onSave = onSave; self.onResend = onResend; self.onDelete = onDelete
        _draftStatus = State(initialValue: application.status)
        _draftNote = State(initialValue: application.note)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(application.name).font(.system(size: 14, weight: .bold, design: .rounded))
                    Text(application.email).font(.system(size: 10)).foregroundStyle(.white.opacity(0.68))
                    Text(application.phone).font(.system(size: 10, design: .monospaced)).foregroundStyle(.white.opacity(0.68))
                }
                Spacer()
                Text(statusLabel(application.status)).font(.system(size: 8, weight: .heavy, design: .monospaced))
                    .padding(.horizontal, 9).padding(.vertical, 6).background(.white.opacity(0.13), in: Capsule())
            }
            Text(application.reason).font(.system(size: 11)).foregroundStyle(.white.opacity(0.84))
            if !application.experience.isEmpty { Text("Pengalaman: \(application.experience)").font(.system(size: 10)).foregroundStyle(.white.opacity(0.68)) }
            if !application.channelURL.isEmpty, let url = URL(string: application.channelURL) {
                Link("Buka saluran WhatsApp", destination: url).font(.system(size: 10, weight: .semibold)).foregroundStyle(.white)
            }
            HStack {
                Text("Email diterima: \(application.receiptEmail)").font(.system(size: 8)).foregroundStyle(.white.opacity(0.56))
                Spacer()
                Text("Keputusan: \(application.decisionEmail)").font(.system(size: 8)).foregroundStyle(.white.opacity(0.56))
            }
            Picker("Status", selection: $draftStatus) {
                Text("Pending").tag("pending")
                Text("Ditinjau").tag("reviewing")
                Text("Disetujui").tag("approved")
                Text("Ditolak").tag("rejected")
            }.tint(.white)
            TextField("Catatan Direktur untuk pelamar", text: $draftNote, axis: .vertical)
                .lineLimit(2...5).nativeFieldStyle()
            Button { onSave(draftStatus, draftNote) } label: { Text("Simpan status") }
                .nativeActionButton()
            if draftStatus == "approved" || draftStatus == "rejected" {
                Button { onResend() } label: { Label("Kirim ulang email keputusan", systemImage: "envelope") }
                    .font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.78))
            }
            Button(role: .destructive) { confirmDelete = true } label: {
                Label("Hapus lamaran", systemImage: "trash").font(.system(size: 10, weight: .semibold)).foregroundStyle(.white.opacity(0.62))
            }
        }
        .nativeGlassPanel()
        .confirmationDialog("Hapus lamaran ini?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Hapus lamaran", role: .destructive, action: onDelete)
            Button("Batal", role: .cancel) {}
        }
    }

    private func statusLabel(_ status: String) -> String {
        switch status { case "reviewing": return "DITINJAU"; case "approved": return "DISETUJUI"; case "rejected": return "DITOLAK"; default: return "PENDING" }
    }
}

struct NativeRecruitmentApplicantView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var settings: [String: Any] = [:]
    @State private var loading = true
    @State private var busy = false
    @State private var notice = "Memeriksa status Recruitment…"
    @State private var fullName = ""
    @State private var phone = ""
    @State private var email = ""
    @State private var reason = ""
    @State private var experience = ""
    @State private var channelURL = ""
    @AppStorage("depo.native.recruitment.statusToken") private var statusToken = ""
    @State private var applicantStatus = ""
    @State private var createdAt = ""

    private var enabled: Bool { settings["enabled"] as? Bool ?? false }
    private var isOpen: Bool { settings["isOpen"] as? Bool ?? false }
    private var useCountdown: Bool { settings["useCountdown"] as? Bool ?? false }
    private var opensAt: Date? {
        guard let raw = settings["opensAt"] as? String else { return nil }
        return ISO8601DateFormatter().date(from: raw)
    }

    var body: some View {
        NavigationStack {
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 15) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Recruitment").font(.system(size: 29, weight: .bold, design: .rounded))
                        Text("Pendaftaran Admin Depo Kereta").font(.system(size: 12)).foregroundStyle(.white.opacity(0.66))
                    }
                    if !statusToken.isEmpty {
                        statusCard
                    } else if loading {
                        ProgressView("Memuat status pendaftaran…").tint(.white).nativeGlassPanel()
                    } else if !enabled {
                        stateCard("Pendaftaran ditutup", message: "Recruitment sedang dinonaktifkan oleh Direktur.", symbol: "lock")
                    } else if useCountdown && !isOpen {
                        countdownCard
                    } else {
                        applicationForm
                    }
                    Text(notice).font(.system(size: 10)).foregroundStyle(.white.opacity(0.62))
                }
                .padding(18).padding(.bottom, 22)
            }
            .background(Color(red: 0.055, green: 0.06, blue: 0.07).ignoresSafeArea())
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Tutup") { dismiss() }.foregroundStyle(.white) } }
        }
        .preferredColorScheme(.dark)
        .task { await loadPublicState(); if !statusToken.isEmpty { await loadApplicantStatus() } }
    }

    private var applicationForm: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Formulir pendaftaran").font(.system(size: 17, weight: .bold, design: .rounded))
            field("Nama lengkap", text: $fullName)
            field("Nomor WhatsApp", text: $phone).keyboardType(.phonePad)
            field("Email aktif", text: $email).keyboardType(.emailAddress).textInputAutocapitalization(.never)
            area("Alasan ingin bergabung", text: $reason, min: 110)
            area("Pengalaman di saluran lain (opsional)", text: $experience, min: 80)
            field("Link saluran WhatsApp (wajib jika pengalaman diisi)", text: $channelURL).textInputAutocapitalization(.never)
            Button { Task { await submit() } } label: {
                HStack { if busy { ProgressView().tint(.white) }; Text("Kirim lamaran") }
            }.nativeActionButton().disabled(busy || fullName.trimmingCharacters(in: .whitespaces).count < 2 || reason.trimmingCharacters(in: .whitespaces).count < 10)
        }
        .nativeGlassPanel()
    }

    private var countdownCard: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let remaining = max(0, Int(ceil((opensAt ?? context.date).timeIntervalSince(context.date))))
            VStack(alignment: .leading, spacing: 10) {
                Text("PENDAFTARAN SEGERA DIBUKA").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.64))
                Text(String(format: "%02d:%02d:%02d", remaining / 3600, (remaining % 3600) / 60, remaining % 60))
                    .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit()).contentTransition(.numericText())
                if let opensAt { Text("Dibuka \(opensAt.formatted(date: .long, time: .shortened))").font(.system(size: 10)).foregroundStyle(.white.opacity(0.64)) }
                Button("Periksa pembukaan") { Task { await loadPublicState() } }.nativeActionButton()
            }
            .nativeGlassPanel()
        }
        .task(id: opensAt) {
            guard let target = opensAt else { return }
            while !Task.isCancelled {
                let remaining = target.timeIntervalSinceNow
                if remaining <= 0 { break }
                let chunk = min(remaining, 3_600)
                try? await Task.sleep(nanoseconds: UInt64(chunk * 1_000_000_000))
            }
            if !Task.isCancelled { await loadPublicState() }
        }
    }

    private var statusCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("STATUS LAMARAN").font(.system(size: 9, weight: .heavy, design: .monospaced)).foregroundStyle(.white.opacity(0.65))
            Text(applicantStatus.isEmpty ? "Memeriksa…" : statusLabel(applicantStatus)).font(.system(size: 22, weight: .bold, design: .rounded))
            if !createdAt.isEmpty { Text("Dikirim: \(createdAt)").font(.system(size: 10)).foregroundStyle(.white.opacity(0.62)) }
            Button { Task { await loadApplicantStatus() } } label: { Label("Perbarui status", systemImage: "arrow.clockwise") }.nativeActionButton()
        }.nativeGlassPanel()
    }

    private func stateCard(_ title: String, message: String, symbol: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Image(systemName: symbol).font(.system(size: 22))
            Text(title).font(.system(size: 19, weight: .bold, design: .rounded))
            Text(message).font(.system(size: 11)).foregroundStyle(.white.opacity(0.64))
        }.nativeGlassPanel()
    }

    private func field(_ label: String, text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label.uppercased()).font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.55))
            TextField(label, text: text).nativeFieldStyle()
        }
    }

    private func area(_ label: String, text: Binding<String>, min: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label.uppercased()).font(.system(size: 8, weight: .bold, design: .monospaced)).foregroundStyle(.white.opacity(0.55))
            TextEditor(text: text).scrollContentBackground(.hidden).frame(minHeight: min).padding(8)
                .background(.black.opacity(0.14), in: RoundedRectangle(cornerRadius: 13))
                .overlay(RoundedRectangle(cornerRadius: 13).stroke(.white.opacity(0.17), lineWidth: 1))
        }
    }

    private func loadPublicState() async {
        loading = true; defer { loading = false }
        do { settings = try await NativeManagementAPI.publicAction("getRecruitmentPublicState", payload: [:]); notice = "Status Recruitment diperbarui." }
        catch { notice = error.localizedDescription }
    }

    private func submit() async {
        guard enabled && (!useCountdown || isOpen) else { notice = "Pendaftaran belum dibuka oleh Direktur."; return }
        let cleanName = fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanPhone = phone.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanReason = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanExperience = experience.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanChannelURL = channelURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard cleanName.count >= 2, cleanPhone.filter(\.isNumber).count >= 8,
              cleanEmail.range(of: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$", options: .regularExpression) != nil,
              cleanReason.count >= 10 else {
            notice = "Nama, nomor WhatsApp, email valid, dan alasan minimal 10 karakter wajib diisi."; return
        }
        if !cleanExperience.isEmpty {
            guard let url = URLComponents(string: cleanChannelURL), url.scheme == "https",
                  url.host?.lowercased().replacingOccurrences(of: "www.", with: "") == "whatsapp.com",
                  url.path.lowercased().hasPrefix("/channel/") else {
                notice = "Link pengalaman harus berupa https://whatsapp.com/channel/…"; return
            }
        }
        busy = true; defer { busy = false }
        do {
            let result = try await NativeManagementAPI.publicAction("submitRecruitmentApplication", payload: [
                "fullName": cleanName, "phone": cleanPhone, "email": cleanEmail, "reason": cleanReason,
                "channelExperience": cleanExperience, "channelUrl": cleanChannelURL, "website": ""
            ])
            statusToken = result["statusToken"] as? String ?? ""
            notice = result["emailMessage"] as? String ?? "Lamaran berhasil dikirim."
            if !statusToken.isEmpty { await loadApplicantStatus() }
        } catch { notice = error.localizedDescription }
    }

    private func loadApplicantStatus() async {
        guard !statusToken.isEmpty else { return }
        do {
            let result = try await NativeManagementAPI.publicAction("getRecruitmentApplicationStatus", payload: ["statusToken": statusToken])
            applicantStatus = result["status"] as? String ?? "pending"
            createdAt = result["createdAt"] as? String ?? ""
            notice = "Status pendaftaran berhasil diperbarui."
        } catch { notice = error.localizedDescription }
    }

    private func statusLabel(_ status: String) -> String {
        switch status { case "reviewing": return "Sedang ditinjau"; case "approved": return "Disetujui"; case "rejected": return "Ditolak"; default: return "Menunggu peninjauan" }
    }
}

private extension View {
    @ViewBuilder func nativeGlassPanel() -> some View {
#if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            self.padding(15)
                .glassEffect(.regular, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(.white.opacity(0.19), lineWidth: 0.8))
                .shadow(color: .black.opacity(0.14), radius: 14, y: 7)
        } else {
            self.padding(15)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(.white.opacity(0.20), lineWidth: 0.9))
                .shadow(color: .black.opacity(0.14), radius: 14, y: 7)
        }
#else
        self.padding(15)
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(.white.opacity(0.20), lineWidth: 0.9))
            .shadow(color: .black.opacity(0.14), radius: 14, y: 7)
#endif
    }

    func nativeFieldStyle() -> some View {
        self.font(.system(size: 12, weight: .medium, design: .rounded))
            .padding(12)
            .background(.black.opacity(0.14), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 13, style: .continuous).stroke(.white.opacity(0.20), lineWidth: 0.9))
            .foregroundStyle(.white)
    }

    @ViewBuilder func nativeActionButton() -> some View {
        let base = self.font(.system(size: 12, weight: .semibold))
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity).padding(.vertical, 13)
        if #available(iOS 26.0, *) {
            base.glassEffect(.regular.interactive(), in: Capsule())
                .overlay(Capsule().stroke(.white.opacity(0.22), lineWidth: 0.8))
                .buttonStyle(.plain)
        } else {
            base.background(.ultraThinMaterial, in: Capsule())
                .overlay(Capsule().stroke(.white.opacity(0.24), lineWidth: 0.9))
                .buttonStyle(.plain)
        }
    }
}
