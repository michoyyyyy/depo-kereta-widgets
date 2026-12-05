import AppIntents
import SwiftUI
import WidgetKit

private enum WidgetAPI {
    // Ganti dengan domain produksi Depo Kereta sebelum build.
    static let baseURL = "https://YOUR-DEPO-KERETA-DOMAIN/api/widget"

    static func url(station: String, event: String) -> URL? {
        var components = URLComponents(string: baseURL)
        components?.queryItems = [
            URLQueryItem(name: "station", value: station),
            URLQueryItem(name: "event", value: event)
        ]
        return components?.url
    }

    static func stationsURL() -> URL? {
        var components = URLComponents(string: baseURL)
        components?.queryItems = [URLQueryItem(name: "mode", value: "stations")]
        return components?.url
    }
}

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
        let all = try await suggestedEntities()
        return all.filter { identifiers.contains($0.id) }
    }

    func suggestedEntities() async throws -> [StationEntity] {
        guard let url = WidgetAPI.stationsURL() else { return [] }
        let (data, _) = try await URLSession.shared.data(from: url)
        let payload = try JSONDecoder().decode(StationListResponse.self, from: data)
        return payload.stations.map {
            StationEntity(id: $0.id, name: $0.shortName.isEmpty ? $0.name : $0.shortName, code: $0.code)
        }
    }
}

private struct StationListResponse: Decodable {
    let stations: [StationDTO]
}

private struct StationDTO: Decodable {
    let id: String
    let code: String
    let name: String
    let shortName: String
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

struct WidgetSelectionIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Atur Widget Depo Kereta"
    static var description = IntentDescription("Pilih stasiun dan jenis perjalanan untuk ditampilkan.")

    @Parameter(title: "Stasiun") var station: StationEntity?
    @Parameter(title: "Jenis perjalanan", default: .next) var eventMode: WidgetEventMode
}

private struct WidgetPayload: Decodable {
    let ok: Bool
    let available: Bool?
    let station: WidgetStation?
    let train: WidgetTrain?
    let event: WidgetEvent?
    let direction: String?

    struct WidgetStation: Decodable {
        let id: String
        let code: String
        let name: String
        let shortName: String
    }

    struct WidgetTrain: Decodable {
        let no: String
        let name: String
        let relation: String
        let arrival: String
        let departure: String
        let status: String
    }

    struct WidgetEvent: Decodable {
        let type: String
        let label: String
        let time: String
        let secondsRemaining: Int
        let targetAt: String
    }
}

struct TrainWidgetEntry: TimelineEntry {
    let date: Date
    let stationId: String
    let stationName: String
    let stationCode: String
    let trainNumber: String
    let trainName: String
    let relation: String
    let direction: String
    let eventLabel: String
    let eventTime: String
    let trainStatus: String
    let targetDate: Date?
    let available: Bool

    static func placeholder() -> TrainWidgetEntry {
        TrainWidgetEntry(
            date: Date(), stationId: "delanggu", stationName: "Delanggu", stationCode: "DL",
            trainNumber: "126", trainName: "Batavia", relation: "GMR-SLO",
            direction: "Arah Solo / Timur", eventLabel: "KEDATANGAN", eventTime: "17:32",
            trainStatus: "REGULER", targetDate: Date().addingTimeInterval(47), available: true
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
        let entry = await loadEntry(configuration)
        let nextUpdate = Calendar.current.date(byAdding: .minute, value: 15, to: Date()) ?? Date().addingTimeInterval(900)
        return Timeline(entries: [entry], policy: .after(nextUpdate))
    }

    private func loadEntry(_ configuration: WidgetSelectionIntent) async -> TrainWidgetEntry {
        let station = configuration.station
        let stationId = station?.id ?? "delanggu"
        let stationName = station?.name ?? "Delanggu"
        let stationCode = station?.code ?? "DL"
        guard let url = WidgetAPI.url(station: stationId, event: configuration.eventMode.rawValue) else {
            return fallback(stationId, stationName, stationCode)
        }
        do {
            var request = URLRequest(url: url)
            request.cachePolicy = .reloadRevalidatingCacheData
            request.timeoutInterval = 8
            let (data, _) = try await URLSession.shared.data(for: request)
            let payload = try JSONDecoder().decode(WidgetPayload.self, from: data)
            guard payload.ok, payload.available == true,
                  let apiStation = payload.station,
                  let train = payload.train,
                  let event = payload.event,
                  let targetDate = ISO8601DateFormatter().date(from: event.targetAt) else {
                return fallback(stationId, stationName, stationCode)
            }
            return TrainWidgetEntry(
                date: Date(), stationId: apiStation.id, stationName: apiStation.shortName,
                stationCode: apiStation.code, trainNumber: train.no, trainName: train.name,
                relation: train.relation, direction: payload.direction ?? "Arah perjalanan",
                eventLabel: event.label, eventTime: event.time, trainStatus: train.status,
                targetDate: targetDate, available: true
            )
        } catch {
            return fallback(stationId, stationName, stationCode)
        }
    }

    private func fallback(_ id: String, _ name: String, _ code: String) -> TrainWidgetEntry {
        TrainWidgetEntry(
            date: Date(), stationId: id, stationName: name, stationCode: code,
            trainNumber: "—", trainName: "Data belum tersedia", relation: "",
            direction: "Periksa koneksi", eventLabel: "", eventTime: "—",
            trainStatus: "", targetDate: nil, available: false
        )
    }
}

struct TrainWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: TrainWidgetEntry

    private let mint = Color(red: 0.62, green: 0.93, blue: 0.84)
    private let muted = Color(red: 0.70, green: 0.75, blue: 0.85)

    var body: some View {
        Group {
            if family == .systemSmall {
                squareLayout
            } else if family == .systemLarge {
                largeLayout
            } else {
                rectangleLayout
            }
        }
        .containerBackground(for: .widget) {
            LinearGradient(colors: [Color(red: 0.08, green: 0.10, blue: 0.20), Color(red: 0.20, green: 0.14, blue: 0.31)], startPoint: .topLeading, endPoint: .bottomTrailing)
        }
        .widgetURL(URL(string: "https://YOUR-DEPO-KERETA-DOMAIN/#\(entry.stationId)"))
    }

    private var stationHeader: some View {
        HStack {
            Text("\(entry.stationName.uppercased()) · \(entry.stationCode)")
                .font(.system(size: 9, weight: .bold, design: .rounded))
                .foregroundStyle(muted)
                .lineLimit(1)
            Spacer(minLength: 4)
            Text("BERIKUTNYA")
                .font(.system(size: 8, weight: .heavy, design: .rounded))
                .foregroundStyle(mint)
        }
    }

    @ViewBuilder private var countdown: some View {
        if let target = entry.targetDate, target > entry.date {
            Text(timerInterval: entry.date...target, countsDown: true, showsHours: true)
                .font(.system(size: 23, weight: .heavy, design: .rounded).monospacedDigit())
                .foregroundStyle(mint)
                .lineLimit(1)
                .minimumScaleFactor(0.65)
        } else {
            Text("— — : — —")
                .font(.system(size: 20, weight: .heavy, design: .rounded))
                .foregroundStyle(muted)
        }
    }

    private var trainTitle: some View {
        HStack(alignment: .center, spacing: 7) {
            Text(entry.trainNumber)
                .font(.system(size: 11, weight: .heavy, design: .rounded).monospacedDigit())
                .padding(.horizontal, 7).padding(.vertical, 4)
                .background(Color.white.opacity(0.09), in: Capsule())
            Text(entry.trainName)
                .font(.system(size: 16, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
                .lineLimit(2)
                .minimumScaleFactor(0.75)
        }
    }

    private var squareLayout: some View {
        VStack(alignment: .leading, spacing: 9) {
            stationHeader
            Spacer(minLength: 0)
            trainTitle
            Text(entry.relation.isEmpty ? entry.direction : entry.relation)
                .font(.system(size: 10, weight: .medium, design: .rounded))
                .foregroundStyle(muted)
                .lineLimit(1)
            Spacer(minLength: 0)
            Text(entry.available ? "\(entry.eventLabel) \(entry.eventTime) WIB" : "Jadwal belum tersedia")
                .font(.system(size: 9, weight: .semibold, design: .rounded))
                .foregroundStyle(muted)
                .lineLimit(1)
            countdown
        }
        .padding(4)
    }

    private var rectangleLayout: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 7) {
                stationHeader
                trainTitle
                Text(entry.relation + " · " + entry.direction)
                    .font(.system(size: 10, weight: .medium, design: .rounded))
                    .foregroundStyle(muted)
                    .lineLimit(1)
                Text(entry.available ? "\(entry.eventLabel) \(entry.eventTime) WIB · \(entry.trainStatus)" : "Jadwal belum tersedia")
                    .font(.system(size: 9, weight: .semibold, design: .rounded))
                    .foregroundStyle(muted)
                    .lineLimit(1)
            }
            Spacer(minLength: 2)
            VStack(alignment: .center, spacing: 7) {
                Text("HITUNG MUNDUR")
                    .font(.system(size: 8, weight: .heavy, design: .rounded))
                    .foregroundStyle(muted)
                countdown
            }
            .frame(minWidth: 102)
            .padding(9)
            .background(Color.black.opacity(0.16), in: RoundedRectangle(cornerRadius: 16))
        }
        .padding(4)
    }

    private var largeLayout: some View {
        VStack(alignment: .leading, spacing: 13) {
            stationHeader
            trainTitle
            Text(entry.relation + " · " + entry.direction)
                .font(.system(size: 12, weight: .medium, design: .rounded))
                .foregroundStyle(muted)
            Spacer(minLength: 2)
            Text("WAKTU KEDATANGAN / KEBERANGKATAN")
                .font(.system(size: 9, weight: .heavy, design: .rounded))
                .foregroundStyle(muted)
            Text(entry.eventTime + " WIB · " + entry.trainStatus)
                .font(.system(size: 17, weight: .bold, design: .rounded))
                .foregroundStyle(.white)
            Text(entry.direction).font(.system(size: 11)).foregroundStyle(muted)
            Spacer(minLength: 2)
            countdown
        }
        .padding(4)
    }
}

struct DepoKeretaNextTrainWidget: Widget {
    let kind = "DepoKeretaNextTrainWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: WidgetSelectionIntent.self, provider: TrainWidgetProvider()) { entry in
            TrainWidgetView(entry: entry)
        }
        .configurationDisplayName("Kereta Berikutnya")
        .description("Pantau kereta berikutnya dari stasiun pilihan.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

@main
struct DepoKeretaWidgetBundle: WidgetBundle {
    var body: some Widget {
        DepoKeretaNextTrainWidget()
    }
}
