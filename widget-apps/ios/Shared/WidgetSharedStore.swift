import AppIntents
import Foundation
import SwiftUI

let depoWidgetAppGroup = "group.id.depokereta.widget"

enum WidgetTheme: String, AppEnum, CaseIterable, Codable, Hashable, Sendable {
    case systemDefault
    case midnight, deepNavy, ocean, blueCurrent, teal, jade, forest, olive
    case indigo, cobalt, violet, plum, rose, burgundy, ember, terracotta
    case amber, cocoa, graphite, steel, arctic, aurora, sakura

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "Tema widget")
    static var caseDisplayRepresentations: [WidgetTheme: DisplayRepresentation] = [
        .systemDefault: DisplayRepresentation(title: "Ikuti pengaturan aplikasi"),
        .midnight: DisplayRepresentation(title: "Midnight"), .deepNavy: DisplayRepresentation(title: "Deep Navy"),
        .ocean: DisplayRepresentation(title: "Ocean"), .blueCurrent: DisplayRepresentation(title: "Blue Current"),
        .teal: DisplayRepresentation(title: "Teal"), .jade: DisplayRepresentation(title: "Jade"),
        .forest: DisplayRepresentation(title: "Forest"), .olive: DisplayRepresentation(title: "Olive"),
        .indigo: DisplayRepresentation(title: "Indigo"), .cobalt: DisplayRepresentation(title: "Cobalt"),
        .violet: DisplayRepresentation(title: "Violet"), .plum: DisplayRepresentation(title: "Plum"),
        .rose: DisplayRepresentation(title: "Rose"), .burgundy: DisplayRepresentation(title: "Burgundy"),
        .ember: DisplayRepresentation(title: "Ember"), .terracotta: DisplayRepresentation(title: "Terracotta"),
        .amber: DisplayRepresentation(title: "Amber"), .cocoa: DisplayRepresentation(title: "Cocoa"),
        .graphite: DisplayRepresentation(title: "Graphite"), .steel: DisplayRepresentation(title: "Steel"),
        .arctic: DisplayRepresentation(title: "Arctic"), .aurora: DisplayRepresentation(title: "Aurora"),
        .sakura: DisplayRepresentation(title: "Sakura")
    ]

    var label: String {
        switch self {
        case .systemDefault: return "Ikuti pengaturan aplikasi"
        case .midnight: return "Midnight"; case .deepNavy: return "Deep Navy"; case .ocean: return "Ocean"
        case .blueCurrent: return "Blue Current"; case .teal: return "Teal"; case .jade: return "Jade"
        case .forest: return "Forest"; case .olive: return "Olive"; case .indigo: return "Indigo"
        case .cobalt: return "Cobalt"; case .violet: return "Violet"; case .plum: return "Plum"
        case .rose: return "Rose"; case .burgundy: return "Burgundy"; case .ember: return "Ember"
        case .terracotta: return "Terracotta"; case .amber: return "Amber"; case .cocoa: return "Cocoa"
        case .graphite: return "Graphite"; case .steel: return "Steel"; case .arctic: return "Arctic"
        case .aurora: return "Aurora"; case .sakura: return "Sakura"
        }
    }

    var colors: [Color] {
        switch self {
        case .systemDefault, .violet: return [Color(hex: 0x292145), Color(hex: 0x694579)]
        case .midnight: return [Color(hex: 0x152033), Color(hex: 0x2E4566)]
        case .deepNavy: return [Color(hex: 0x101B38), Color(hex: 0x263E7A)]
        case .ocean: return [Color(hex: 0x103340), Color(hex: 0x087A8A)]
        case .blueCurrent: return [Color(hex: 0x103C4C), Color(hex: 0x117F91)]
        case .teal: return [Color(hex: 0x10433F), Color(hex: 0x187C72)]
        case .jade: return [Color(hex: 0x174A48), Color(hex: 0x2D8177)]
        case .forest: return [Color(hex: 0x233A2B), Color(hex: 0x466A43)]
        case .olive: return [Color(hex: 0x3A3D25), Color(hex: 0x777746)]
        case .indigo: return [Color(hex: 0x28234E), Color(hex: 0x51468B)]
        case .cobalt: return [Color(hex: 0x17385D), Color(hex: 0x2767A5)]
        case .plum: return [Color(hex: 0x3D2439), Color(hex: 0x7E4168)]
        case .rose: return [Color(hex: 0x482C40), Color(hex: 0xA05270)]
        case .burgundy: return [Color(hex: 0x431F31), Color(hex: 0x772D48)]
        case .ember: return [Color(hex: 0x4A2A20), Color(hex: 0xA4512E)]
        case .terracotta: return [Color(hex: 0x503324), Color(hex: 0x986344)]
        case .amber: return [Color(hex: 0x4B351B), Color(hex: 0x9C7135)]
        case .cocoa: return [Color(hex: 0x3D2D26), Color(hex: 0x77553E)]
        case .graphite: return [Color(hex: 0x202833), Color(hex: 0x566373)]
        case .steel: return [Color(hex: 0x213847), Color(hex: 0x456D86)]
        case .arctic: return [Color(hex: 0x193C4A), Color(hex: 0x4C8B9F)]
        case .aurora: return [Color(hex: 0x1C3C3D), Color(hex: 0x4A817B)]
        case .sakura: return [Color(hex: 0x4A3047), Color(hex: 0x986080)]
        }
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255, opacity: 1)
    }
}

struct StationDTO: Codable, Identifiable, Hashable, Sendable {
    private enum CodingKeys: String, CodingKey {
        case id, code, name, shortName
    }

    let id: String
    let code: String
    let name: String
    let shortName: String

    init(id: String, code: String, name: String, shortName: String) {
        self.id = id
        self.code = code
        self.name = name
        self.shortName = shortName
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id) ?? ""
        code = try c.decodeIfPresent(String.self, forKey: .code) ?? ""
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? id
        shortName = try c.decodeIfPresent(String.self, forKey: .shortName) ?? name
    }
}

struct StationListResponse: Decodable {
    private enum CodingKeys: String, CodingKey {
        case ok, stations
    }

    let ok: Bool?
    let stations: [StationDTO]

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok)
        stations = try c.decodeIfPresent([StationDTO].self, forKey: .stations) ?? []
    }
}

struct WidgetPayload: Codable, Sendable {
    private enum CodingKeys: String, CodingKey {
        case ok, available, station, train, event, timeline
    }

    let ok: Bool
    let available: Bool?
    let station: WidgetStation?
    let train: WidgetTrain?
    let event: WidgetEvent?
    let timeline: [TimelineSnapshot]?

    struct TimelineSnapshot: Codable, Sendable {
        private enum CodingKeys: String, CodingKey {
            case displayAt, available, train, event
        }

        let displayAt: String
        let available: Bool?
        let train: WidgetTrain?
        let event: WidgetEvent?

        init(displayAt: String, available: Bool?, train: WidgetTrain?, event: WidgetEvent?) {
            self.displayAt = displayAt
            self.available = available
            self.train = train
            self.event = event
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            displayAt = try c.decodeIfPresent(String.self, forKey: .displayAt) ?? ""
            available = try c.decodeIfPresent(Bool.self, forKey: .available)
            train = try c.decodeIfPresent(WidgetTrain.self, forKey: .train)
            event = try c.decodeIfPresent(WidgetEvent.self, forKey: .event)
        }
    }

    struct WidgetStation: Codable, Sendable {
        private enum CodingKeys: String, CodingKey {
            case id, code, name, shortName
        }

        let id: String
        let code: String
        let name: String
        let shortName: String

        init(id: String, code: String, name: String, shortName: String) {
            self.id = id; self.code = code; self.name = name; self.shortName = shortName
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decodeIfPresent(String.self, forKey: .id) ?? ""
            code = try c.decodeIfPresent(String.self, forKey: .code) ?? ""
            name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
            shortName = try c.decodeIfPresent(String.self, forKey: .shortName) ?? name
        }
    }

    struct WidgetTrain: Codable, Sendable {
        private enum CodingKeys: String, CodingKey {
            case no, name, relation, arrival, departure, status
        }

        let no: String
        let name: String
        let relation: String
        let arrival: String
        let departure: String
        let status: String

        init(no: String, name: String, relation: String, arrival: String, departure: String, status: String) {
            self.no = no; self.name = name; self.relation = relation; self.arrival = arrival; self.departure = departure; self.status = status
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            no = try c.decodeIfPresent(String.self, forKey: .no) ?? "—"
            name = try c.decodeIfPresent(String.self, forKey: .name) ?? "Kereta berikutnya"
            relation = try c.decodeIfPresent(String.self, forKey: .relation) ?? ""
            arrival = try c.decodeIfPresent(String.self, forKey: .arrival) ?? "—"
            departure = try c.decodeIfPresent(String.self, forKey: .departure) ?? "—"
            status = try c.decodeIfPresent(String.self, forKey: .status) ?? "REGULER"
        }
    }

    struct WidgetEvent: Codable, Sendable {
        private enum CodingKeys: String, CodingKey {
            case type, label, time, secondsRemaining, targetAt
        }

        let type: String
        let label: String
        let time: String
        let secondsRemaining: Double
        let targetAt: String

        init(type: String, label: String, time: String, secondsRemaining: Double, targetAt: String) {
            self.type = type; self.label = label; self.time = time; self.secondsRemaining = secondsRemaining; self.targetAt = targetAt
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            type = try c.decodeIfPresent(String.self, forKey: .type) ?? "next"
            label = try c.decodeIfPresent(String.self, forKey: .label) ?? "BERIKUTNYA"
            time = try c.decodeIfPresent(String.self, forKey: .time) ?? "—"
            secondsRemaining = try c.decodeIfPresent(Double.self, forKey: .secondsRemaining) ?? 0
            targetAt = try c.decodeIfPresent(String.self, forKey: .targetAt) ?? ""
        }
    }

    init(ok: Bool, available: Bool?, station: WidgetStation?, train: WidgetTrain?, event: WidgetEvent?, timeline: [TimelineSnapshot]? = []) {
        self.ok = ok; self.available = available; self.station = station; self.train = train; self.event = event; self.timeline = timeline
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ok = try c.decodeIfPresent(Bool.self, forKey: .ok) ?? false
        available = try c.decodeIfPresent(Bool.self, forKey: .available)
        station = try c.decodeIfPresent(WidgetStation.self, forKey: .station)
        train = try c.decodeIfPresent(WidgetTrain.self, forKey: .train)
        event = try c.decodeIfPresent(WidgetEvent.self, forKey: .event)
        timeline = try c.decodeIfPresent([TimelineSnapshot].self, forKey: .timeline) ?? []
    }
}

struct CachedWidgetRecord: Codable, Sendable {
    let payload: WidgetPayload
    let savedAt: Date
}

enum WidgetSharedStore {
    // This is replaced by scripts/configure_widget_api.py at build time.
    static let baseURL = "https://depo-kereta.vercel.app/api/widget"
    static let websiteURL = "https://depo-kereta.vercel.app"

    static var hasSharedContainer: Bool {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: depoWidgetAppGroup) != nil
    }
    static var defaults: UserDefaults? {
        // App Group is shared across the companion app and Widget Extension.
        // Without the entitlement, use this target's own persistent sandbox as a fallback.
        if hasSharedContainer, let shared = UserDefaults(suiteName: depoWidgetAppGroup) { return shared }
        return UserDefaults.standard
    }

    static func stationsURL() -> URL? {
        var parts = URLComponents(string: baseURL)
        parts?.queryItems = [URLQueryItem(name: "mode", value: "stations")]
        return parts?.url
    }

    static func payloadURL(station: String, event: String) -> URL? {
        var parts = URLComponents(string: baseURL)
        parts?.queryItems = [URLQueryItem(name: "station", value: station), URLQueryItem(name: "event", value: event)]
        return parts?.url
    }

    static func fetchStations() async throws -> [StationDTO] {
        guard let url = stationsURL() else { throw URLError(.badURL) }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("no-cache", forHTTPHeaderField: "Cache-Control")

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        guard (200..<300).contains(http.statusCode) else {
            let body = String(data: data, encoding: .utf8) ?? ""
            throw WidgetAPIError.http(http.statusCode, String(body.prefix(180)))
        }
        let stations = try decodeStationsLenient(data)
        guard !stations.isEmpty else { throw WidgetAPIError.emptyStationList }
        saveStations(stations)
        return stations
    }

    static func fetchPayload(station: String, event: String) async throws -> WidgetPayload {
        guard let url = payloadURL(station: station, event: event) else { throw URLError(.badURL) }
        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("no-cache", forHTTPHeaderField: "Cache-Control")

        var lastError: Error = URLError(.unknown)
        for attempt in 0..<2 {
            do {
                let (data, response) = try await URLSession.shared.data(for: request)
                guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
                guard (200..<300).contains(http.statusCode) else {
                    let body = String(data: data, encoding: .utf8) ?? ""
                    throw WidgetAPIError.http(http.statusCode, String(body.prefix(180)))
                }
                let payload: WidgetPayload
                do { payload = try JSONDecoder().decode(WidgetPayload.self, from: data) }
                catch { payload = try decodePayloadLenient(data) }
                guard payload.ok else { throw WidgetAPIError.invalidPayload }
                savePayload(payload, station: station, event: event)
                return payload
            } catch {
                lastError = error
                if attempt == 0 && isTransient(error) {
                    try? await Task.sleep(nanoseconds: 400_000_000)
                    continue
                }
                throw error
            }
        }
        throw lastError
    }

    static func diagnosticText(for error: Error) -> String {
        if let urlError = error as? URLError {
            switch urlError.code {
            case .notConnectedToInternet: return "Tidak ada koneksi internet"
            case .timedOut: return "Koneksi ke server melewati batas waktu"
            case .cannotFindHost, .dnsLookupFailed: return "Domain API tidak ditemukan"
            case .cannotConnectToHost: return "Server API tidak dapat dihubungi"
            case .networkConnectionLost: return "Koneksi terputus saat memuat jadwal"
            case .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasBadDate:
                return "Koneksi HTTPS server gagal diverifikasi"
            default: return "Gagal menghubungi server (\(urlError.code.rawValue))"
            }
        }
        return String(error.localizedDescription.prefix(100))
    }

    private static func isTransient(_ error: Error) -> Bool {
        if let urlError = error as? URLError {
            switch urlError.code {
            case .timedOut, .networkConnectionLost, .cannotConnectToHost, .cannotFindHost, .dnsLookupFailed:
                return true
            default:
                return false
            }
        }
        if let apiError = error as? WidgetAPIError {
            switch apiError {
            case .http(let code, _): return code == 429 || code == 502 || code == 503 || code == 504
            default: return false
            }
        }
        return false
    }

    enum WidgetAPIError: LocalizedError {
        case http(Int, String)
        case invalidPayload
        case malformedPayload
        case emptyStationList
        var errorDescription: String? {
            switch self {
            case .http(let code, let body): return body.isEmpty ? "Server HTTP \(code)" : "Server HTTP \(code): \(body)"
            case .invalidPayload: return "Respons API tidak valid atau menandai jadwal tidak tersedia."
            case .malformedPayload: return "Format JSON API tidak dikenali."
            case .emptyStationList: return "Server mengirim daftar stasiun kosong."
            }
        }
    }

    private static func decodeStationsLenient(_ data: Data) throws -> [StationDTO] {
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let values = root["stations"] as? [Any] else {
            throw WidgetAPIError.malformedPayload
        }
        guard flexibleBool(root["ok"]) != false else { throw WidgetAPIError.emptyStationList }
        return values.compactMap { value in
            guard let item = value as? [String: Any] else { return nil }
            let id = flexibleString(item["id"])
            guard !id.isEmpty else { return nil }
            let name = flexibleString(item["name"], fallback: id)
            let shortName = flexibleString(item["shortName"] ?? item["short_name"], fallback: name)
            return StationDTO(
                id: id,
                code: flexibleString(item["code"]),
                name: name,
                shortName: shortName
            )
        }
    }

    private static func flexibleString(_ value: Any?, fallback: String = "") -> String {
        guard let value, !(value is NSNull) else { return fallback }
        if let text = value as? String { return text }
        if let number = value as? NSNumber { return number.stringValue }
        return fallback
    }

    private static func flexibleBool(_ value: Any?) -> Bool? {
        guard let value, !(value is NSNull) else { return nil }
        if let number = value as? NSNumber { return number.boolValue }
        if let text = value as? String {
            switch text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
            case "true", "1", "yes": return true
            case "false", "0", "no": return false
            default: return nil
            }
        }
        return nil
    }

    private static func decodePayloadLenient(_ data: Data) throws -> WidgetPayload {
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw WidgetAPIError.malformedPayload }
        func string(_ value: Any?, _ fallback: String = "") -> String {
            flexibleString(value, fallback: fallback)
        }
        func number(_ value: Any?) -> Double {
            guard let value, !(value is NSNull) else { return 0 }
            if let number = value as? NSNumber { return number.doubleValue }
            if let text = value as? String { return Double(text) ?? 0 }
            return 0
        }
        let stationObject = root["station"] as? [String: Any]
        let trainObject = root["train"] as? [String: Any]
        let eventObject = root["event"] as? [String: Any]
        let timelineObjects = root["timeline"] as? [[String: Any]] ?? []
        let station = stationObject.map { WidgetPayload.WidgetStation(id: string($0["id"]), code: string($0["code"]), name: string($0["name"]), shortName: string($0["shortName"], string($0["name"]))) }
        let train = trainObject.map { WidgetPayload.WidgetTrain(no: string($0["no"], "—"), name: string($0["name"], "Kereta berikutnya"), relation: string($0["relation"]), arrival: string($0["arrival"], "—"), departure: string($0["departure"], "—"), status: string($0["status"], "REGULER")) }
        let event = eventObject.map { WidgetPayload.WidgetEvent(type: string($0["type"], "next"), label: string($0["label"], "BERIKUTNYA"), time: string($0["time"], "—"), secondsRemaining: number($0["secondsRemaining"]), targetAt: string($0["targetAt"])) }
        let timeline = timelineObjects.map { item -> WidgetPayload.TimelineSnapshot in
            let trainObject = item["train"] as? [String: Any]
            let eventObject = item["event"] as? [String: Any]
            let itemTrain = trainObject.map { WidgetPayload.WidgetTrain(no: string($0["no"], "—"), name: string($0["name"], "Kereta berikutnya"), relation: string($0["relation"]), arrival: string($0["arrival"], "—"), departure: string($0["departure"], "—"), status: string($0["status"], "REGULER")) }
            let itemEvent = eventObject.map { WidgetPayload.WidgetEvent(type: string($0["type"], "next"), label: string($0["label"], "BERIKUTNYA"), time: string($0["time"], "—"), secondsRemaining: number($0["secondsRemaining"]), targetAt: string($0["targetAt"])) }
            return WidgetPayload.TimelineSnapshot(displayAt: string(item["displayAt"]), available: flexibleBool(item["available"]), train: itemTrain, event: itemEvent)
        }
        let available = flexibleBool(root["available"])
        return WidgetPayload(ok: flexibleBool(root["ok"]) ?? false, available: available, station: station, train: train, event: event, timeline: timeline)
    }

    static func saveStations(_ stations: [StationDTO]) {
        guard let data = try? JSONEncoder().encode(stations) else { return }
        defaults?.set(data, forKey: "depo.widget.stations.v2")
    }

    static func cachedStations() -> [StationDTO] {
        if let data = defaults?.data(forKey: "depo.widget.stations.v2"),
           let values = try? JSONDecoder().decode([StationDTO].self, from: data) {
            return values
        }
        // Read the previous response-shaped cache once, then upgrade it.
        if let data = defaults?.data(forKey: "depo.widget.stations.v1"),
           let values = try? decodeStationsLenient(data) {
            saveStations(values)
            return values
        }
        return []
    }
    static func savePayload(_ payload: WidgetPayload, station: String, event: String) {
        guard let normalized = try? JSONEncoder().encode(payload) else { return }
        defaults?.set(normalized, forKey: "depo.widget.payload.\(station).\(event)")
        defaults?.set(Date(), forKey: "depo.widget.savedAt.\(station).\(event)")
    }
    static func cachedPayload(station: String, event: String) -> WidgetPayload? {
        guard let data = defaults?.data(forKey: "depo.widget.payload.\(station).\(event)") else { return nil }
        return try? JSONDecoder().decode(WidgetPayload.self, from: data)
    }
    static func cachedAt(station: String, event: String) -> Date? {
        defaults?.object(forKey: "depo.widget.savedAt.\(station).\(event)") as? Date
    }
    static func cachedPayloadCount() -> Int {
        let stations = cachedStations()
        return stations.reduce(0) { total, station in
            total + ["next", "arrival", "departure"].filter { cachedPayload(station: station.id, event: $0) != nil }.count
        }
    }
    static func cachedStationCount() -> Int {
        cachedStations().filter { cachedPayload(station: $0.id, event: "next") != nil }.count
    }
    static func downloadAllStations() async throws -> (stations: Int, payloads: Int) {
        let stations = try await fetchStations().filter { !$0.id.isEmpty }
        let jobs = stations.flatMap { station in
            ["next", "arrival", "departure"].map { (station.id, $0) }
        }
        guard !jobs.isEmpty else { return (stations.count, 0) }

        let succeeded = await withTaskGroup(of: Bool.self, returning: Int.self) { group in
            var nextIndex = 0
            let workerCount = min(6, jobs.count)
            for _ in 0..<workerCount {
                let job = jobs[nextIndex]
                nextIndex += 1
                group.addTask {
                    do { _ = try await fetchPayload(station: job.0, event: job.1); return true }
                    catch { return false }
                }
            }

            var count = 0
            while let result = await group.next() {
                if result { count += 1 }
                if nextIndex < jobs.count {
                    let job = jobs[nextIndex]
                    nextIndex += 1
                    group.addTask {
                        do { _ = try await fetchPayload(station: job.0, event: job.1); return true }
                        catch { return false }
                    }
                }
            }
            return count
        }
        return (stations.count, succeeded)
    }
    static func setDefaultTheme(_ theme: WidgetTheme) { defaults?.set(theme.rawValue, forKey: "depo.widget.theme.v1") }
    static func defaultTheme() -> WidgetTheme {
        guard let raw = defaults?.string(forKey: "depo.widget.theme.v1"), let theme = WidgetTheme(rawValue: raw) else { return .violet }
        return theme == .systemDefault ? .violet : theme
    }

    static func parseDate(_ value: String) -> Date? {
        let clean = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return nil }
        for options: ISO8601DateFormatter.Options in [[.withInternetDateTime, .withFractionalSeconds], [.withInternetDateTime]] {
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = options
            formatter.timeZone = TimeZone(secondsFromGMT: 0)
            if let date = formatter.date(from: clean) { return date }
        }
        return nil
    }
}
