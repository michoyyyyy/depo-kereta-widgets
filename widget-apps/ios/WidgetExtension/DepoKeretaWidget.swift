import AppIntents
import SwiftUI
import WidgetKit

struct StationEntity: AppEntity, Identifiable, Codable, Hashable, Sendable {
    var id: String
    var name: String
    var code: String

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "Stasiun")
    static var defaultQuery = StationQuery()

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)", subtitle: "\(code)")
    }
}

struct StationQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [StationEntity] {
        // Return local station data first. This avoids waiting for a network timeout
        // when the user opens Edit Widget while the device is offline.
        var stations = WidgetSharedStore.cachedStations()
        if stations.isEmpty {
            stations = try await WidgetSharedStore.fetchStations()
        }
        return stations.filter { identifiers.contains($0.id) }.map {
            StationEntity(id: $0.id, name: $0.shortName.isEmpty ? $0.name : $0.shortName, code: $0.code)
        }
    }

    func suggestedEntities() async throws -> [StationEntity] {
        // The offline station list is authoritative until the user refreshes it
        // from the app or runs the widget's SIMPAN OFFLINE action online.
        var stations = WidgetSharedStore.cachedStations()
        if stations.isEmpty {
            stations = try await WidgetSharedStore.fetchStations()
        }
        return stations.map { StationEntity(id: $0.id, name: $0.shortName.isEmpty ? $0.name : $0.shortName, code: $0.code) }
    }
}

enum WidgetEventMode: String, AppEnum {
    case next
    case arrival
    case departure

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "Jenis perjalanan")
    static var caseDisplayRepresentations: [WidgetEventMode: DisplayRepresentation] = [
        .next: DisplayRepresentation(title: "Berikutnya"),
        .arrival: DisplayRepresentation(title: "Kedatangan"),
        .departure: DisplayRepresentation(title: "Keberangkatan")
    ]
}

struct DownloadOfflineStationsIntent: AppIntent {
    static var title: LocalizedStringResource = "Simpan Semua Stasiun untuk Offline"
    static var description = IntentDescription("Unduh daftar stasiun dan kartu jadwal ke penyimpanan Widget Depo Kereta.")
    static var openAppWhenRun = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let result = try await WidgetSharedStore.downloadAllStations()
        WidgetCenter.shared.reloadAllTimelines()
        return .result(dialog: IntentDialog("Tersimpan \(result.payloads) dari \(result.stations * 3) kartu jadwal untuk \(result.stations) stasiun. Data ini dapat dipilih saat offline."))
    }
}

struct WidgetSelectionIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Atur Widget Depo Kereta"
    static var description = IntentDescription("Pilih stasiun, jenis perjalanan, dan tema widget.")

    @Parameter(title: "Stasiun") var station: StationEntity?
    @Parameter(title: "Jenis perjalanan", default: .next) var eventMode: WidgetEventMode
    @Parameter(title: "Tema", default: .systemDefault) var theme: WidgetTheme
}

struct TrainWidgetEntry: TimelineEntry {
    let date: Date
    let stationId: String
    let stationName: String
    let stationCode: String
    let trainNumber: String
    let trainName: String
    let relation: String
    let eventLabel: String
    let eventTime: String
    let trainStatus: String
    let targetDate: Date?
    let available: Bool
    let diagnostic: String
    let isOfflineCache: Bool
    let cachedAt: Date?
    let theme: WidgetTheme

    static func placeholder() -> TrainWidgetEntry {
        TrainWidgetEntry(
            date: Date(), stationId: "delanggu", stationName: "Delanggu", stationCode: "DL",
            trainNumber: "126", trainName: "Batavia", relation: "GMR–SLO",
            eventLabel: "KEDATANGAN", eventTime: "17:32",
            trainStatus: "REGULER", targetDate: Date().addingTimeInterval(47), available: true,
            diagnostic: "", isOfflineCache: false, cachedAt: nil, theme: .violet
        )
    }
}

struct TrainWidgetProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> TrainWidgetEntry { .placeholder() }

    func snapshot(for configuration: WidgetSelectionIntent, in context: Context) async -> TrainWidgetEntry {
        if context.isPreview { return .placeholder() }
        return await loadEntry(configuration)
    }

    func timeline(for configuration: WidgetSelectionIntent, in context: Context) async -> Timeline<TrainWidgetEntry> {
        let now = Date()
        let entry = await loadEntry(configuration)
        // Ask WidgetKit to resolve the next train immediately after this event expires.
        // WidgetKit may defer reloads according to its system timeline budget.
        let nextUpdate: Date
        if let target = entry.targetDate, target > now {
            nextUpdate = target.addingTimeInterval(1.5)
        } else {
            nextUpdate = now.addingTimeInterval(60)
        }
        return Timeline(entries: [entry], policy: .after(nextUpdate))
    }

    private func loadEntry(_ configuration: WidgetSelectionIntent) async -> TrainWidgetEntry {
        let station = configuration.station
        let stationId = station?.id ?? "delanggu"
        let stationName = station?.name ?? "Delanggu"
        let stationCode = station?.code ?? "DL"
        let theme = configuration.theme == .systemDefault ? WidgetSharedStore.defaultTheme() : configuration.theme

        do {
            let payload = try await WidgetSharedStore.fetchPayload(station: stationId, event: configuration.eventMode.rawValue)
            return makeEntry(payload, stationId: stationId, stationName: stationName, stationCode: stationCode,
                             eventMode: configuration.eventMode.rawValue, offline: false, theme: theme)
        } catch {
            let diagnostic = WidgetSharedStore.diagnosticText(for: error)
            if let cached = WidgetSharedStore.cachedPayload(station: stationId, event: configuration.eventMode.rawValue) {
                return makeEntry(cached, stationId: stationId, stationName: stationName, stationCode: stationCode,
                                 eventMode: configuration.eventMode.rawValue, offline: true, theme: theme)
            }
            if configuration.eventMode.rawValue != "next",
               let cachedNext = WidgetSharedStore.cachedPayload(station: stationId, event: "next") {
                return makeEntry(cachedNext, stationId: stationId, stationName: stationName, stationCode: stationCode,
                                 eventMode: "next", offline: true, theme: theme)
            }
            return fallback(stationId, stationName, stationCode, theme, diagnostic: diagnostic)
        }
    }

    private func makeEntry(_ payload: WidgetPayload, stationId: String, stationName: String, stationCode: String,
                           eventMode: String, offline: Bool, theme: WidgetTheme) -> TrainWidgetEntry {
        let station = payload.station
        let train = payload.train
        let event = payload.event
        let parsedTarget = event.flatMap { WidgetSharedStore.parseDate($0.targetAt) }
        let date = parsedTarget ?? event.map { Date().addingTimeInterval(max(0, $0.secondsRemaining)) }
        let cachedAt = WidgetSharedStore.cachedAt(station: stationId, event: eventMode)
        let isAvailable = payload.available ?? (train != nil && event != nil)
        return TrainWidgetEntry(
            date: Date(),
            stationId: station?.id ?? stationId,
            stationName: station?.shortName.isEmpty == false ? station!.shortName : stationName,
            stationCode: station?.code ?? stationCode,
            trainNumber: train?.no ?? "—",
            trainName: isAvailable ? (train?.name ?? "Kereta berikutnya") : "Tidak ada jadwal berikutnya",
            relation: train?.relation ?? "",
            eventLabel: event?.label ?? (eventMode == "arrival" ? "KEDATANGAN" : eventMode == "departure" ? "KEBERANGKATAN" : "BERIKUTNYA"),
            eventTime: event?.time ?? "—",
            trainStatus: train?.status ?? "",
            targetDate: date,
            available: isAvailable && train != nil && event != nil,
            diagnostic: "",
            isOfflineCache: offline,
            cachedAt: cachedAt,
            theme: theme
        )
    }

    private func fallback(_ id: String, _ name: String, _ code: String, _ theme: WidgetTheme, diagnostic: String) -> TrainWidgetEntry {
        TrainWidgetEntry(date: Date(), stationId: id, stationName: name, stationCode: code,
                        trainNumber: "—", trainName: "Data belum tersedia", relation: "",
                        eventLabel: "OFFLINE", eventTime: "—",
                        trainStatus: "", targetDate: nil, available: false, diagnostic: diagnostic,
                        isOfflineCache: false, cachedAt: nil, theme: theme)
    }
}

struct TrainWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: TrainWidgetEntry

    private let mint = Color(hex: 0x9DEBD8)
    private let muted = Color(hex: 0xBCC7DC)

    var body: some View {
        Group {
            switch family {
            case .systemSmall:
                squareLayout
            case .systemLarge:
                largeLayout
            case .accessoryRectangular:
                lockRectangular
            case .accessoryCircular:
                lockCircular
            case .accessoryInline:
                lockInline
            default:
                mediumLayout
            }
        }
        .containerBackground(for: .widget) {
            LinearGradient(colors: entry.theme.colors, startPoint: .topLeading, endPoint: .bottomTrailing)
        }
        .widgetURL(URL(string: "\(WidgetSharedStore.websiteURL)/#\(entry.stationId)"))
    }

    private var header: some View {
        HStack(spacing: 6) {
            Text("\(entry.stationName.uppercased()) · \(entry.stationCode)")
                .font(.system(size: 9, weight: .heavy, design: .rounded)).foregroundStyle(muted)
                .lineLimit(1).minimumScaleFactor(0.68)
            Spacer(minLength: 2)
            Text(entry.isOfflineCache ? "OFFLINE" : "LIVE")
                .font(.system(size: 8, weight: .heavy, design: .rounded)).foregroundStyle(mint).lineLimit(1)
        }
    }

    private var trainTitle: some View {
        HStack(alignment: .center, spacing: 7) {
            Text(entry.trainNumber)
                .font(.system(size: 11, weight: .heavy, design: .rounded).monospacedDigit())
                .foregroundStyle(.white).padding(.horizontal, 7).padding(.vertical, 4)
                .background(Color.black.opacity(0.20), in: Capsule())
            Text(entry.trainName)
                .font(.system(size: 16, weight: .bold, design: .rounded)).foregroundStyle(.white)
                .lineLimit(2).minimumScaleFactor(0.68)
        }
    }

    @ViewBuilder private var countdown: some View {
        if let target = entry.targetDate, target > entry.date {
            Text(timerInterval: entry.date...target, countsDown: true, showsHours: true)
                .font(.system(size: 23, weight: .heavy, design: .rounded).monospacedDigit())
                .foregroundStyle(mint).lineLimit(1).minimumScaleFactor(0.52)
        } else {
            Text("00:00").font(.system(size: 22, weight: .heavy, design: .rounded).monospacedDigit()).foregroundStyle(muted)
        }
    }

    private var eventDescription: some View {
        Text(entry.available
             ? "\(entry.eventLabel) \(entry.eventTime) WIB · \(entry.trainStatus)"
             : (entry.diagnostic.isEmpty ? "Jadwal belum tersedia · unduh data offline saat online" : entry.diagnostic))
            .font(.system(size: 9, weight: .semibold, design: .rounded)).foregroundStyle(Color.white.opacity(0.86))
            .lineLimit(2).minimumScaleFactor(0.68)
    }

    private var freshness: some View {
        Text(entry.isOfflineCache
             ? "CACHE \(entry.cachedAt?.formatted(date: .omitted, time: .shortened) ?? "LOKAL")"
             : "JADWAL GAPEKA · WIB")
            .font(.system(size: 8, weight: .medium, design: .rounded)).foregroundStyle(Color.white.opacity(0.68)).lineLimit(1)
    }

    private var offlineButton: some View {
        Button(intent: DownloadOfflineStationsIntent()) {
            Label("SIMPAN OFFLINE", systemImage: "arrow.down.circle.fill")
                .font(.system(size: 8, weight: .heavy, design: .rounded))
                .foregroundStyle(mint)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Simpan daftar stasiun dan jadwal untuk offline")
    }

    // Small widgets keep only the essentials so text does not collide at 2x2 size.
    private var squareLayout: some View {
        VStack(alignment: .leading, spacing: 5) {
            header
            trainTitle
            Text(entry.relation.isEmpty ? "RUTE —" : entry.relation)
                .font(.system(size: 9, weight: .medium, design: .rounded)).foregroundStyle(muted).lineLimit(1)
            Rectangle().fill(Color.white.opacity(0.18)).frame(height: 1)
            eventDescription
            HStack(alignment: .lastTextBaseline, spacing: 4) {
                countdown
                Spacer(minLength: 1)
                Image(systemName: entry.isOfflineCache ? "checkmark.icloud.fill" : "clock.fill")
                    .font(.system(size: 10, weight: .bold)).foregroundStyle(mint)
            }
        }
        .padding(2)
    }

    // Medium widgets use a compact two-column card with a separate freshness footer.
    private var mediumLayout: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .center, spacing: 10) {
                VStack(alignment: .leading, spacing: 6) {
                    header
                    trainTitle
                    Text(entry.relation.isEmpty ? "RUTE —" : entry.relation)
                        .font(.system(size: 10, weight: .medium, design: .rounded)).foregroundStyle(muted).lineLimit(1)
                    eventDescription
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(spacing: 5) {
                    Text("HITUNG MUNDUR").font(.system(size: 8, weight: .heavy, design: .rounded)).foregroundStyle(muted)
                    countdown
                }
                .frame(minWidth: 92).padding(.horizontal, 7).padding(.vertical, 10)
                .background(Color.black.opacity(0.20), in: RoundedRectangle(cornerRadius: 15))
            }
            HStack(spacing: 6) {
                freshness
                Spacer(minLength: 2)
                offlineButton
            }
        }
        .padding(3)
    }

    // Large widgets use balanced top/bottom breathing room without stretching the countdown tile.
    private var largeLayout: some View {
        VStack(alignment: .leading, spacing: 8) {
            header
            Spacer(minLength: 3)
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 9) {
                    trainTitle
                    Text(entry.relation.isEmpty ? "RUTE —" : entry.relation)
                        .font(.system(size: 11, weight: .bold, design: .rounded)).foregroundStyle(muted).lineLimit(1)
                    eventDescription
                    Spacer(minLength: 3)
                    HStack(spacing: 7) {
                        Text(entry.eventLabel).font(.system(size: 9, weight: .heavy, design: .rounded)).foregroundStyle(mint)
                        Text(entry.trainStatus.isEmpty ? "GAPEKA 2026" : entry.trainStatus)
                            .font(.system(size: 9, weight: .semibold, design: .rounded)).foregroundStyle(muted)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .leading, spacing: 8) {
                    Text("HITUNG MUNDUR").font(.system(size: 9, weight: .heavy, design: .rounded)).foregroundStyle(muted)
                    countdown.font(.system(size: 28, weight: .heavy, design: .rounded).monospacedDigit())
                    Rectangle().fill(Color.white.opacity(0.16)).frame(height: 1)
                    Text("WAKTU GAPEKA").font(.system(size: 8, weight: .heavy, design: .rounded)).foregroundStyle(muted)
                    Text(entry.eventTime == "—" ? "— WIB" : "\(entry.eventTime) WIB")
                        .font(.system(size: 17, weight: .bold, design: .rounded)).foregroundStyle(.white).lineLimit(1)
                }
                .frame(width: 126)
                .padding(13)
                .background(Color.black.opacity(0.20), in: RoundedRectangle(cornerRadius: 18))
            }
            Spacer(minLength: 3)
            HStack(spacing: 8) {
                freshness
                Spacer(minLength: 2)
                offlineButton
            }
        }
        .padding(4)
    }

    // Lock Screen rectangular: small, high-contrast complication.
    private var lockRectangular: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack {
                Text(entry.stationCode).font(.system(size: 10, weight: .heavy, design: .rounded))
                Spacer()
                Text(entry.eventLabel).font(.system(size: 9, weight: .heavy, design: .rounded)).foregroundStyle(mint)
            }
            Text("\(entry.trainNumber) · \(entry.trainName)")
                .font(.system(size: 12, weight: .bold, design: .rounded)).lineLimit(1).minimumScaleFactor(0.62)
            if !entry.relation.isEmpty {
                Text(entry.relation).font(.system(size: 10, weight: .medium, design: .rounded)).foregroundStyle(Color.white.opacity(0.75)).lineLimit(1)
            }
            HStack(spacing: 5) {
                Text(entry.eventTime == "—" ? "Jadwal belum tersedia" : "\(entry.eventTime) WIB")
                Spacer(minLength: 1)
                if entry.targetDate != nil { countdown.font(.system(size: 12, weight: .bold, design: .rounded)) }
            }
            .font(.system(size: 10, weight: .semibold, design: .rounded))
        }
        .foregroundStyle(.white)
    }

    private var lockCircular: some View {
        VStack(spacing: 1) {
            Image(systemName: "tram.fill").font(.system(size: 11, weight: .bold))
            if let target = entry.targetDate, target > entry.date {
                Text(timerInterval: entry.date...target, countsDown: true, showsHours: false)
                    .font(.system(size: 12, weight: .heavy, design: .rounded).monospacedDigit()).minimumScaleFactor(0.6)
            } else {
                Text(entry.eventTime).font(.system(size: 11, weight: .heavy, design: .rounded))
            }
        }
        .foregroundStyle(.white)
    }

    private var lockInline: some View {
        Text("\(entry.stationCode) · KA \(entry.trainNumber) · \(entry.eventTime) WIB")
            .font(.system(size: 12, weight: .semibold, design: .rounded)).lineLimit(1).minimumScaleFactor(0.65)
    }
}

struct DepoKeretaNextTrainWidget: Widget {
    let kind = "DepoKeretaNextTrainWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: WidgetSelectionIntent.self, provider: TrainWidgetProvider()) { entry in
            TrainWidgetView(entry: entry)
        }
        .configurationDisplayName("Kereta Berikutnya")
        .description("Jadwal dan countdown kereta untuk Home Screen serta Lock Screen.")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge,
            .accessoryRectangular, .accessoryCircular, .accessoryInline
        ])
    }
}

@main
struct DepoKeretaWidgetBundle: WidgetBundle {
    var body: some Widget { DepoKeretaNextTrainWidget() }
}
