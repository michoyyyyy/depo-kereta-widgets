package id.depokereta.widget;

import android.app.Activity;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WidgetRefreshWorker.enqueueNow(this);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setPadding(28, 28, 28, 28);
        root.setBackgroundColor(0xFF090D1A);

        TextView title = new TextView(this);
        title.setText("Depo Kereta Widget");
        title.setTextColor(0xFFF4F6FF);
        title.setTextSize(24);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(null, 1);
        root.addView(title);

        TextView body = new TextView(this);
        body.setText("Tambahkan widget Depo Kereta dari menu Widgets di Home Screen.\n\nTersedia ukuran Square dan Rectangle. Tekan lama widget untuk memilih stasiun dan tipe perjalanan.");
        body.setTextColor(0xFFB8C3DC);
        body.setTextSize(14);
        body.setGravity(Gravity.CENTER);
        body.setPadding(0, 18, 0, 0);
        root.addView(body);
        setContentView(root);
    }
}
