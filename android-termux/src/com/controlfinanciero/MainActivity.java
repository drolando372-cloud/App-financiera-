package com.controlfinanciero.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {

    private static final int REQ_CREATE_BACKUP = 1001;
    private static final int REQ_OPEN_BACKUP = 1002;
    private static final String VIRTUAL_HOST = "appassets.androidplatform.net";

    private WebView webView;
    private String pendingBackupContent = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (url != null && VIRTUAL_HOST.equals(url.getHost())) {
                    String path = url.getPath();
                    if (path == null || path.equals("/") || path.isEmpty()) {
                        path = "/index.html";
                    }
                    String assetPath = path.startsWith("/") ? path.substring(1) : path;
                    try {
                        InputStream is = getAssets().open(assetPath);
                        return new WebResourceResponse(guessMimeType(assetPath), "UTF-8", is);
                    } catch (Exception e) {
                        return null;
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }
        });

        webView.loadUrl("https://" + VIRTUAL_HOST + "/index.html");
    }

    private String guessMimeType(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
        if (path.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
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
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (resultCode != RESULT_OK || data == null || data.getData() == null) {
            if (requestCode == REQ_OPEN_BACKUP) {
                notifyJsResult(false, "Restauración cancelada por el usuario.");
            }
            return;
        }

        Uri uri = data.getData();
        if (requestCode == REQ_CREATE_BACKUP && pendingBackupContent != null) {
            try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                if (os != null) {
                    os.write(pendingBackupContent.getBytes(StandardCharsets.UTF_8));
                    os.flush();
                    notifyJsResult(true, "Respaldo guardado en el almacenamiento del dispositivo.");
                } else {
                    notifyJsResult(false, "No se pudo abrir el destino para guardar.");
                }
            } catch (Exception e) {
                notifyJsResult(false, "Error guardando respaldo: " + e.getMessage());
            } finally {
                pendingBackupContent = null;
            }
        } else if (requestCode == REQ_OPEN_BACKUP) {
            try (InputStream is = getContentResolver().openInputStream(uri)) {
                if (is == null) {
                    notifyJsResult(false, "No se pudo leer el archivo seleccionado.");
                    return;
                }
                BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line).append('\n');
                }
                final String content = sb.toString();
                runOnUiThread(() -> {
                    if (webView != null) {
                        String escaped = org.json.JSONObject.quote(content);
                        webView.evaluateJavascript(
                            "if(window.__onAndroidBackupLoaded){window.__onAndroidBackupLoaded(" + escaped + ");}",
                            null
                        );
                    }
                });
            } catch (Exception e) {
                notifyJsResult(false, "Error leyendo archivo: " + e.getMessage());
            }
        }
    }

    private void notifyJsResult(boolean ok, String msg) {
        runOnUiThread(() -> {
            if (webView != null) {
                String escaped = org.json.JSONObject.quote(msg);
                webView.evaluateJavascript(
                    "if(window.__onAndroidBackupResult){window.__onAndroidBackupResult(" + ok + "," + escaped + ");}",
                    null
                );
            }
        });
    }

    public class AndroidBridge {
        @JavascriptInterface
        public boolean isAndroidWebView() {
            return true;
        }

        @JavascriptInterface
        public void exportBackup(String filename, String content) {
            pendingBackupContent = content;
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/json");
            intent.putExtra(Intent.EXTRA_TITLE, filename);
            startActivityForResult(intent, REQ_CREATE_BACKUP);
        }

        @JavascriptInterface
        public void requestImportBackup() {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/json");
            startActivityForResult(intent, REQ_OPEN_BACKUP);
        }
    }
}
