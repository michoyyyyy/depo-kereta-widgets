package id.depokereta.widget;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native incident/feedback form backed by the protected Vercel/Supabase operations API. */
public final class NativeSupportReportScreen extends LinearLayout {
    private final Activity activity;
    private final String[] stationIds;
    private final Runnable onBack;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private Spinner category, station;
    private EditText title, description, contact;
    private TextView status;
    private Button submit;

    public NativeSupportReportScreen(Activity activity, String[] stationIds, String[] stationLabels, Runnable onBack) {
        super(activity);
        this.activity = activity;
        this.stationIds = stationIds == null ? new String[0] : stationIds;
        this.onBack = onBack;
        setOrientation(VERTICAL);
        ScrollView scroll = new ScrollView(activity);
        LinearLayout page = new LinearLayout(activity);
        page.setOrientation(VERTICAL);
        page.setPadding(dp(4), dp(8), dp(4), dp(24));
        Button back = button("‹  Kembali"); back.setOnClickListener(v -> onBack.run()); page.addView(back);
        page.addView(label("Pusat Bantuan", 27, WHITE, true), top(14));
        page.addView(label("Laporkan kendala operasional atau kirim saran untuk pengembangan Depo Kereta.", 11, MUTED, false), top(4));

        LinearLayout card = panel();
        card.addView(label("JENIS LAPORAN", 9, MUTED, true));
        category = new Spinner(activity);
        category.setAdapter(new ArrayAdapter<>(activity, android.R.layout.simple_spinner_dropdown_item,
            new String[]{"Laporan insiden", "Masukan / saran", "Perawatan / maintenance", "Lainnya"}));
        card.addView(category, top(5));

        card.addView(label("STASIUN TERKAIT (OPSIONAL)", 9, MUTED, true), top(10));
        station = new Spinner(activity);
        String[] labels = stationLabels == null || stationLabels.length == 0 ? new String[]{"Tidak terkait stasiun"} : stationLabels;
        station.setAdapter(new ArrayAdapter<>(activity, android.R.layout.simple_spinner_dropdown_item, labels));
        card.addView(station, top(5));

        title = field("Judul laporan (5–120 karakter)");
        description = field("Jelaskan kejadian / saran (15–3.000 karakter)");
        description.setMinLines(5); description.setGravity(Gravity.TOP | Gravity.START);
        contact = field("Kontak opsional (email / WhatsApp)");
        card.addView(title, top(10)); card.addView(description, top(8)); card.addView(contact, top(8));
        TextView privacy = label("Jangan sertakan password, token, atau informasi rahasia. Laporan dapat dilihat Admin dan Direktur.", 9, MUTED, false);
        privacy.setPadding(dp(10), dp(9), dp(10), dp(9)); privacy.setBackground(round(0x22101010, 0x33FFFFFF, 12));
        card.addView(privacy, top(8));
        submit = button("Kirim laporan"); submit.setOnClickListener(v -> send()); card.addView(submit, top(10));
        status = label("Laporan diteruskan ke pusat operasional.", 10, MUTED, false); card.addView(status, top(8));
        page.addView(card, top(14));
        scroll.addView(page); addView(scroll, new LayoutParams(-1, 0, 1f));
    }

    private void send() {
        String cleanTitle = value(title), cleanDescription = value(description), cleanContact = value(contact);
        if (cleanTitle.length() < 5 || cleanTitle.length() > 120 || cleanDescription.length() < 15 || cleanDescription.length() > 3000) {
            status.setText("Judul 5–120 karakter dan deskripsi 15–3.000 karakter wajib diisi."); return;
        }
        String[] categoryValues = {"incident", "feedback", "maintenance", "other"};
        String selectedStation = stationIds.length > 0 ? stationIds[Math.max(0, Math.min(stationIds.length - 1, station.getSelectedItemPosition()))] : "";
        JSONObject body = object("category", categoryValues[Math.max(0, Math.min(categoryValues.length - 1, category.getSelectedItemPosition()))],
            "title", cleanTitle, "description", cleanDescription, "stationId", selectedStation, "contact", cleanContact, "website", "");
        submit.setEnabled(false); status.setText("Mengirim laporan…");
        io.execute(() -> {
            try {
                JSONObject response = NativeAdminApi.runPublicAction("submitSupportReport", body);
                activity.runOnUiThread(() -> {
                    status.setText(response.optString("message", "Laporan berhasil diterima.") + " ID: " + response.optString("id", "diterima"));
                    title.setText(""); description.setText(""); contact.setText(""); submit.setEnabled(true);
                });
            } catch (Exception error) {
                activity.runOnUiThread(() -> { status.setText("Gagal mengirim laporan: " + error.getMessage()); submit.setEnabled(true); });
            }
        });
    }

    private JSONObject object(Object... values) {
        JSONObject result = new JSONObject();
        try { for (int i = 0; i + 1 < values.length; i += 2) result.put(String.valueOf(values[i]), values[i + 1]); }
        catch (Exception ignored) { }
        return result;
    }
    private String value(EditText edit) { return edit.getText().toString().trim(); }
    private LinearLayout panel() { LinearLayout v = new LinearLayout(activity); v.setOrientation(VERTICAL); v.setPadding(dp(15), dp(14), dp(15), dp(14)); v.setBackground(round(0x3A252525, 0x68FFFFFF, 22)); v.setElevation(dp(4)); return v; }
    private EditText field(String hint) { EditText v = new EditText(activity); v.setHint(hint); v.setTextSize(12); v.setTextColor(WHITE); v.setHintTextColor(0x99FFFFFF); v.setPadding(dp(12), dp(10), dp(12), dp(10)); v.setBackground(round(0x22101010, 0x44FFFFFF, 13)); return v; }
    private Button button(String text) { Button b = new Button(activity); b.setText(text); b.setAllCaps(false); b.setTextColor(WHITE); b.setTextSize(12); b.setTypeface(Typeface.DEFAULT, Typeface.BOLD); b.setBackground(round(0x4A3A3A3A, 0x82FFFFFF, 22)); b.setElevation(dp(2)); return b; }
    private TextView label(String text, int size, int color, boolean bold) { TextView v = new TextView(activity); v.setText(text); v.setTextSize(size); v.setTextColor(color); if (bold) v.setTypeface(Typeface.DEFAULT, Typeface.BOLD); return v; }
    private GradientDrawable round(int fill, int stroke, int radius) { GradientDrawable d = new GradientDrawable(); d.setColor(fill); d.setCornerRadius(dp(radius)); d.setStroke(dp(1), stroke); return d; }
    private LayoutParams top(int value) { LayoutParams p = new LayoutParams(-1, -2); p.topMargin = dp(value); return p; }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    @Override protected void onDetachedFromWindow() { super.onDetachedFromWindow(); io.shutdownNow(); }
    private static final int WHITE = 0xFFF7F7F7, MUTED = 0xBFFFFFFF;
}
