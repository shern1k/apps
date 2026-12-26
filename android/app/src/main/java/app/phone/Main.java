package app.phone;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

/** Показывает страницы приложения, которые лежат внутри APK. Отдаёт им камеру, вход через Google и кнопку «Назад». */
public class Main extends Activity {
    /** Адрес ненастоящий, в интернет не ходит. Нужен https, иначе Android не даст странице камеру.
        Менять нельзя: к нему привязана память с прогрессом. */
    private static final String HOST = "appassets.androidplatform.net";

    private WebView web;
    private PermissionRequest waiting;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(getColor(R.color.back));
        setContentView(box);
        /* на новых Android приложение рисуется под часами и кнопками: отодвигаем страницу от краёв и от клавиатуры */
        box.setOnApplyWindowInsetsListener((v, all) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(all.getSystemWindowInsetLeft(), all.getSystemWindowInsetTop(), all.getSystemWindowInsetRight(), all.getSystemWindowInsetBottom());
            return all.consumeSystemWindowInsets();
        });

        /* только для сборки, которую проверяет робот */
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.back));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Camera());
        box.addView(web);
        web.loadUrl("https://" + HOST + "/" + getString(R.string.start));
    }

    /** Страницы и файлы берём из APK, чужие ссылки открываем в браузере. */
    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
            Uri u = q.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = String.valueOf(u.getPath()).replaceFirst("^/+", "");
            try {
                return new WebResourceResponse(mime(path), text(path) ? "utf-8" : null, 200, "OK",
                        Collections.singletonMap("Cache-Control", "no-cache"), getAssets().open(path));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
            Uri u = q.getUrl();
            if (HOST.equals(u.getHost())) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException ignored) { }
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            /* не хватило памяти: начинаем заново, прогресс уже сохранён */
            ((FrameLayout) v.getParent()).removeView(v);
            v.destroy();
            recreate();
            return true;
        }
    }

    private static boolean text(String p) { return p.matches(".*\\.(html|js|mjs|json|css|svg|webmanifest)$"); }

    private static String mime(String p) {
        switch (p.substring(p.lastIndexOf('.') + 1)) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "json": case "webmanifest": return "application/json";
            case "css": return "text/css";
            case "svg": return "image/svg+xml";
            case "wasm": return "application/wasm";
            case "mp3": return "audio/mpeg";
            default: return "application/octet-stream";
        }
    }

    /** Камера: Android спрашивает разрешение один раз. */
    private class Camera extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest r) {
            boolean ours = HOST.equals(r.getOrigin().getHost());
            for (String x : r.getResources()) ours &= PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x);
            if (!ours) { r.deny(); return; }
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { allow(r); return; }
            waiting = r;
            requestPermissions(new String[]{Manifest.permission.CAMERA}, 1);
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest r) { if (r == waiting) waiting = null; }
    }

    private static void allow(PermissionRequest r) { r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] got) {
        super.onRequestPermissionsResult(code, names, got);
        PermissionRequest r = waiting;
        waiting = null;
        if (r == null) return;
        if (got.length > 0 && got[0] == PackageManager.PERMISSION_GRANTED) allow(r); else r.deny();
    }

    /** То, что страница вызывает через window.Native. */
    private class Bridge {
        /** Страница входа Google, Яндекса или VK. Ответ приходит в window.nativeEnter. */
        @JavascriptInterface
        public void enter(String url) { runOnUiThread(() -> signIn(url)); }

        /** Открывает выбор, кому отправить текст: код для рейтинга. */
        @JavascriptInterface
        public void share(String text) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> { try { startActivity(Intent.createChooser(i, null)); } catch (RuntimeException ignored) { } });
        }

        /** Экран не гаснет, пока идёт упражнение. */
        @JavascriptInterface
        public void awake(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        /** Пока включена камера, экран поворачивается вместе с телефоном: лежащего человека удобнее снимать горизонтально. */
        @JavascriptInterface
        public void turn(boolean on) {
            runOnUiThread(() -> setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
        }

        /** Замок: список закрытых приложений, что разрешено, открыть настройки, какое приложение хотели открыть. */
        @JavascriptInterface
        public void guard(String json) { Guard.plan(getApplicationContext(), json); }

        @JavascriptInterface
        public boolean allowed() { return Guard.usage(Main.this) && Settings.canDrawOverlays(Main.this); }

        @JavascriptInterface
        public String state() { return Guard.state(getApplicationContext()); }

        @JavascriptInterface
        public void allow(String kind) { runOnUiThread(() -> ask(kind)); }

        @JavascriptInterface
        public String want() {
            String w = Guard.store(Main.this).getString("want", "");
            if (!w.isEmpty()) Guard.store(Main.this).edit().remove("want").apply();
            return w;
        }
    }

    /** Ждём, пока человек включит разрешение, и сами возвращаем его в приложение: из настроек бывает трудно выйти. */
    private final Handler wait = new Handler(Looper.getMainLooper());
    private boolean given(String kind) {
        return "usage".equals(kind) ? Guard.usage(this) : "overlay".equals(kind) ? Settings.canDrawOverlays(this) : Guard.battery(this);
    }
    private void back(String kind, int left) {
        wait.removeCallbacksAndMessages(null);
        if (left > 0) wait.postDelayed(() -> {
            if (!given(kind)) { back(kind, left - 1); return; }
            try { startActivity(new Intent(this, Main.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("back", true)); } catch (RuntimeException ignored) { }
        }, 500);
    }

    /** Настройки телефона, где человек сам даёт разрешения для замка. */
    private void ask(String kind) {
        if (!"info".equals(kind) && !given(kind)) back(kind, 360);
        String page = "usage".equals(kind) ? Settings.ACTION_USAGE_ACCESS_SETTINGS
                : "overlay".equals(kind) ? Settings.ACTION_MANAGE_OVERLAY_PERMISSION
                : "battery".equals(kind) ? Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS
                : Settings.ACTION_APPLICATION_DETAILS_SETTINGS;
        try { startActivity(new Intent(page, Uri.parse("package:" + getPackageName()))); }
        catch (RuntimeException e) {
            /* не на всех телефонах есть страница сразу про наше приложение: открываем общий список */
            try { startActivity(new Intent("battery".equals(kind) ? Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS : page)); } catch (RuntimeException ignored) { }
        }
    }

    /** Google не разрешает вход внутри приложений, поэтому открываем настоящий браузер. */
    private void signIn(String url) {
        if (url == null || !url.matches("https://(accounts\\.google\\.com|oauth\\.yandex\\.ru|id\\.vk\\.ru)/.*")) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (RuntimeException ignored) { }
    }

    /** Человек вошёл, и страница auth.html вернула его сюда. Ответ проверяют страница приложения и сервер. */
    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (i.getBooleanExtra("back", false)) return;
        if (i.getBooleanExtra("want", false)) { web.evaluateJavascript("window.guardOpen&&window.guardOpen()", null); return; }
        Uri u = i.getData();
        if (u == null || !getPackageName().equals(u.getScheme()) || !"enter".equals(u.getHost())) return;
        web.evaluateJavascript("window.nativeEnter&&window.nativeEnter(" + JSONObject.quote(String.valueOf(u.getEncodedQuery())) + ")", null);
    }

    /** «Назад» сначала закрывает открытый экран внутри приложения, а с главного сворачивает его. */
    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.goBack&&window.goBack())", done -> { if (!"true".equals(done)) moveTaskToBack(true); });
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        wait.removeCallbacksAndMessages(null);
        /* могли вернуться из настроек с новым разрешением */
        Guard.start(getApplicationContext());
        web.evaluateJavascript("window.guardCheck&&window.guardCheck()", null);
    }

    @Override
    protected void onDestroy() { wait.removeCallbacksAndMessages(null); web.destroy(); super.onDestroy(); }
}
