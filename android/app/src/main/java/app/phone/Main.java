package app.phone;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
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

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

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
        /** Окно выбора аккаунта Google. Ответ приходит в window.nativeGoogle: токен или пустая строка. */
        @JavascriptInterface
        public void google(String clientId) { runOnUiThread(() -> signIn(clientId)); }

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
    }

    private void signIn(String clientId) {
        try {
            GetCredentialRequest q = new GetCredentialRequest.Builder()
                    .addCredentialOption(new GetSignInWithGoogleOption.Builder(clientId).build()).build();
            CredentialManager.create(this).getCredentialAsync(this, q, new CancellationSignal(), this::runOnUiThread,
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse r) {
                            Credential c = r.getCredential();
                            String token = "";
                            try { token = GoogleIdTokenCredential.createFrom(c.getData()).getIdToken(); } catch (RuntimeException ignored) { }
                            answer(token);
                        }

                        @Override
                        public void onError(GetCredentialException e) { answer(""); }
                    });
        } catch (RuntimeException e) { answer(""); }
    }

    private void answer(String token) {
        web.evaluateJavascript("window.nativeGoogle&&window.nativeGoogle(" + JSONObject.quote(token) + ")", null);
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
    protected void onResume() { super.onResume(); web.onResume(); }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
