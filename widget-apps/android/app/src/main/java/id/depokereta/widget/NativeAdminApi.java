package id.depokereta.widget;

import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Native transport for the existing role-checked management API. No website/WebView is used. */
public final class NativeAdminApi {
    private static final String API_BASE = "https://depo-kereta.vercel.app/api";
    private static final String SUPABASE_ENDPOINT = API_BASE + "/supabase";
    private static final String MONITORING_ENDPOINT = API_BASE + "/monitoring";
    private static final String PUSH_ENDPOINT = API_BASE + "/push";
    private static final String LOCOTRACK_ENDPOINT = API_BASE + "/locotrack";
    private NativeAdminApi() {}

    public static JSONObject login(String role, String stationId, String password) throws Exception {
        JSONObject body = new JSONObject();
        body.put("action", "login");
        body.put("role", role);
        if (stationId != null && !stationId.isEmpty()) body.put("stationId", stationId);
        body.put("password", password == null ? "" : password);
        return post(SUPABASE_ENDPOINT, body, null);
    }

    public static JSONObject runAction(String action, JSONObject payload, String token) throws Exception {
        JSONObject body = payload == null ? new JSONObject() : new JSONObject(payload.toString());
        body.put("action", action);
        return post(SUPABASE_ENDPOINT, body, token);
    }

    public static JSONObject runPublicAction(String action, JSONObject payload) throws Exception {
        JSONObject body = payload == null ? new JSONObject() : new JSONObject(payload.toString());
        body.put("action", action);
        return post(SUPABASE_ENDPOINT, body, null);
    }

    public static JSONObject monitoring(String token) throws Exception {
        return get(MONITORING_ENDPOINT, token);
    }

    public static JSONObject analytics() throws Exception {
        return get(API_BASE + "/analytics", null);
    }

    public static JSONObject pushHistory() throws Exception {
        return get(PUSH_ENDPOINT, null);
    }

    public static JSONObject sendPush(JSONObject notification, String token) throws Exception {
        JSONObject body = new JSONObject();
        body.put("action", "send");
        body.put("notification", notification == null ? new JSONObject() : new JSONObject(notification.toString()));
        return post(PUSH_ENDPOINT, body, token);
    }

    public static JSONObject locotrackAccessList(String token) throws Exception {
        return get(LOCOTRACK_ENDPOINT + "?action=access-list", token);
    }

    public static JSONObject locotrackAccessMutation(String action, JSONObject payload, String token) throws Exception {
        JSONObject body = payload == null ? new JSONObject() : new JSONObject(payload.toString());
        body.put("action", action);
        return post(LOCOTRACK_ENDPOINT, body, token);
    }

    public static JSONObject locotrackTest(String endpointName, String token) throws Exception {
        JSONObject body = new JSONObject();
        body.put("action", "test");
        String endpoint = API_BASE + ("logger".equals(endpointName) ? "/locotrack-logger" : "/locotrack-discord");
        return post(endpoint, body, token);
    }

    public static JSONObject locotrackSnapshot() throws Exception {
        return get("https://rodabaja-tracker-default-rtdb.asia-southeast1.firebasedatabase.app/servers.json", null);
    }

    private static JSONObject get(String endpoint, String token) throws Exception {
        return request(endpoint, "GET", null, token);
    }

    private static JSONObject post(String endpoint, JSONObject body, String token) throws Exception {
        return request(endpoint, "POST", body, token);
    }

    private static JSONObject request(String endpoint, String method, JSONObject body, String token) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(endpoint).openConnection();
        connection.setRequestMethod(method);
        connection.setConnectTimeout(12000);
        connection.setReadTimeout(18000);
        connection.setRequestProperty("Accept", "application/json");
        if (body != null) {
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
        }
        if (token != null && !token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
        int code = connection.getResponseCode();
        InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
        StringBuilder raw = new StringBuilder();
        if (stream != null) {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) raw.append(line);
            }
        }
        connection.disconnect();
        JSONObject result = raw.length() == 0 ? new JSONObject() : new JSONObject(raw.toString());
        if (code < 200 || code >= 300) throw new IllegalStateException(result.optString("error", "API mengembalikan HTTP " + code));
        return result;
    }
}
