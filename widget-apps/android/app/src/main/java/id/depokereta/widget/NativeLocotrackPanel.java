package id.depokereta.widget;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/** Native Locotrack live dashboard and Director access control. */
public final class NativeLocotrackPanel extends LinearLayout {
    private static final int WHITE = 0xFFF5F5F5;
    private static final int MUTED = 0xBFFFFFFF;
    private static final int GLASS = 0x28101010;
    private static final int EDGE = 0x55FFFFFF;
    private static final String FIREBASE_URL = "https://rodabaja-tracker-default-rtdb.asia-southeast1.firebasedatabase.app/servers.json";

    private final Activity activity;
    private final String token;
    private final Consumer<String> onNotice;
    private final ExecutorService io = Executors.newFixedThreadPool(2);
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final LinearLayout body;
    private final TextView status;
    private final TextView stats;
    private final CheckBox autoRefresh;
    private final Spinner interval;
    private final EditText userId;
    private final EditText displayName;
    private boolean attached;
    private boolean loadingSnapshot;
    private boolean loadingAccess;
    private int intervalMs = 5000;
    private JSONArray accessRows = new JSONArray();

    private final Runnable refreshTicker = new Runnable() {
        @Override public void run() {
            if (!attached) return;
            SharedPreferences prefs = activity.getSharedPreferences("depo_locotrack_native", Context.MODE_PRIVATE);
            boolean enabled = prefs.getBoolean("auto_refresh", true);
            int delay = prefs.getInt("interval_ms", 5000);
            if (enabled) loadSnapshot(false);
            handler.postDelayed(this, Math.max(5000, Math.min(30000, delay)));
        }
    };

    public NativeLocotrackPanel(Activity activity, String token, Consumer<String> onNotice) {
        super(activity);
        this.activity = activity;
        this.token = token == null ? "" : token;
        this.onNotice = onNotice == null ? value -> {} : onNotice;
        setOrientation(VERTICAL);
        setPadding(dp(2), dp(4), dp(2), dp(14));

        TextView title = text("Locotrack Live", 22, WHITE, true);
        addView(title);
        addView(text("Pantau server dan kereta game langsung dari Firebase. Data pelacakan lokasi/koordinat tidak dikumpulkan.", 10, MUTED, false), top(4));

        LinearLayout summary = panel();
        stats = text("Server —   Kereta —   Pemain —   Kecepatan tertinggi —", 11, WHITE, true);
        summary.addView(stats);
        status = text("Menghubungkan Firebase…", 9, MUTED, false);
        summary.addView(status, top(6));
        Button refresh = button("Perbarui data sekarang");
        refresh.setOnClickListener(v -> loadSnapshot(true));
        summary.addView(refresh, top(8));
        addView(summary, top(10));

        LinearLayout live = panel();
        live.addView(text("KERETA BERGERAK", 10, WHITE, true));
        body = new LinearLayout(activity); body.setOrientation(VERTICAL);
        body.addView(text("Memuat data…", 10, MUTED, false));
        live.addView(body, top(8));
        addView(live, top(9));

        LinearLayout preferences = panel();
        preferences.addView(text("PREFERENSI PEMBARUAN", 10, WHITE, true));
        SharedPreferences prefs = activity.getSharedPreferences("depo_locotrack_native", Context.MODE_PRIVATE);
        autoRefresh = new CheckBox(activity); autoRefresh.setText("Pembaruan otomatis"); autoRefresh.setTextColor(WHITE); autoRefresh.setButtonTintList(android.content.res.ColorStateList.valueOf(WHITE)); autoRefresh.setChecked(prefs.getBoolean("auto_refresh", true));
        interval = new Spinner(activity);
        String[] labels = {"Setiap 5 detik", "Setiap 10 detik", "Setiap 20 detik", "Setiap 30 detik"};
        int[] values = {5000, 10000, 20000, 30000};
        interval.setAdapter(new ArrayAdapter<>(activity, android.R.layout.simple_spinner_dropdown_item, labels));
        int selected = 0; for (int i=0;i<values.length;i++) if(values[i]==prefs.getInt("interval_ms",5000)) selected=i;
        interval.setSelection(selected);
        Button savePrefs = button("Simpan preferensi");
        savePrefs.setOnClickListener(v -> {
            int index = Math.max(0, Math.min(values.length-1, interval.getSelectedItemPosition()));
            prefs.edit().putBoolean("auto_refresh", autoRefresh.isChecked()).putInt("interval_ms", values[index]).apply();
            intervalMs = values[index]; handler.removeCallbacks(refreshTicker); if (attached) handler.postDelayed(refreshTicker, 300);
            setNotice("Preferensi pembaruan Locotrack disimpan di perangkat ini.");
        });
        preferences.addView(autoRefresh); preferences.addView(interval, top(4)); preferences.addView(savePrefs, top(6));
        addView(preferences, top(9));

        LinearLayout access = panel();
        access.addView(text("MANAJEMEN AKSES LOCOTRACK", 10, WHITE, true));
        access.addView(text("Hanya Direktur. User ID harus UUID dari Supabase Authentication.", 9, MUTED, false), top(4));
        userId = input("User ID UUID Supabase");
        userId.setInputType(InputType.TYPE_CLASS_TEXT);
        displayName = input("Nama tampilan");
        access.addView(userId, top(8)); access.addView(displayName, top(6));
        Button add = button("Tambah / perbarui akses");
        add.setOnClickListener(v -> addAccess());
        access.addView(add, top(8));
        Button reload = subtleButton("Muat ulang daftar akses"); reload.setOnClickListener(v -> loadAccess());
        access.addView(reload, top(6));
        addView(access, top(9));

        LinearLayout accessList = panel();
        accessList.addView(text("DAFTAR AKUN", 10, WHITE, true));
        accessList.addView(bodyAccess = new LinearLayout(activity), top(8));
        bodyAccess.setOrientation(VERTICAL);
        addView(accessList, top(9));

        LinearLayout tests = panel();
        tests.addView(text("KONEKSI DISCORD", 10, WHITE, true));
        tests.addView(text("Uji pesan Status Live dan Event Logger tanpa membuka website.", 9, MUTED, false), top(4));
        Button testStatus = subtleButton("Tes Status Live"); testStatus.setOnClickListener(v -> testDiscord("status"));
        Button testLogger = subtleButton("Tes Event Logger"); testLogger.setOnClickListener(v -> testDiscord("logger"));
        tests.addView(testStatus, top(8)); tests.addView(testLogger, top(6));
        addView(tests, top(9));
    }

    private LinearLayout bodyAccess;

    @Override protected void onAttachedToWindow() {
        super.onAttachedToWindow(); attached = true;
        loadSnapshot(true); loadAccess();
        handler.removeCallbacks(refreshTicker); handler.postDelayed(refreshTicker, 5000);
    }

    @Override protected void onDetachedFromWindow() {
        attached = false; handler.removeCallbacks(refreshTicker); io.shutdownNow(); super.onDetachedFromWindow();
    }

    private void loadSnapshot(boolean announce) {
        if (loadingSnapshot) return; loadingSnapshot = true;
        io.execute(() -> {
            try {
                JSONObject raw = NativeAdminApi.locotrackSnapshot();
                JSONArray trains = new JSONArray();
                int servers = 0, players = 0; double topSpeed = 0;
                long now = System.currentTimeMillis();
                Iterator<String> serverKeys = raw.keys();
                while (serverKeys.hasNext()) {
                    String serverId = serverKeys.next(); JSONObject server = raw.optJSONObject(serverId); if (server == null) continue;
                    double t = server.optDouble("t", server.optDouble("updatedAt", server.optDouble("last_seen_at", 0)));
                    long stamp = (long)(t < 1000000000000d ? t * 1000d : t);
                    if (stamp <= 0 || now - stamp > 60000 || stamp - now > 30000) continue;
                    JSONObject trainMap = server.optJSONObject("tr"); if (trainMap == null) continue;
                    boolean hasMoving = false; Iterator<String> trainKeys = trainMap.keys();
                    while (trainKeys.hasNext()) {
                        String trainId = trainKeys.next(); JSONObject train = trainMap.optJSONObject(trainId); if (train == null) continue;
                        double speed = Math.max(0, train.optDouble("v", train.optDouble("speed_kmh", 0)));
                        if (speed <= 0) continue; hasMoving = true; topSpeed = Math.max(topSpeed, speed);
                        trains.put(new JSONObject().put("server",serverId).put("id",trainId).put("name",train.optString("n",train.optString("train_name","Kereta tanpa nama"))).put("driver",train.optString("d",train.optString("driver_name","Tidak diketahui"))).put("loco",train.optString("k",train.optString("loco",train.optString("locomotive","—")))).put("route",train.optString("l",train.optString("route_label","Rute tidak tersedia"))).put("location",train.optString("s",train.optString("location","—"))).put("speed",speed));
                    }
                    if (hasMoving) { servers++; players += Math.max(0, server.optInt("p", server.optInt("player_count",0))); }
                }
                final int fServers=servers, fPlayers=players; final double fSpeed=topSpeed; final JSONArray fTrains=trains;
                activity.runOnUiThread(() -> renderSnapshot(fServers, fPlayers, fSpeed, fTrains));
            } catch (Exception error) {
                activity.runOnUiThread(() -> status.setText("Firebase belum dapat diakses: " + error.getMessage()));
            } finally { loadingSnapshot = false; }
        });
    }

    private void renderSnapshot(int servers, int players, double topSpeed, JSONArray trains) {
        stats.setText("Server " + servers + "   Kereta " + trains.length() + "   Pemain " + players + "   Top speed " + String.format(Locale.ROOT,"%.1f",topSpeed) + " km/j");
        status.setText("Firebase REST · diperbarui " + java.text.DateFormat.getTimeInstance().format(new java.util.Date()));
        body.removeAllViews();
        for (int i=0;i<Math.min(60,trains.length());i++) {
            JSONObject train=trains.optJSONObject(i); if(train==null) continue;
            LinearLayout row=new LinearLayout(activity);row.setOrientation(VERTICAL);row.setPadding(dp(10),dp(9),dp(10),dp(9));row.setBackground(round(GLASS,EDGE,14));
            row.addView(text(train.optString("name","Kereta"),12,WHITE,true));
            row.addView(text(train.optString("driver","Tidak diketahui")+" · "+train.optString("loco","—"),9,MUTED,false),top(3));
            row.addView(text(train.optString("route","Rute tidak tersedia")+" · "+train.optString("location","—"),9,MUTED,false),top(3));
            row.addView(text("Server "+train.optString("server")+" · "+String.format(Locale.ROOT,"%.1f",train.optDouble("speed"))+" km/j",9,WHITE,true),top(4));
            body.addView(row,top(6));
        }
        if(trains.length()==0) body.addView(text("Tidak ada kereta bergerak pada heartbeat terbaru.",10,MUTED,false));
    }

    private void loadAccess() {
        if (loadingAccess || token.isEmpty()) return; loadingAccess=true;
        io.execute(() -> {
            try { JSONObject result=NativeAdminApi.locotrackAccessList(token); final JSONArray items=result.optJSONArray("items")==null?new JSONArray():result.optJSONArray("items"); activity.runOnUiThread(()->renderAccess(items)); }
            catch(Exception error){activity.runOnUiThread(()->{bodyAccess.removeAllViews();bodyAccess.addView(text("Daftar akses tidak dapat dimuat: "+error.getMessage(),9,MUTED,false));});}
            finally{loadingAccess=false;}
        });
    }

    private void renderAccess(JSONArray items) {
        accessRows=items; bodyAccess.removeAllViews();
        if(items.length()==0){bodyAccess.addView(text("Belum ada akun yang diberi akses.",9,MUTED,false));return;}
        for(int i=0;i<items.length();i++){
            JSONObject item=items.optJSONObject(i);if(item==null)continue;
            String id=item.optString("user_id","");boolean active=item.optBoolean("is_active",false);
            LinearLayout row=panel();row.addView(text(item.optString("display_name","Pengguna Locotrack"),11,WHITE,true));
            TextView uuid=text(id,8,MUTED,false);uuid.setTextIsSelectable(true);row.addView(uuid,top(3));
            LinearLayout actions=new LinearLayout(activity);actions.setOrientation(LinearLayout.HORIZONTAL);
            Button toggle=subtleButton(active?"Nonaktifkan":"Aktifkan");toggle.setOnClickListener(v->mutateAccess("set-access",makePayload("user_id",id,"is_active",!active)));
            Button delete=subtleButton("Hapus");delete.setOnClickListener(v->new AlertDialog.Builder(activity).setTitle("Hapus akses Locotrack?").setMessage("Akun ini tidak dapat menggunakan Locotrack setelah dihapus.").setNegativeButton("Batal",null).setPositiveButton("Hapus",(d,w)->mutateAccess("delete-access",makePayload("user_id",id))).show());
            actions.addView(toggle,new LayoutParams(0,dp(36),1));actions.addView(delete,new LayoutParams(0,dp(36),1));row.addView(actions,top(6));bodyAccess.addView(row,top(6));
        }
    }

    private void addAccess() {
        String id=userId.getText().toString().trim(),name=displayName.getText().toString().trim();
        if(!id.matches("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")){setNotice("User ID harus UUID Supabase yang valid.");return;}
        if(name.isEmpty()||name.length()>80){setNotice("Nama tampilan wajib diisi maksimal 80 karakter.");return;}
        mutateAccess("add-access",makePayload("user_id",id,"display_name",name));
    }

    private void mutateAccess(String action, JSONObject payload) {
        if(token.isEmpty()){setNotice("Sesi Direktur tidak tersedia. Login ulang.");return;}
        io.execute(()->{try{NativeAdminApi.locotrackAccessMutation(action,payload,token);activity.runOnUiThread(()->{userId.setText("");displayName.setText("");setNotice("Perubahan akses Locotrack berhasil disimpan.");loadAccess();});}
            catch(Exception error){activity.runOnUiThread(()->setNotice(error.getMessage()));}});
    }

    private void testDiscord(String type) {
        io.execute(()->{try{NativeAdminApi.locotrackTest("logger".equals(type)?"logger":"status",token);activity.runOnUiThread(()->setNotice("Tes "+("logger".equals(type)?"Event Logger":"Status Live")+" berhasil diterima server."));}
            catch(Exception error){activity.runOnUiThread(()->setNotice("Tes Discord gagal: "+error.getMessage()));}});
    }

    private JSONObject makePayload(Object... pairs) {
        JSONObject result = new JSONObject();
        try { for (int i = 0; i + 1 < pairs.length; i += 2) result.put(String.valueOf(pairs[i]), pairs[i + 1]); }
        catch (Exception ignored) { }
        return result;
    }

    private void setNotice(String message){onNotice.accept(message);}
    private EditText input(String hint){EditText field=new EditText(activity);field.setSingleLine(true);field.setHint(hint);field.setTextColor(WHITE);field.setHintTextColor(0x99FFFFFF);field.setTextSize(11);field.setPadding(dp(11),dp(9),dp(11),dp(9));field.setBackground(round(0x25101010,EDGE,12));return field;}
    private Button button(String title){Button b=new Button(activity);b.setText(title);b.setTextColor(WHITE);b.setAllCaps(false);b.setTextSize(10);b.setBackground(round(0x3AFFFFFF,0x88FFFFFF,18));return b;}
    private Button subtleButton(String title){Button b=button(title);b.setBackground(round(0x1CFFFFFF,0x55FFFFFF,18));return b;}
    private LinearLayout panel(){LinearLayout v=new LinearLayout(activity);v.setOrientation(VERTICAL);v.setPadding(dp(13),dp(13),dp(13),dp(13));v.setBackground(round(0x3A252525,0x68FFFFFF,21));v.setElevation(dp(4));return v;}
    private TextView text(String value,int size,int color,boolean bold){TextView v=new TextView(activity);v.setText(value);v.setTextSize(size);v.setTextColor(color);v.setTypeface(Typeface.DEFAULT,bold?Typeface.BOLD:Typeface.NORMAL);return v;}
    private GradientDrawable round(int fill,int stroke,int radius){int lifted=android.graphics.Color.argb(android.graphics.Color.alpha(fill),Math.min(255,android.graphics.Color.red(fill)+16),Math.min(255,android.graphics.Color.green(fill)+16),Math.min(255,android.graphics.Color.blue(fill)+16));GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{lifted,fill});d.setDither(true);d.setCornerRadius(dp(radius));d.setStroke(dp(1),stroke);return d;}
    private LayoutParams top(int margin){LayoutParams p=new LayoutParams(-1,-2);p.topMargin=dp(margin);return p;}
    private int dp(float v){return (int)(v*getResources().getDisplayMetrics().density+.5f);}
}
