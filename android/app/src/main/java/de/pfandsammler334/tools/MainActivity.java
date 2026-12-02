package de.pfandsammler334.tools;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.ViewGroup;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String APP_BASE = "https://" + APP_HOST;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private WebView webView;
    private AndroidUpdateChecker updateChecker;
    private boolean updateCheckScheduled;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        updateChecker = new AndroidUpdateChecker(this);
        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(webView);

        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMediaPlaybackRequiresUserGesture(true);

        webView.addJavascriptInterface(new AndroidBridge(), "PS334Android");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (APP_HOST.equalsIgnoreCase(uri.getHost())
                        && "https".equalsIgnoreCase(uri.getScheme())) {
                    if (uri.getPath() == null || "/".equals(uri.getPath())) {
                        view.loadUrl(APP_BASE + "/index.html");
                        return true;
                    }
                    return false;
                }
                openExternal(uri.toString());
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                installNativeDownloadHooks(view);
                if (!updateCheckScheduled) {
                    updateCheckScheduled = true;
                    mainHandler.postDelayed(() -> {
                        if (updateChecker != null) updateChecker.checkForUpdatesAtStartup();
                    }, 5000);
                }
            }

            @Override
            public void onReceivedError(
                    WebView view,
                    WebResourceRequest request,
                    WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request.isForMainFrame()) {
                    showToast("Diese Seite konnte nicht geöffnet werden.");
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(
                    WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                WebView popup = new WebView(MainActivity.this);
                popup.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView child, WebResourceRequest request) {
                        openExternal(request.getUrl().toString());
                        child.destroy();
                        return true;
                    }

                    @Override
                    public void onPageStarted(WebView child, String url, android.graphics.Bitmap icon) {
                        if (url != null && !url.equals("about:blank")) {
                            openExternal(url);
                            child.stopLoading();
                            child.destroy();
                        }
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popup);
                resultMsg.sendToTarget();
                return true;
            }
        });

        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) ->
                downloadUrl(url, contentDisposition, mimeType));

        webView.loadUrl(APP_BASE + "/index.html");
    }

    private void installNativeDownloadHooks(WebView view) {
        String script =
                "(function(){"
                + "if(window.__ps334AndroidHooks)return;window.__ps334AndroidHooks=true;"
                + "var originalOpen=window.open;"
                + "window.open=function(url){if(url&&window.PS334Android){window.PS334Android.openExternal(String(url));return null;}return originalOpen.apply(this,arguments);};"
                + "document.addEventListener('click',function(event){"
                + "var link=event.target&&event.target.closest?event.target.closest('a[download]'):null;"
                + "if(!link)return;var href=link.href||'';"
                + "if(!href.startsWith('blob:')&&!href.startsWith('data:'))return;"
                + "event.preventDefault();event.stopPropagation();"
                + "fetch(href).then(function(response){return response.blob();}).then(function(blob){"
                + "var reader=new FileReader();reader.onload=function(){window.PS334Android.saveDataUrl(link.download||'download',reader.result);};reader.readAsDataURL(blob);"
                + "}).catch(function(){window.PS334Android.downloadFailed();});"
                + "},true);"
                + "var originalFetch=window.fetch.bind(window);"
                + "window.fetch=function(input,init){"
                + "var raw=typeof input==='string'?input:(input&&input.url)||'';"
                + "var method=String((init&&init.method)||(input&&input.method)||'GET').toUpperCase();"
                + "var path=raw.split('?')[0];"
                + "if(method==='POST'&&/^\\/api\\/(feedback|contact)\\.php$/.test(path)&&window.PS334Android){"
                + "try{var result=JSON.parse(window.PS334Android.postJson(path,(init&&init.body)||''));"
                + "return Promise.resolve(new Response(result.body,{status:result.status,headers:{'Content-Type':'application/json'}}));}"
                + "catch(error){return Promise.reject(error);}}"
                + "return originalFetch(input,init);"
                + "};"
                + "})();";
        view.evaluateJavascript(script, null);
    }

    private void downloadUrl(String url, String contentDisposition, String mimeType) {
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
            showToast("Dieser Download-Typ wird nicht unterstützt.");
            return;
        }
        try {
            android.app.DownloadManager.Request request =
                    new android.app.DownloadManager.Request(Uri.parse(url));
            request.setTitle("PS334 Tools Download");
            request.setDescription("Datei wird heruntergeladen");
            request.setNotificationVisibility(
                    android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS,
                    android.webkit.URLUtil.guessFileName(url, contentDisposition, mimeType));
            android.app.DownloadManager manager =
                    (android.app.DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            manager.enqueue(request);
            showToast("Download gestartet.");
        } catch (Exception exception) {
            showToast("Download konnte nicht gestartet werden.");
        }
    }

    private void saveDataUrl(String requestedName, String dataUrl) {
        try {
            if (dataUrl == null || dataUrl.length() > 35_000_000) {
                throw new IllegalArgumentException("Datei ist zu groß.");
            }
            int comma = dataUrl.indexOf(',');
            if (comma < 0) throw new IllegalArgumentException("Ungültige Datei.");

            String header = dataUrl.substring(0, comma);
            String mime = "application/octet-stream";
            int colon = header.indexOf(':');
            int semicolon = header.indexOf(';');
            if (colon >= 0 && semicolon > colon) mime = header.substring(colon + 1, semicolon);

            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            String name = safeFileName(requestedName);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                values.put(MediaStore.Downloads.MIME_TYPE, mime);
                values.put(MediaStore.Downloads.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/PS334 Tools");
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                Uri item = getContentResolver().insert(collection, values);
                if (item == null) throw new IllegalStateException("Speichern fehlgeschlagen.");
                try (OutputStream output = getContentResolver().openOutputStream(item)) {
                    if (output == null) throw new IllegalStateException("Speichern fehlgeschlagen.");
                    output.write(bytes);
                }
                ContentValues complete = new ContentValues();
                complete.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(item, complete, null, null);
            } else {
                File directory = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (directory == null) throw new IllegalStateException("Speicher nicht verfügbar.");
                if (!directory.exists() && !directory.mkdirs()) {
                    throw new IllegalStateException("Speicher nicht verfügbar.");
                }
                try (FileOutputStream output = new FileOutputStream(new File(directory, name))) {
                    output.write(bytes);
                }
            }
            showToast("Datei in Downloads/PS334 Tools gespeichert.");
        } catch (Exception exception) {
            showToast("Datei konnte nicht gespeichert werden.");
        }
    }

    private String postJson(String path, String json) {
        HttpURLConnection connection = null;
        try {
            if (!"/api/feedback.php".equals(path) && !"/api/contact.php".equals(path)) {
                return new JSONObject().put("status", 404)
                        .put("body", "{\"ok\":false,\"error\":\"Not found.\"}").toString();
            }
            URL url = new URL("https://pfandsammler334.de" + path);
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(12000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            connection.setRequestProperty("Accept", "application/json");
            byte[] body = (json == null ? "" : json).getBytes(java.nio.charset.StandardCharsets.UTF_8);
            try (OutputStream output = connection.getOutputStream()) {
                output.write(body);
            }

            int status = connection.getResponseCode();
            InputStream stream = status >= 400
                    ? connection.getErrorStream()
                    : connection.getInputStream();
            String response = "{}";
            if (stream != null) {
                try (InputStream input = stream;
                     java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream()) {
                    byte[] buffer = new byte[4096];
                    int count;
                    while ((count = input.read(buffer)) != -1) bytes.write(buffer, 0, count);
                    response = bytes.toString("UTF-8");
                }
            }
            return new JSONObject().put("status", status).put("body", response).toString();
        } catch (Exception exception) {
            try {
                return new JSONObject().put("status", 503)
                        .put("body", "{\"ok\":false,\"error\":\"Keine Verbindung zum Server.\"}")
                        .toString();
            } catch (Exception ignored) {
                return "{\"status\":503,\"body\":\"{}\"}";
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String safeFileName(String requestedName) {
        String name = requestedName == null ? "PS334-Download" : requestedName;
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (name.isEmpty() || ".".equals(name) || "..".equals(name)) name = "PS334-Download";
        return name.length() > 160 ? name.substring(0, 160) : name;
    }

    private void openExternal(String rawUrl) {
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            if (scheme == null) return;
            scheme = scheme.toLowerCase(Locale.ROOT);
            if (!scheme.equals("https") && !scheme.equals("http")
                    && !scheme.equals("mailto") && !scheme.equals("tel")) {
                return;
            }
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            showToast("Kein passendes Programm zum Öffnen gefunden.");
        }
    }

    private void showToast(String message) {
        runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_SHORT).show());
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (updateChecker != null) {
            updateChecker.close();
            updateChecker = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface("PS334Android");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private class AndroidBridge {
        @JavascriptInterface
        public void openExternal(String url) {
            runOnUiThread(() -> MainActivity.this.openExternal(url));
        }

        @JavascriptInterface
        public void saveDataUrl(String name, String dataUrl) {
            runOnUiThread(() -> MainActivity.this.saveDataUrl(name, dataUrl));
        }

        @JavascriptInterface
        public void downloadFailed() {
            showToast("Datei konnte nicht gespeichert werden.");
        }

        @JavascriptInterface
        public String postJson(String path, String json) {
            return MainActivity.this.postJson(path, json);
        }
    }
}
