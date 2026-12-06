package id.depokereta.widget;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.text.InputType;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.time.Instant;
import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.Locale;

/** Public native Recruitment application and applicant-status screen. */
public final class NativeRecruitmentScreen extends ScrollView {
    private final Activity activity;
    private final Runnable onBack;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final LinearLayout page;
    private TextView status;
    private EditText fullName, phone, email, reason, experience, channelUrl;
    private String statusToken;
    private Button submitButton;
    private TextView applicantStatusLabel;
    private boolean recruitmentOpen = false;
    private boolean countdownEnabled = false;
    private Instant opensAt;
    private TextView countdownLabel;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable countdownTicker = new Runnable() {
        @Override public void run() {
            if (opensAt == null || statusToken.length() > 0) return;
            long seconds = Math.max(0, Duration.between(Instant.now(), opensAt).getSeconds());
            if (countdownLabel != null) {
                long hours = seconds / 3600, minutes = (seconds % 3600) / 60, secs = seconds % 60;
                countdownLabel.setText(String.format(Locale.ROOT, "Pendaftaran dibuka dalam %02d:%02d:%02d", hours, minutes, secs));
            }
            if (seconds == 0) loadState();
            else mainHandler.postDelayed(this, 1000);
        }
    };

    public NativeRecruitmentScreen(Activity activity, Runnable onBack) {
        super(activity);
        this.activity = activity; this.onBack = onBack;
        setFillViewport(false); setClipToPadding(false);
        page = new LinearLayout(activity); page.setOrientation(LinearLayout.VERTICAL); page.setPadding(dp(3),dp(10),dp(3),dp(24));
        addView(page);
        statusToken = activity.getSharedPreferences("depo_native_recruitment",0).getString("statusToken","");
        Button back = button("‹  Kembali"); back.setOnClickListener(v->onBack.run()); page.addView(back);
        page.addView(label("Recruitment",28,WHITE,true),top(12));
        page.addView(label("Pendaftaran Admin Depo Kereta",11,MUTED,false),top(3));
        status = label("Memeriksa status pembukaan…",10,MUTED,false); page.addView(status,top(12));
        if (statusToken.isEmpty()) buildForm(); else buildStatusCard();
        loadState();
        if (!statusToken.isEmpty()) loadApplicantStatus();
    }

    private void buildForm() {
        LinearLayout card=panel();
        card.addView(label("FORMULIR PENDAFTARAN",10,MUTED,true));
        fullName=field("Nama lengkap"); phone=field("Nomor WhatsApp"); phone.setInputType(InputType.TYPE_CLASS_PHONE);
        email=field("Email aktif"); email.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        reason=field("Alasan ingin bergabung"); reason.setMinLines(4); reason.setGravity(Gravity.TOP|Gravity.START);
        experience=field("Pengalaman di saluran lain (opsional)"); experience.setMinLines(3); experience.setGravity(Gravity.TOP|Gravity.START);
        channelUrl=field("Link saluran WhatsApp (wajib bila mengisi pengalaman)"); channelUrl.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);
        card.addView(fullName,top(9));card.addView(phone,top(8));card.addView(email,top(8));card.addView(reason,top(8));card.addView(experience,top(8));card.addView(channelUrl,top(8));
        // Honeypot anti-spam field is deliberately hidden from humans.
        submitButton=button("Kirim lamaran"); submitButton.setEnabled(false); submitButton.setAlpha(0.55f); submitButton.setOnClickListener(v->submit()); card.addView(submitButton,top(12));
        countdownLabel=label("Memeriksa waktu pembukaan…",10,MUTED,false); card.addView(countdownLabel,top(8));
        page.addView(card,top(14));
        TextView note=label("Data digunakan untuk proses Recruitment Depo Kereta. Satu pelamar hanya dapat mengirim satu lamaran aktif.",9,MUTED,false);note.setPadding(dp(12),dp(10),dp(12),dp(10));note.setBackground(round(0x22101010,0x33FFFFFF,14));page.addView(note,top(8));
    }

    private void buildStatusCard() {
        LinearLayout card=panel();card.addView(label("STATUS PENDAFTARAN",10,MUTED,true));
        applicantStatusLabel=label("Memeriksa status…",16,WHITE,true);card.addView(applicantStatusLabel,top(6));
        TextView tokenInfo=label("Lamaran sudah tercatat. Halaman ini menampilkan status terbaru dan mencegah pengiriman ulang dari perangkat ini.",10,MUTED,false);card.addView(tokenInfo,top(6));
        Button refresh=button("Periksa status terbaru");refresh.setOnClickListener(v->loadApplicantStatus());card.addView(refresh,top(10));
        page.addView(card,top(12));
    }

    private void loadState() {
        io.execute(()->{try{JSONObject data=NativeAdminApi.runPublicAction("getRecruitmentPublicState",new JSONObject());activity.runOnUiThread(()->{
            boolean enabled=data.optBoolean("enabled",false),open=data.optBoolean("isOpen",false),countdown=data.optBoolean("useCountdown",false);
            recruitmentOpen = enabled && open;
            countdownEnabled = countdown;
            String opensAtRaw = data.optString("opensAt", "");
            opensAt = null;
            if (!opensAtRaw.isEmpty()) {
                try { opensAt = Instant.parse(opensAtRaw); } catch (Exception ignored) { }
            }
            String message=!enabled?"Pendaftaran Recruitment sedang ditutup.":open?"Pendaftaran sedang dibuka.":countdown?"Pendaftaran belum dibuka. Silakan tunggu countdown selesai.":"Pendaftaran belum tersedia.";
            status.setText(message);
            if (submitButton != null) {
                submitButton.setEnabled(recruitmentOpen);
                submitButton.setAlpha(recruitmentOpen ? 1f : 0.48f);
            }
            if (countdownLabel != null) {
                countdownLabel.setVisibility(enabled && countdown && !open && opensAt != null ? VISIBLE : GONE);
                mainHandler.removeCallbacks(countdownTicker);
                if (enabled && countdown && !open && opensAt != null) mainHandler.post(countdownTicker);
                else if (open) countdownLabel.setText("Pendaftaran sedang dibuka.");
            }
            for(int i=0;i<page.getChildCount();i++){if(page.getChildAt(i) instanceof LinearLayout){page.getChildAt(i).setAlpha(enabled&&open?1f:0.86f);}}
        });}catch(Exception e){activity.runOnUiThread(()->status.setText("Tidak dapat memeriksa Recruitment: "+e.getMessage()));}});
    }

    private void submit() {
        if (!recruitmentOpen) { status.setText("Pendaftaran belum dibuka oleh Direktur."); loadState(); return; }
        String cleanName=value(fullName), cleanPhone=value(phone), cleanEmail=value(email), cleanReason=value(reason);
        String cleanExperience=value(experience), cleanChannel=value(channelUrl);
        if(cleanName.length()<2 || cleanPhone.replaceAll("\\D", "").length()<8 ||
            !cleanEmail.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$") || cleanReason.length()<10) {
            status.setText("Nama, nomor WhatsApp, email valid, dan alasan minimal 10 karakter wajib diisi.");return;
        }
        if(!cleanExperience.isEmpty()) {
            try {
                android.net.Uri parsed=android.net.Uri.parse(cleanChannel);
                if(!"https".equalsIgnoreCase(parsed.getScheme()) || !"whatsapp.com".equalsIgnoreCase(parsed.getHost()) || !parsed.getPath().toLowerCase(Locale.ROOT).startsWith("/channel/")) {
                    status.setText("Link pengalaman harus berupa https://whatsapp.com/channel/…");return;
                }
            } catch(Exception ignored) { status.setText("Link saluran WhatsApp tidak valid.");return; }
        }
        status.setText("Mengirim lamaran…");
        JSONObject body=obj("fullName",cleanName,"phone",cleanPhone,"email",cleanEmail,"reason",cleanReason,"channelExperience",cleanExperience,"channelUrl",cleanChannel,"website","");
        io.execute(()->{try{JSONObject result=NativeAdminApi.runPublicAction("submitRecruitmentApplication",body);String newToken=result.optString("statusToken","");activity.runOnUiThread(()->{
            if(!newToken.isEmpty()){
                statusToken=newToken;
                activity.getSharedPreferences("depo_native_recruitment",0).edit().putString("statusToken",newToken).apply();
                showSubmittedStatus();
                loadApplicantStatus();
            } else {
                status.setText(result.optString("message","Lamaran berhasil dikirim."));
            }
        });}catch(Exception e){activity.runOnUiThread(()->status.setText("Lamaran gagal dikirim: "+e.getMessage()));}});
    }

    private void loadApplicantStatus() {
        if(statusToken.isEmpty()){status.setText("Token status belum tersimpan pada perangkat ini.");return;}
        status.setText("Memeriksa status lamaran…");
        io.execute(()->{try{JSONObject result=NativeAdminApi.runPublicAction("getRecruitmentApplicationStatus",obj("statusToken",statusToken));activity.runOnUiThread(()->{
            String raw=result.optString("status","pending");String label;
            switch(raw){case "reviewing":label="Sedang ditinjau";break;case "approved":label="Disetujui";break;case "rejected":label="Ditolak";break;default:label="Menunggu peninjauan";}
            if(applicantStatusLabel!=null) applicantStatusLabel.setText(label); else status.setText("Status lamaran: "+label);
        });}catch(Exception e){activity.runOnUiThread(()->status.setText("Status belum dapat diperbarui: "+e.getMessage()));}});
    }

    private void showSubmittedStatus() {
        page.removeAllViews();
        Button back=button("‹  Kembali");back.setOnClickListener(v->onBack.run());page.addView(back);
        page.addView(label("Recruitment",28,WHITE,true),top(12));
        page.addView(label("Pendaftaran Admin Depo Kereta",11,MUTED,false),top(3));
        status=label("Lamaran berhasil dikirim.",10,MUTED,false);page.addView(status,top(12));
        buildStatusCard();page.addView(label("Simpan aplikasi ini pada perangkat yang sama untuk memeriksa status lamaran.",9,MUTED,false),top(8));
    }

    private JSONObject obj(Object... pairs){JSONObject o=new JSONObject();try{for(int i=0;i+1<pairs.length;i+=2)o.put(String.valueOf(pairs[i]),pairs[i+1]);}catch(Exception ignored){}return o;}
    private String value(EditText e){return e.getText().toString().trim();}
    private LinearLayout panel(){LinearLayout l=new LinearLayout(activity);l.setOrientation(LinearLayout.VERTICAL);l.setPadding(dp(15),dp(14),dp(15),dp(14));l.setBackground(round(0x3A252525,0x68FFFFFF,22));l.setElevation(dp(4));return l;}
    private EditText field(String hint){EditText e=new EditText(activity);e.setHint(hint);e.setTextSize(12);e.setTextColor(WHITE);e.setHintTextColor(0x99FFFFFF);e.setPadding(dp(12),dp(10),dp(12),dp(10));e.setBackground(round(0x22101010,0x44FFFFFF,13));return e;}
    private Button button(String title){Button b=new Button(activity);b.setText(title);b.setAllCaps(false);b.setTextColor(WHITE);b.setTextSize(11);b.setTypeface(Typeface.DEFAULT,Typeface.BOLD);b.setBackground(round(0x4A3A3A3A,0x82FFFFFF,22));b.setElevation(dp(2));return b;}
    private TextView label(String value,int size,int color,boolean bold){TextView t=new TextView(activity);t.setText(value);t.setTextSize(size);t.setTextColor(color);if(bold)t.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return t;}
    private LinearLayout.LayoutParams top(int margin){LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(margin);return p;}
    private GradientDrawable round(int fill,int stroke,int radius){int lifted=Color.argb(Color.alpha(fill),Math.min(255,Color.red(fill)+16),Math.min(255,Color.green(fill)+16),Math.min(255,Color.blue(fill)+16));GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{lifted,fill});d.setDither(true);d.setCornerRadius(dp(radius));d.setStroke(dp(1),stroke);return d;}
    private int dp(int value){return Math.round(value*activity.getResources().getDisplayMetrics().density);}
    @Override protected void onDetachedFromWindow() { super.onDetachedFromWindow(); mainHandler.removeCallbacksAndMessages(null); io.shutdownNow(); }
    private static final int WHITE=0xFFF7F7F7,MUTED=0xBFFFFFFF;
}
