package app.phone;

import android.app.AppOpsManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.Process;
import android.provider.Settings;
import android.telecom.TelecomManager;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Замок. Смотрит, какое приложение сейчас на экране, и закрывает выбранные, пока время на них не заработано.
 * Видит только имя открытого приложения. Ничего не записывает и не отправляет.
 */
public class Guard extends Service {
    private static final int STEP = 700;
    private static volatile Guard self;

    private static class Rule { String name; long until; }

    private final Handler ui = new Handler(Looper.getMainLooper());
    private HandlerThread thread;
    private Handler work;
    private volatile Map<String, Rule> rules = new HashMap<>();
    private volatile String say = "";
    private volatile String shown;
    private Set<String> homes = new HashSet<>();
    private String front, warned;
    private long seen;
    private View cover;

    /* ---------- правила и разрешения ---------- */

    static SharedPreferences store(Context c) { return c.getSharedPreferences("guard", MODE_PRIVATE); }

    /** Страница прислала новый список: что закрыто и до какого времени открыто. */
    static void plan(Context c, String json) {
        store(c).edit().putString("plan", json).apply();
        Guard g = self;
        if (g != null) g.work.post(g::load);
        start(c);
    }

    static boolean usage(Context c) {
        AppOpsManager m = c.getSystemService(AppOpsManager.class);
        int r = Build.VERSION.SDK_INT >= 29
                ? m.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName())
                : m.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
        return r == AppOpsManager.MODE_ALLOWED;
    }

    static boolean battery(Context c) { return c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName()); }

    private static JSONObject read(Context c) {
        try { return new JSONObject(store(c).getString("plan", "{}")); } catch (JSONException e) { return new JSONObject(); }
    }

    /** Служба работает, только когда есть что закрывать и человек сам дал оба разрешения. */
    static void start(Context c) {
        JSONObject p = read(c);
        JSONArray a = p.optJSONArray("apps");
        Intent i = new Intent(c, Guard.class);
        try {
            if (p.optBoolean("on") && a != null && a.length() > 0 && usage(c) && Settings.canDrawOverlays(c)) c.startForegroundService(i);
            else c.stopService(i);
        } catch (IllegalStateException | SecurityException ignored) { /* Android не дал запустить из фона: запустится, когда приложение откроют */ }
    }

    /** Что включено и какие из выбранных приложений есть на телефоне. */
    static String state(Context c) {
        JSONObject r = new JSONObject();
        try {
            r.put("usage", usage(c)).put("overlay", Settings.canDrawOverlays(c)).put("battery", battery(c)).put("on", self != null).put("maker", Build.MANUFACTURER);
            JSONObject found = new JSONObject();
            JSONArray a = read(c).optJSONArray("apps");
            Map<String, Set<String>> names = names(c);
            for (int i = 0; a != null && i < a.length(); i++) found.put(a.getJSONObject(i).optString("n"), !packages(c, a.getJSONObject(i), names).isEmpty());
            r.put("found", found);
        } catch (JSONException ignored) { }
        return r.toString();
    }

    private static String plain(CharSequence s) { return String.valueOf(s).toLowerCase(Locale.ROOT).replace('ё', 'е').replaceAll("[^\\p{L}\\p{N}]", ""); }

    /** Названия под иконками → приложения. Нужны для тех, что человек вписал сам. */
    private static Map<String, Set<String>> names(Context c) {
        PackageManager m = c.getPackageManager();
        Map<String, Set<String>> r = new HashMap<>();
        for (ResolveInfo x : m.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0))
            r.computeIfAbsent(plain(x.loadLabel(m)), k -> new HashSet<>()).add(x.activityInfo.packageName);
        return r;
    }

    private static Set<String> packages(Context c, JSONObject app, Map<String, Set<String>> names) {
        Set<String> r = new HashSet<>();
        JSONArray known = app.optJSONArray("p");
        for (int i = 0; known != null && i < known.length(); i++) {
            String p = known.optString(i);
            if (c.getPackageManager().getLaunchIntentForPackage(p) != null) r.add(p);
        }
        Set<String> same = names.get(plain(app.optString("n")));
        if (same != null) r.addAll(same);
        /* звонки, настройки и сам замок закрывать нельзя, даже если их вписали */
        r.remove(c.getPackageName());
        r.remove("com.android.settings");
        r.remove("com.android.systemui");
        String calls = c.getSystemService(TelecomManager.class).getDefaultDialerPackage();
        if (calls != null) r.remove(calls);
        r.removeAll(homes(c));
        return r;
    }

    private static Set<String> homes(Context c) {
        Set<String> r = new HashSet<>();
        for (ResolveInfo x : c.getPackageManager().queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)) r.add(x.activityInfo.packageName);
        r.remove("com.android.settings");
        return r;
    }

    private void load() {
        JSONObject p = read(this);
        JSONArray a = p.optJSONArray("apps");
        Map<String, Rule> next = new HashMap<>();
        Map<String, Set<String>> names = names(this);
        for (int i = 0; p.optBoolean("on") && a != null && i < a.length(); i++) {
            JSONObject x = a.optJSONObject(i);
            Rule r = new Rule();
            r.name = x.optString("n");
            r.until = x.optLong("until");
            for (String q : packages(this, x, names)) next.put(q, r);
        }
        homes = homes(this);
        say = p.optString("say");
        rules = next;
    }

    /* ---------- служба ---------- */

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            work.removeCallbacks(tick);
            if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) return;
            if (Intent.ACTION_PACKAGE_ADDED.equals(i.getAction())) work.post(Guard.this::load);
            work.post(tick);
        }
    };

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            look();
            if (getSystemService(PowerManager.class).isInteractive()) work.postDelayed(this, STEP);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("guard");
        thread.start();
        work = new Handler(thread.getLooper());
        self = this;
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_SCREEN_OFF);
        registerReceiver(screen, f);
        IntentFilter q = new IntentFilter(Intent.ACTION_PACKAGE_ADDED);
        q.addDataScheme("package");
        registerReceiver(screen, q);
        work.post(this::load);
        work.post(tick);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        NotificationManager m = getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("guard", "Замок на приложениях", NotificationManager.IMPORTANCE_MIN));
        Notification n = new Notification.Builder(this, "guard")
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentTitle("Замок включён")
                .setContentText("Выбранные приложения закрыты, пока не заработаешь время")
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, Main.class), PendingIntent.FLAG_IMMUTABLE))
                .build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(1, n);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        self = null;
        unregisterReceiver(screen);
        thread.quitSafely();
        hide();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) { return null; }

    /** Что сейчас на экране. Android сообщает об этом событиями, берём последнее. На медленном телефоне событие может опоздать, поэтому смотрим минуту назад. */
    private void look() {
        long now = System.currentTimeMillis();
        UsageEvents all = getSystemService(UsageStatsManager.class).queryEvents(seen == 0 ? now - 3 * 3600_000L : seen - 60_000, now);
        seen = now;
        UsageEvents.Event e = new UsageEvents.Event();
        while (all != null && all.hasNextEvent()) {
            all.getNextEvent(e);
            if (e.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND) front = e.getPackageName();
        }
        Rule r = front == null ? null : rules.get(front);
        if (r != null && now >= r.until) {
            if (!r.name.equals(shown)) { shown = r.name; boolean over = now - r.until < 60_000; ui.post(() -> show(r.name, over)); }
        } else if (shown != null && !homes.contains(front) && !"com.android.systemui".equals(front)) {
            /* звонок или другое приложение: замок не мешает */
            ui.post(this::hide);
        }
        if (r != null && r.until - now > 0 && r.until - now < 60_000 && !(r.name + r.until).equals(warned)) {
            warned = r.name + r.until;
            ui.post(() -> Toast.makeText(this, r.name + " закроется через минуту", Toast.LENGTH_LONG).show());
        }
    }

    /* ---------- экран замка ---------- */

    private int dp(float x) { return Math.round(x * getResources().getDisplayMetrics().density); }

    private TextView text(String t, int size, int color, boolean bold) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextSize(size);
        v.setTextColor(getColor(color));
        v.setGravity(Gravity.CENTER);
        if (bold) v.setTypeface(Typeface.create("sans-serif-black", Typeface.NORMAL));
        return v;
    }

    private TextView button(String t, int back, int color, Runnable go) {
        TextView v = text(t, 19, color, true);
        GradientDrawable g = new GradientDrawable();
        g.setColor(getColor(back));
        g.setCornerRadius(dp(getResources().getInteger(R.integer.round)));
        v.setBackground(g);
        v.setPadding(dp(16), dp(18), dp(16), dp(18));
        v.setOnClickListener(x -> go.run());
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
        p.topMargin = dp(12);
        v.setLayoutParams(p);
        return v;
    }

    private void show(String name, boolean over) {
        drop();
        LinearLayout box = new LinearLayout(this) {
            @Override
            public boolean dispatchKeyEvent(KeyEvent e) {
                if (e.getKeyCode() == KeyEvent.KEYCODE_BACK) { if (e.getAction() == KeyEvent.ACTION_UP) leave(); return true; }
                return super.dispatchKeyEvent(e);
            }
        };
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(28), dp(48), dp(28), dp(48));
        box.setBackgroundColor(getColor(R.color.back));
        box.addView(text(name + (over ? ": время вышло" : " под замком"), 32, R.color.ink, true));
        TextView why = text(say.isEmpty() ? getString(R.string.lock) : "«" + say + "»\n\n" + getString(R.string.lock), 17, R.color.ink, false);
        why.setPadding(0, dp(14), 0, dp(20));
        box.addView(why);
        box.addView(button("Заработать время", R.color.go, R.color.on_go, () -> earn(name)));
        box.addView(button("Закрыть", R.color.quiet, R.color.ink, this::leave));
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(-1, -1, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.OPAQUE);
        if (Build.VERSION.SDK_INT >= 28) p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        try {
            getSystemService(WindowManager.class).addView(box, p);
            cover = box;
            /* уводим закрытое приложение с экрана, чтобы видео и звук остановились */
            home();
        } catch (RuntimeException e) { shown = null; }
    }

    private void drop() {
        if (cover == null) return;
        try { getSystemService(WindowManager.class).removeView(cover); } catch (RuntimeException ignored) { }
        cover = null;
    }

    private void hide() { drop(); shown = null; }

    private void home() {
        try { startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (RuntimeException ignored) { }
    }

    private void leave() { home(); ui.postDelayed(this::hide, 350); }

    private void earn(String name) {
        store(this).edit().putString("want", name).apply();
        try { startActivity(new Intent(this, Main.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("want", true)); } catch (RuntimeException ignored) { }
        ui.postDelayed(this::hide, 500);
    }

    /** Телефон перезагрузили или приложение обновили: замок включается сам. */
    public static class Boot extends BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent i) { Guard.start(c); }
    }
}
