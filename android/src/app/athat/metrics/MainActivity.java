package app.athat.metrics;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintJob;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://metrics.athat.app";
    private static final String HOME = ORIGIN + "/";
    private static final int PICK = 31, SAVE_CSV = 32, CSV_MAX = 2 * 1024 * 1024;
    private WebView web;
    private ValueCallback<Uri[]> upload;
    private WebMessagePort port;
    private byte[] pendingCsv;
    private PrintJob printJob;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String bridge;
    private int navigation;

    static boolean trusted(Uri u) {
        return u != null && "https".equals(u.getScheme()) &&
            ("metrics.athat.app".equals(u.getEncodedAuthority()) ||
             "metrics.athat.app:443".equals(u.getEncodedAuthority()));
    }
    private boolean workspace(String url) {
        Uri u = Uri.parse(url == null ? "" : url);
        return trusted(u) && "/".equals(u.getPath());
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try (InputStream in = getAssets().open("bridge.js")) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            for (int n; (n = in.read(buf)) != -1;) bytes.write(buf, 0, n);
            bridge = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        } catch (IOException ignored) { }
        web = new WebView(this);
        setContentView(web);
        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setSafeBrowsingEnabled(true);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {
                return !r.isForMainFrame() || !trusted(r.getUrl());
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                navigation++;
                closePort();
                if (!trusted(Uri.parse(url))) view.stopLoading();
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!trusted(Uri.parse(url))) return;
                CookieManager.getInstance().flush();
                if (workspace(url)) installBridge(view);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                view.post(() -> {
                    if (isFinishing() || isDestroyed()) return;
                    new AlertDialog.Builder(MainActivity.this).setTitle("تعذّر فتح مرصد الذات")
                        .setMessage("تأكد من اتصال الإنترنت وحاول مرة أخرى.")
                        .setPositiveButton("إعادة المحاولة", (d,w) -> view.loadUrl(HOME))
                        .setNegativeButton("إغلاق", null).show();
                });
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean gesture, Message result) { return false; }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (!workspace(view.getUrl())) { result.onReceiveValue(null); return true; }
                if (upload != null) upload.onReceiveValue(null);
                upload = result;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(picker, PICK); }
                catch (ActivityNotFoundException e) { upload.onReceiveValue(null); upload = null; notice("تعذّر فتح تطبيق الملفات."); }
                return true;
            }
        });
        web.loadUrl(HOME);
    }
    private void installBridge(WebView view) {
        if (bridge == null || port != null) return;
        int generation = navigation;
        view.evaluateJavascript(bridge, ack -> {
            if (isDestroyed() || !"true".equals(ack) || generation != navigation || !workspace(view.getUrl())) return;
            WebMessagePort[] channel = view.createWebMessageChannel();
            port = channel[0];
            port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override public void onMessage(WebMessagePort sender, WebMessage message) {
                    if (sender != port || generation != navigation || !workspace(view.getUrl())) return;
                    String data = message.getData();
                    if (data == null) return;
                    if ("print".equals(data)) printReport();
                    else if ("csv-too-big".equals(data)) notice("الملخص أكبر من حد التصدير في التطبيق.");
                    else if ("csv-error".equals(data)) notice("تعذّرت قراءة الملخص.");
                    else if (data.startsWith("csv:") && data.length() <= 4 * ((CSV_MAX + 2) / 3) + 4) {
                        try { saveCsv(Base64.decode(data.substring(4), Base64.DEFAULT)); }
                        catch (IllegalArgumentException ignored) { notice("تعذّر قراءة ملف التصدير."); }
                    }
                }
            });
            view.postWebMessage(new WebMessage("athat-native-v1", new WebMessagePort[]{channel[1]}), Uri.parse(ORIGIN));
        });
    }
    private void closePort() {
        if (port != null) { try { port.close(); } catch (IllegalStateException ignored) { } port = null; }
    }
    private void printReport() {
        if (printJob != null && (printJob.isQueued() || printJob.isStarted() || printJob.isBlocked())) return;
        PrintManager pm = getSystemService(PrintManager.class);
        if (pm == null) { notice("الطباعة غير متاحة على هذا الجهاز."); return; }
        try {
            String title = "تقرير مرصد الذات";
            printJob = pm.print(title, web.createPrintDocumentAdapter(title),
                new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
        } catch (RuntimeException e) { notice("تعذّر فتح نافذة الطباعة."); }
    }
    private void saveCsv(byte[] data) {
        if (data.length == 0 || data.length > CSV_MAX || pendingCsv != null) return;
        pendingCsv = data;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("text/csv").putExtra(Intent.EXTRA_TITLE, "athat-metrics-summary.csv");
        try { startActivityForResult(save, SAVE_CSV); }
        catch (ActivityNotFoundException e) { pendingCsv = null; notice("تعذّر فتح نافذة حفظ الملف."); }
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (request == PICK && upload != null) {
            ValueCallback<Uri[]> cb = upload; upload = null;
            cb.onReceiveValue(uri == null ? null : new Uri[]{uri});
        }
        if (request == SAVE_CSV) {
            byte[] bytes = pendingCsv; pendingCsv = null;
            if (uri == null || bytes == null) return;
            Uri destination = uri;
            io.execute(() -> {
                boolean ok = false;
                try (OutputStream out = getContentResolver().openOutputStream(destination, "wt")) {
                    if (out == null) throw new IOException();
                    out.write(bytes); out.flush(); ok = true;
                } catch (IOException | SecurityException ignored) { }
                String status = ok ? "حُفظ ملف CSV." : "تعذّر حفظ الملف.";
                runOnUiThread(() -> notice(status));
            });
        }
    }
    private void notice(String text) { if (!isDestroyed()) Toast.makeText(this, text, Toast.LENGTH_SHORT).show(); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() {
        closePort();
        if (upload != null) upload.onReceiveValue(null);
        io.shutdown();
        ((android.view.ViewGroup)web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
