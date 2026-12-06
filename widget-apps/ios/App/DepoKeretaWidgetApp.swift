import SwiftUI
import WidgetKit

@main
struct DepoKeretaWidgetApp: App {
    @State private var selectedTab = 0
    @State private var portalURL = URL(string: "https://depo-kereta.vercel.app/")!

    var body: some Scene {
        WindowGroup {
            TabView(selection: $selectedTab) {
                DepoPortalView(url: portalURL)
                    .tabItem { Label("Portal", systemImage: "house.fill") }
                    .tag(0)

                OfflineManagerView()
                    .tabItem { Label("Widget & Offline", systemImage: "square.grid.2x2.fill") }
                    .tag(1)
            }
            .tint(Color(red: 0.43, green: 0.88, blue: 0.78))
            .preferredColorScheme(.dark)
            .onOpenURL { incoming in
                guard incoming.host == "depo-kereta.vercel.app" else { return }
                portalURL = incoming
                selectedTab = 0
            }
        }
    }
}

private struct OfflineManagerView: View {
    @State private var theme: WidgetTheme = WidgetSharedStore.defaultTheme()
    @State private var stations: [StationDTO] = WidgetSharedStore.cachedStations()
    @State private var progress = 0
    @State private var total = 0
    @State private var cachedCount = 0
    @State private var isDownloading = false
    @State private var status = "Pilih tema, lalu unduh data agar stasiun dapat diganti saat offline."

    private let events = ["next", "arrival", "departure"]

    var body: some View {
        ZStack {
            appBackground
            pageContent
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(appBackground)
        .task {
            await reloadCachedSummary()
        }
    }

    private var appBackground: some View {
        LinearGradient(
            colors: theme.colors,
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
        .ignoresSafeArea()
    }

    private var pageContent: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 18) {
                OfflineAppHeader()
                themeCard
                offlineCard
                infoCard
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.clear)
    }

    private var themeCard: some View {
        ThemePickerCard(
            selectedTheme: $theme,
            hasSharedContainer: WidgetSharedStore.hasSharedContainer
        )
    }

    private var offlineCard: some View {
        OfflineDownloadCard(
            hasSharedContainer: WidgetSharedStore.hasSharedContainer,
            isDownloading: isDownloading,
            progress: progress,
            total: total,
            cachedCount: cachedCount,
            status: status,
            onDownload: {
                Task { await downloadAllStations() }
            },
            onSyncStations: {
                Task { await reloadStationsOnly() }
            }
        )
    }

    private var infoCard: some View {
        OfflineInfoCard(hasSharedContainer: WidgetSharedStore.hasSharedContainer)
    }

    private func reloadCachedSummary() async {
        stations = WidgetSharedStore.cachedStations()
        if WidgetSharedStore.hasSharedContainer {
            status = "Penyimpanan bersama aplikasi dan widget aktif. Unduhan offline dari aplikasi tersedia."
        } else {
            status = "Penyimpanan lokal aplikasi aktif. Unduhan untuk Widget Extension dilakukan melalui tombol SIMPAN OFFLINE pada widget."
        }
    }

    private func reloadStationsOnly() async {
        do {
            stations = try await WidgetSharedStore.fetchStations()
            status = "Daftar \(stations.count) stasiun tersinkron. Jadwal tiap stasiun belum semuanya diunduh."
            WidgetCenter.shared.reloadAllTimelines()
        } catch {
            status = "Gagal sinkron daftar stasiun: \(error.localizedDescription)"
        }
    }

    private func downloadAllStations() async {
        guard !isDownloading else { return }
        guard WidgetSharedStore.hasSharedContainer else {
            status = "App Group tidak tersedia pada signing ini. Gunakan tombol SIMPAN OFFLINE pada widget agar data disimpan di extension."
            return
        }

        isDownloading = true
        progress = 0
        cachedCount = 0
        defer { isDownloading = false }

        do {
            let result = try await WidgetSharedStore.downloadAllStations()
            stations = WidgetSharedStore.cachedStations()
            total = result.stations * events.count
            progress = total
            cachedCount = result.payloads
            status = "Selesai: \(result.payloads)/\(total) kartu jadwal tersimpan untuk \(result.stations) stasiun."
            WidgetCenter.shared.reloadAllTimelines()
        } catch {
            status = "Unduhan tidak selesai: \(error.localizedDescription). Cache lama tetap dipertahankan."
        }
    }
}

// MARK: - Header

private struct OfflineAppHeader: View {
    var body: some View {
        HStack(alignment: .center, spacing: 14) {
            Image("DepoKeretaLogo")
                .resizable()
                .scaledToFit()
                .frame(width: 68, height: 68)
                .clipShape(RoundedRectangle(cornerRadius: 19, style: .continuous))
                .overlay(headerLogoBorder)

            VStack(alignment: .leading, spacing: 5) {
                Text("DEPO KERETA · WIDGET CENTER")
                    .font(.system(size: 10, weight: .heavy, design: .rounded))
                    .tracking(1.5)
                    .foregroundStyle(Color(hex: 0xA8E9DB))
                Text("Widget & Offline Center")
                    .font(.system(size: 23, weight: .bold, design: .rounded))
                    .foregroundStyle(.white)
                Text("Atur tampilan, stasiun, dan data offline.")
                    .font(.system(size: 12))
                    .foregroundStyle(Color.white.opacity(0.72))
            }
        }
    }

    private var headerLogoBorder: some View {
        RoundedRectangle(cornerRadius: 19, style: .continuous)
            .stroke(Color.white.opacity(0.22), lineWidth: 1)
    }
}

// MARK: - Theme picker

private struct ThemePickerCard: View {
    @Binding var selectedTheme: WidgetTheme
    let hasSharedContainer: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            WidgetSectionHeading(
                title: "TEMA TAMPILAN",
                subtitle: "23 gradasi warna yang sama seperti portal Depo Kereta."
            )

            if hasSharedContainer {
                SharedThemeGrid(selectedTheme: $selectedTheme)
                Text("Tema default dibagikan ke widget. Tema khusus pada Edit Widget dapat menimpa pilihan ini.")
                    .font(.system(size: 11))
                    .foregroundStyle(Color.white.opacity(0.65))
            } else {
                PreviewThemeGrid()
                Text("Pada signing Personal Team tanpa App Group, pilihan dari aplikasi tidak dapat dibagikan ke Widget Extension. Untuk memilih warna widget, tekan lama widget → Edit Widget → Tema. iOS menyimpan pilihan per-widget dan tidak menghapusnya saat HP restart.")
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(Color(hex: 0xA8E9DB))
            }
        }
        .padding(16)
        .background(Color.black.opacity(0.22), in: RoundedRectangle(cornerRadius: 22))
        .overlay(themeCardBorder)
    }

    private var themeCardBorder: some View {
        RoundedRectangle(cornerRadius: 22)
            .stroke(Color.white.opacity(0.14), lineWidth: 1)
    }
}

private struct SharedThemeGrid: View {
    @Binding var selectedTheme: WidgetTheme

    private let columns: [GridItem] = [
        GridItem(.flexible()),
        GridItem(.flexible()),
        GridItem(.flexible())
    ]

    private var availableThemes: [WidgetTheme] {
        WidgetTheme.allCases.filter { $0 != .systemDefault }
    }

    var body: some View {
        LazyVGrid(columns: columns, spacing: 10) {
            ForEach(availableThemes, id: \.rawValue) { item in
                SharedThemeButton(
                    item: item,
                    isSelected: selectedTheme == item,
                    action: { select(item) }
                )
            }
        }
    }

    private func select(_ item: WidgetTheme) {
        selectedTheme = item
        WidgetSharedStore.setDefaultTheme(item)
        WidgetCenter.shared.reloadAllTimelines()
    }
}

private struct SharedThemeButton: View {
    let item: WidgetTheme
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 7) {
                ThemeSwatch(colors: item.colors, height: 29, cornerRadius: 8)
                HStack(spacing: 4) {
                    Text(item.label)
                        .font(.system(size: 10, weight: .semibold, design: .rounded))
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    selectedMark
                }
            }
            .foregroundStyle(.white)
            .padding(8)
            .background(buttonFill)
            .overlay(buttonBorder)
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private var selectedMark: some View {
        if isSelected {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 11))
        }
    }

    private var buttonFill: some View {
        RoundedRectangle(cornerRadius: 13)
            .fill(Color.black.opacity(isSelected ? 0.30 : 0.16))
    }

    private var buttonBorder: some View {
        RoundedRectangle(cornerRadius: 13)
            .stroke(
                isSelected ? Color.white.opacity(0.75) : Color.white.opacity(0.18),
                lineWidth: isSelected ? 1.5 : 1
            )
    }
}

private struct PreviewThemeGrid: View {
    private let columns: [GridItem] = [
        GridItem(.flexible()),
        GridItem(.flexible()),
        GridItem(.flexible())
    ]

    private var availableThemes: [WidgetTheme] {
        WidgetTheme.allCases.filter { $0 != .systemDefault }
    }

    var body: some View {
        LazyVGrid(columns: columns, spacing: 8) {
            ForEach(availableThemes, id: \.rawValue) { item in
                PreviewThemeCell(item: item)
            }
        }
    }
}

private struct PreviewThemeCell: View {
    let item: WidgetTheme

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            ThemeSwatch(colors: item.colors, height: 25, cornerRadius: 7)
            Text(item.label)
                .font(.system(size: 9, weight: .semibold, design: .rounded))
                .lineLimit(1)
                .foregroundStyle(Color.white.opacity(0.82))
        }
        .padding(7)
        .background(Color.black.opacity(0.16), in: RoundedRectangle(cornerRadius: 11))
    }
}

private struct ThemeSwatch: View {
    let colors: [Color]
    let height: CGFloat
    let cornerRadius: CGFloat

    var body: some View {
        LinearGradient(colors: colors, startPoint: .leading, endPoint: .trailing)
            .frame(height: height)
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
    }
}

// MARK: - Offline download card

private struct OfflineDownloadCard: View {
    let hasSharedContainer: Bool
    let isDownloading: Bool
    let progress: Int
    let total: Int
    let cachedCount: Int
    let status: String
    let onDownload: () -> Void
    let onSyncStations: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            WidgetSectionHeading(
                title: "OFFLINE MANAGER",
                subtitle: "Unduh jadwal agar bisa berganti stasiun tanpa internet."
            )
            OfflineCacheSummary(hasSharedContainer: hasSharedContainer)
            if isDownloading {
                OfflineProgressSummary(progress: progress, total: total, cachedCount: cachedCount)
            }
            OfflinePrimaryAction(
                hasSharedContainer: hasSharedContainer,
                isDownloading: isDownloading,
                onDownload: onDownload
            )
            Button(action: onSyncStations) {
                Label("Sinkronkan daftar stasiun", systemImage: "arrow.clockwise")
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                    .foregroundStyle(.white)
            }
            .disabled(isDownloading)
            Text(status)
                .font(.system(size: 11))
                .foregroundStyle(Color.white.opacity(0.72))
        }
        .padding(16)
        .background(Color.black.opacity(0.22), in: RoundedRectangle(cornerRadius: 22))
        .overlay(offlineCardBorder)
    }

    private var offlineCardBorder: some View {
        RoundedRectangle(cornerRadius: 22)
            .stroke(Color.white.opacity(0.14), lineWidth: 1)
    }
}

private struct OfflineCacheSummary: View {
    let hasSharedContainer: Bool

    private var title: String {
        hasSharedContainer
            ? "\(WidgetSharedStore.cachedStationCount()) stasiun memiliki cache jadwal"
            : "Cache dikelola oleh Widget Extension"
    }

    private var detail: String {
        hasSharedContainer
            ? "\(WidgetSharedStore.cachedPayloadCount()) kartu tersimpan · Berikutnya, Kedatangan, Keberangkatan"
            : "Status cache extension ditampilkan langsung pada widget."
    }

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "externaldrive.fill.badge.checkmark")
                .font(.title2)
                .foregroundStyle(Color(hex: 0x9DEBD8))
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.system(size: 15, weight: .bold, design: .rounded))
                    .foregroundStyle(.white)
                Text(detail)
                    .font(.system(size: 10))
                    .foregroundStyle(Color.white.opacity(0.62))
            }
            Spacer(minLength: 0)
        }
    }
}

private struct OfflineProgressSummary: View {
    let progress: Int
    let total: Int
    let cachedCount: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ProgressView(value: Double(progress), total: Double(max(total, 1)))
                .tint(Color(hex: 0x9DEBD8))
            Text("\(progress) / \(total) permintaan · \(cachedCount) data tersimpan")
                .font(.system(size: 11, weight: .medium, design: .rounded))
                .foregroundStyle(Color.white.opacity(0.72))
        }
    }
}

private struct OfflinePrimaryAction: View {
    let hasSharedContainer: Bool
    let isDownloading: Bool
    let onDownload: () -> Void

    var body: some View {
        Group {
            if hasSharedContainer {
                downloadButton
            } else {
                extensionCacheInstructions
            }
        }
    }

    private var downloadButton: some View {
        Button(action: onDownload) {
            HStack {
                if isDownloading {
                    ProgressView().tint(.white)
                }
                Text(isDownloading ? "Mengunduh jadwal…" : "Unduh Semua Stasiun untuk Offline")
                    .font(.system(size: 14, weight: .bold, design: .rounded))
                Spacer()
                Image(systemName: "arrow.down.circle.fill")
            }
            .foregroundStyle(Color(hex: 0x101628))
            .padding(14)
            .background(Color(hex: 0x9DEBD8), in: RoundedRectangle(cornerRadius: 14))
        }
        .disabled(isDownloading)
    }

    private var extensionCacheInstructions: some View {
        Text("Mode signing ini tidak menyediakan App Group. Untuk mengisi cache milik Widget Extension, tambahkan widget Home Screen ukuran Medium/Large lalu tekan tombol SIMPAN OFFLINE di widget saat online. Daftar stasiun dan jadwal akan tersimpan di sandbox widget, sehingga pemilihan stasiun tetap tersedia saat offline.")
            .font(.system(size: 11, weight: .semibold))
            .foregroundStyle(Color(hex: 0xA8E9DB))
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.black.opacity(0.20), in: RoundedRectangle(cornerRadius: 12))
    }
}

// MARK: - Explanatory card and shared labels

private struct OfflineInfoCard: View {
    let hasSharedContainer: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            WidgetSectionHeading(title: "PENTING", subtitle: "Cara kerja offline")
            InfoLineView(number: "1", value: "Unduh semua stasiun ketika online.")
            InfoLineView(number: "2", value: "Setelah cache tersimpan, Edit Widget dapat memilih stasiun lain tanpa internet.")
            InfoLineView(number: "3", value: "Data offline adalah snapshot terakhir. Jadwal tidak berubah real-time sampai sinkronisasi berhasil.")
            if !hasSharedContainer {
                Text("Tema default aplikasi tidak dibagikan ke extension pada signing tanpa App Group. Atur tema per widget melalui Edit Widget. Cache offline tetap dapat diunduh langsung dari tombol SIMPAN OFFLINE pada widget.")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(Color.orange)
            }
        }
        .padding(16)
        .background(Color.black.opacity(0.18), in: RoundedRectangle(cornerRadius: 22))
        .overlay(infoCardBorder)
    }

    private var infoCardBorder: some View {
        RoundedRectangle(cornerRadius: 22)
            .stroke(Color.white.opacity(0.12), lineWidth: 1)
    }
}

private struct WidgetSectionHeading: View {
    let title: String
    let subtitle: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.system(size: 11, weight: .heavy, design: .rounded))
                .tracking(1.5)
                .foregroundStyle(Color(hex: 0xA8E9DB))
            Text(subtitle)
                .font(.system(size: 12))
                .foregroundStyle(Color.white.opacity(0.68))
        }
    }
}

private struct InfoLineView: View {
    let number: String
    let value: String

    var body: some View {
        HStack(alignment: .top, spacing: 9) {
            Text(number)
                .font(.system(size: 11, weight: .bold, design: .rounded))
                .foregroundStyle(Color(hex: 0x9DEBD8))
                .frame(width: 20, height: 20)
                .background(Color.white.opacity(0.12), in: Circle())
            Text(value)
                .font(.system(size: 12))
                .foregroundStyle(Color.white.opacity(0.82))
            Spacer(minLength: 0)
        }
    }
}
