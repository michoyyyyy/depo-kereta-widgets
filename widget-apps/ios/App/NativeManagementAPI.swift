import Foundation

/// Native transport for the existing server-side management API.
/// Passwords are sent only for login; session tokens remain in memory.
enum NativeManagementAPI {
    static let endpoint = URL(string: "https://depo-kereta.vercel.app/api/supabase")!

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

    private static func post(_ body: [String: Any], token: String?) async throws -> [String: Any] {
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.timeoutInterval = 18
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token, !token.isEmpty { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        request.httpBody = try JSONSerialization.data(withJSONObject: body, options: [.sortedKeys])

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
