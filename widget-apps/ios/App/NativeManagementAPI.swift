import Foundation

/// Native transport for the existing server-side management API.
/// Passwords are sent only for login; session tokens remain in memory.
enum NativeManagementAPI {
    static let baseURL = URL(string: "https://depo-kereta.vercel.app/api")!
    static let endpoint = baseURL.appendingPathComponent("supabase")

    static func login(role: String, stationID: String? = nil, password: String) async throws -> String {
        var body: [String: Any] = ["action": "login", "role": role, "password": password]
        if let stationID, !stationID.isEmpty { body["stationId"] = stationID }
        let result = try await post(body, token: nil)
        guard let token = result["token"] as? String, !token.isEmpty else {
            throw NativeManagementError.server("Server tidak mengembalikan token sesi.")
        }
        return token
    }

    static func run(action: String, payload: [String: Any], token: String) async throws -> [String: Any] {
        var body = payload
        body["action"] = action
        return try await post(body, token: token)
    }

    static func publicAction(_ action: String, payload: [String: Any]) async throws -> [String: Any] {
        var body = payload
        body["action"] = action
        return try await post(body, token: nil)
    }

    static func monitoring(token: String) async throws -> [String: Any] {
        let url = baseURL.appendingPathComponent("monitoring")
        return try await get(url, token: token)
    }

    static func analytics() async throws -> [String: Any] {
        let url = baseURL.appendingPathComponent("analytics")
        return try await get(url, token: nil)
    }

    static func pushHistory() async throws -> [String: Any] {
        let url = baseURL.appendingPathComponent("push")
        return try await get(url, token: nil)
    }

    static func sendPush(title: String, body: String, category: String, url: String, token: String) async throws -> [String: Any] {
        let endpoint = baseURL.appendingPathComponent("push")
        return try await post(to: endpoint, body: [
            "action": "send",
            "notification": ["title": title, "body": body, "category": category, "url": url]
        ], token: token)
    }

    static func locotrackAccessList(token: String) async throws -> [String: Any] {
        let url = URL(string: baseURL.appendingPathComponent("locotrack").absoluteString + "?action=access-list")!
        return try await get(url, token: token)
    }

    static func locotrackAccessMutation(action: String, payload: [String: Any], token: String) async throws -> [String: Any] {
        var body = payload
        body["action"] = action
        return try await post(to: baseURL.appendingPathComponent("locotrack"), body: body, token: token)
    }

    static func locotrackTest(logger: Bool, token: String) async throws -> [String: Any] {
        let endpoint = baseURL.appendingPathComponent(logger ? "locotrack-logger" : "locotrack-discord")
        return try await post(to: endpoint, body: ["action": "test"], token: token)
    }

    static func locotrackSnapshot() async throws -> [String: Any] {
        let endpoint = URL(string: "https://rodabaja-tracker-default-rtdb.asia-southeast1.firebasedatabase.app/servers.json")!
        return try await get(endpoint, token: nil)
    }

    private static func post(_ body: [String: Any], token: String?) async throws -> [String: Any] {
        try await post(to: endpoint, body: body, token: token)
    }

    private static func post(to url: URL, body: [String: Any], token: String?) async throws -> [String: Any] {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 18
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token, !token.isEmpty { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        request.httpBody = try JSONSerialization.data(withJSONObject: body, options: [.sortedKeys])
        return try await execute(request)
    }

    private static func get(_ url: URL, token: String?) async throws -> [String: Any] {
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token, !token.isEmpty { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        return try await execute(request)
    }

    private static func execute(_ request: URLRequest) async throws -> [String: Any] {
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw NativeManagementError.invalidResponse }
        let parsed = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard (200..<300).contains(http.statusCode) else {
            throw NativeManagementError.server(parsed["error"] as? String ?? "API mengembalikan HTTP \(http.statusCode).")
        }
        return parsed
    }
}

enum NativeManagementError: LocalizedError {
    case invalidResponse
    case server(String)

    var errorDescription: String? {
        switch self {
        case .invalidResponse: return "Respons server tidak valid."
        case .server(let message): return message
        }
    }
}
