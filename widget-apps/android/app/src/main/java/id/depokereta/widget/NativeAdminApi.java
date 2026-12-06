package id.depokereta.widget;

import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Native client for the existing, role-checked management API. No website/WebView is used. */
public final class NativeAdminApi {
    private static final String ENDPOINT = "https://depo-kereta.vercel.app/api/supabase";
    private NativeAdminApi() {}

    public static JSONObject login(String role, String stationId, String password) throws Exception {
        JSONObject body = new JSONObject();
        body.put("action", "login");
        body.put("role", role);
        if (stationId != null && !stationId.isEmpty()) body.put("stationId", stationId);
        body.put("password", password == null ? "" : password);
        return post(body, null);
    }

    public static JSONObject runAction(String action, JSONObject payload, String token) throws Exception {
        JSONObject body = payload == null ? new JSONObject() : new JSONObject(payload.toString());
        body.put("action", action);
        return post(body, token);
    }

    private static JSONObject post(JSONObject body, String token) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(ENDPOINT).openConnection();
        connection.setRequestMethod("POST");
        connection.setConnectTimeout(12000);
        connection.setReadTimeout(18000);
        connection.setDoOutput(true);
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        connection.setRequestProperty("Accept", "application/json");
        if (token != null && !token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
        byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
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
