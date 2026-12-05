import SwiftUI
import WidgetKit

struct DepoKeretaWidgetApp: App {
    var body: some Scene {
        WindowGroup {
            OfflineManagerView()
                .preferredColorScheme(.dark)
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
            LinearGradient(colors: theme.colors, startPoint: .topLeading, endPoint: .bottomTrailing).ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack(alignment: .center, spacing: 14) {
                        Image("DepoKeretaLogo").resizable().scaledToFit().frame(width: 68, height: 68)
                            .clipShape(RoundedRectangle(cornerRadius: 19, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 19, style: .continuous).stroke(Color.white.opacity(0.22), lineWidth: 1))
                        VStack(alignment: .leading, spacing: 5) {
                            Text("DEPO KERETA · WIDGET CONTROL").font(.system(size: 10, weight: .heavy, design: .rounded)).tracking(1.5).foregroundStyle(Color(hex: 0xA8E9DB))
                            Text("Depo Kereta Widget").font(.system(size: 23, weight: .bold, design: .rounded)).foregroundStyle(.white)
                            Text("Tema dan offline multi-stasiun.").font(.system(size: 12)).foregroundStyle(Color.white.opacity(0.72))
                        }
                    }
                    themeCard
                    offlineCard
                    infoCard
                }
                .padding(20)
            }
        }
        .task { await reloadCachedSummary() }
    }

    private var themeCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionTitle("TEMA TAMPILAN", subtitle: "23 gradasi warna yang sama seperti portal Depo Kereta.")
            if WidgetSharedStore.hasSharedContainer {
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                    ForEach(WidgetTheme.allCases.filter { $0 != .systemDefault }, id: \.self) { item in
                        Button {
                            theme = item
                            WidgetSharedStore.setDefaultTheme(item)
                            WidgetCenter.shared.reloadAllTimelines()
                        } label: {
                            VStack(alignment: .leading, spacing: 7) {
                                LinearGradient(colors: item.colors, startPoint: .leading, endPoint: .trailing)
                                    .frame(height: 29).clipShape(RoundedRectangle(cornerRadius: 8))
                                HStack(spacing: 4) {
                                    Text(item.label).font(.system(size: 10, weight: .semibold, design: .rounded)).lineLimit(1)
                                    Spacer(minLength: 0)
                                    if theme == item { Image(systemName: "checkmark.circle.fill").font(.system(size: 11)) }
                                }
                            }
                            .foregroundStyle(.white)
                            .padding(8)
                            .background(Color.black.opacity(theme == item ? 0.30 : 0.16), in: RoundedRectangle(cornerRadius: 13))
                            .overlay(RoundedRectangle(cornerRadius: 13).stroke(theme == item ? Color.white.opacity(0.75) : Color.white.opacity(0.18), lineWidth: theme == item ? 1.5 : 1))
                        }
                        .buttonStyle(.plain)
                    }
                }
                Text("Tema default dibagikan ke widget. Tema khusus pada Edit Widget dapat menimpa pilihan ini.")
                    .font(.system(size: 11)).foregroundStyle(Color.white.opacity(0.65))
            } else {
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                    ForEach(WidgetTheme.allCases.filter { $0 != .systemDefault }, id: \.self) { item in
                        VStack(alignment: .leading, spacing: 5) {
                            LinearGradient(colors: item.colors, startPoint: .leading, endPoint: .trailing)
                                .frame(height: 25).clipShape(RoundedRectangle(cornerRadius: 7))
                            Text(item.label).font(.system(size: 9, weight: .semibold, design: .rounded)).lineLimit(1).foregroundStyle(.white.opacity(0.82))
                        }
                        .padding(7)
                        .background(Color.black.opacity(0.16), in: RoundedRectangle(cornerRadius: 11))
                    }
                }
                Text("Pada signing Personal Team tanpa App Group, pilihan dari aplikasi tidak dapat dibagikan ke Widget Extension. Untuk memilih warna widget, tekan lama widget → Edit Widget → Tema. iOS menyimpan pilihan per-widget dan tidak menghapusnya saat HP restart.")
                    .font(.system(size: 11, weight: .medium)).foregroundStyle(Color(hex: 0xA8E9DB))
            }
        }
        .padding(16)
        .background(Color.black.opacity(0.22), in: RoundedRectangle(cornerRadius: 22))
        .overlay(RoundedRectangle(cornerRadius: 22).stroke(Color.white.opacity(0.14), lineWidth: 1))
    }

    private var offlineCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            sectionTitle("OFFLINE MANAGER", subtitle: "Unduh jadwal agar bisa berganti stasiun tanpa internet.")
            HStack(spacing: 10) {
                Image(systemName: "externaldrive.fill.badge.checkmark").font(.title2).foregroundStyle(Color(hex: 0x9DEBD8))
                VStack(alignment: .leading, spacing: 3) {
                    if WidgetSharedStore.hasSharedContainer {
                        Text("\(WidgetSharedStore.cachedStationCount()) stasiun memiliki cache jadwal").font(.system(size: 15, weight: .bold, design: .rounded)).foregroundStyle(.white)
                        Text("\(WidgetSharedStore.cachedPayloadCount()) kartu tersimpan · Berikutnya, Kedatangan, Keberangkatan").font(.system(size: 10)).foregroundStyle(Color.white.opacity(0.62))
                    } else {
                        Text("Cache dikelola oleh Widget Extension").font(.system(size: 15, weight: .bold, design: .rounded)).foregroundStyle(.white)
                        Text("Status cache extension ditampilkan langsung pada widget.").font(.system(size: 10)).foregroundStyle(Color.white.opacity(0.62))
                    }
                }
                Spacer()
            }
            if isDownloading {
                ProgressView(value: Double(progress), total: Double(max(total, 1))).tint(Color(hex: 0x9DEBD8))
                Text("\(progress) / \(total) permintaan · \(cachedCount) data tersimpan")
                    .font(.system(size: 11, weight: .medium, design: .rounded)).foregroundStyle(Color.white.opacity(0.72))
            }
            if WidgetSharedStore.hasSharedContainer {
                Button(action: { Task { await downloadAllStations() } }) {
                    HStack {
                        if isDownloading { ProgressView().tint(.white) }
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
            } else {
                Text("Mode signing ini tidak menyediakan App Group. Untuk mengisi cache milik Widget Extension, tambahkan widget Home Screen ukuran Medium/Large lalu tekan tombol SIMPAN OFFLINE di widget saat online. Daftar stasiun dan jadwal akan tersimpan di sandbox widget, sehingga pemilihan stasiun tetap tersedia saat offline.")
                    .font(.system(size: 11, weight: .semibold)).foregroundStyle(Color(hex: 0xA8E9DB))
                    .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.black.opacity(0.20), in: RoundedRectangle(cornerRadius: 12))
            }
            Button {
                Task { await reloadStationsOnly() }
            } label: {
                Label("Sinkronkan daftar stasiun", systemImage: "arrow.clockwise")
                    .font(.system(size: 12, weight: .semibold, design: .rounded)).foregroundStyle(.white)
            }
            .disabled(isDownloading)
            Text(status).font(.system(size: 11)).foregroundStyle(Color.white.opacity(0.72))
        }
        .padding(16)
        .background(Color.black.opacity(0.22), in: RoundedRectangle(cornerRadius: 22))
        .overlay(RoundedRectangle(cornerRadius: 22).stroke(Color.white.opacity(0.14), lineWidth: 1))
    }

    private var infoCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            sectionTitle("PENTING", subtitle: "Cara kerja offline")
            infoLine("1", "Unduh semua stasiun ketika perangkat online.")
            infoLine("2", "Setelah cache tersimpan, Edit Widget dapat memilih stasiun lain tanpa internet.")
            infoLine("3", "Data offline adalah snapshot terakhir. Jadwal tidak berubah real-time sampai sinkronisasi berhasil.")
            if !WidgetSharedStore.hasSharedContainer {
                Text("Tema default aplikasi tidak dibagikan ke extension pada signing tanpa App Group. Atur tema per widget melalui Edit Widget. Cache offline tetap dapat diunduh langsung dari tombol SIMPAN OFFLINE pada widget.")
                    .font(.system(size: 11, weight: .semibold)).foregroundStyle(Color.orange)
            }
        }
        .padding(16)
        .background(Color.black.opacity(0.18), in: RoundedRectangle(cornerRadius: 22))
        .overlay(RoundedRectangle(cornerRadius: 22).stroke(Color.white.opacity(0.12), lineWidth: 1))
    }

    private func sectionTitle(_ title: String, subtitle: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.system(size: 11, weight: .heavy, design: .rounded)).tracking(1.5).foregroundStyle(Color(hex: 0xA8E9DB))
            Text(subtitle).font(.system(size: 12)).foregroundStyle(Color.white.opacity(0.68))
        }
    }

    private func infoLine(_ number: String, _ value: String) -> some View {
        HStack(alignment: .top, spacing: 9) {
            Text(number).font(.system(size: 11, weight: .bold, design: .rounded)).foregroundStyle(Color(hex: 0x9DEBD8)).frame(width: 20, height: 20).background(Color.white.opacity(0.12), in: Circle())
            Text(value).font(.system(size: 12)).foregroundStyle(Color.white.opacity(0.82))
            Spacer(minLength: 0)
        }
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
