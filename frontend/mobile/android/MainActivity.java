package app.locken.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import android.util.Base64;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final int AUDIO = 10, PICK = 11, SAVE = 12;
    private WebMessagePort exportPort;
    private String pendingExport;
    private WebView web;
    private String origin;
    private PermissionRequest mic;
    private ValueCallback<Uri[]> picker;
    private boolean visible;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        origin = getString(R.string.origin);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.slate));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        WebSettings options = web.getSettings();
        options.setJavaScriptEnabled(true);
        options.setDomStorageEnabled(true);
        options.setAllowFileAccess(false);
        options.setAllowContentAccess(false);
        options.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new Content());
        web.setWebChromeClient(new Controls());
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        web.loadUrl(origin + "/");
    }

    private boolean trusted(Uri url) {
        return url != null && "https".equals(url.getScheme()) && origin.equals("https://" + url.getEncodedAuthority());
    }
    private boolean onAppPage() {
        return visible && web.getUrl() != null && trusted(Uri.parse(web.getUrl()));
    }

    // Keep the public app origin for authentication and the API's origin checks.
    // Only packaged files can answer requests for this host, even while online.
    private final class Content extends WebViewClient {
        @Override public void onPageFinished(WebView view, String url) {
            if (exportPort != null || !trusted(Uri.parse(url))) return;
            WebMessagePort[] channel = view.createWebMessageChannel();
            exportPort = channel[0];
            exportPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                @Override public void onMessage(WebMessagePort port, WebMessage message) {
                    chooseDestination(message.getData());
                }
            });
            view.postWebMessage(new WebMessage("locken-export-ready", new WebMessagePort[]{channel[1]}), Uri.parse(origin));
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
            Uri url = req.getUrl();
            if (!trusted(url)) return null;
            String path = url.getEncodedPath();
            if ("/".equals(path)) path = "/index.html";
            if ("GET".equals(req.getMethod()) && path != null && !path.contains("..")
                    && path.matches("/(index\\.html|manifest\\.webmanifest|locken[\\w.-]+|(?:assets|backgrounds|fonts)/[\\w./-]+)")) {
                String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(path));
                if (path.endsWith(".js")) type = "application/javascript";
                if (path.endsWith(".css")) type = "text/css";
                if (path.endsWith(".webmanifest")) type = "application/manifest+json";
                if (path.endsWith(".ttf")) type = "font/ttf";
                try {
                    return new WebResourceResponse(type == null ? "application/octet-stream" : type, null,
                            200, "OK", Collections.singletonMap("Cache-Control", "no-store"), getAssets().open(path.substring(1)));
                } catch (IOException ignored) { }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
            Uri url = req.getUrl();
            if (!req.isForMainFrame()) return !"https".equals(url.getScheme());
            if (trusted(url) && "/".equals(url.getPath())) return false;
            if ("https".equals(url.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE)); }
                catch (ActivityNotFoundException ignored) { }
            }
            return true;
        }
    }

    private final class Controls extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest req) {
            String[] resources = req.getResources();
            if (!onAppPage() || !trusted(req.getOrigin()) || mic != null || resources.length != 1
                    || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0])) {
                req.deny();
            } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                req.grant(resources);
            } else {
                mic = req;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, AUDIO);
            }
        }
        @Override public void onPermissionRequestCanceled(PermissionRequest req) {
            if (mic == req) mic = null;
        }
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
            if (picker != null || !onAppPage()) return false;
            picker = result;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try { startActivityForResult(intent, PICK); }
            catch (ActivityNotFoundException ignored) { picker = null; result.onReceiveValue(null); }
            return true;
        }
    }

    @Override public void onRequestPermissionsResult(int id, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(id, permissions, grants);
        if (id != AUDIO || mic == null) return;
        PermissionRequest request = mic;
        mic = null;
        // The system permission prompt itself can briefly pause the activity.
        if (grants.length == 1 && grants[0] == PackageManager.PERMISSION_GRANTED && trusted(request.getOrigin())
                && !isFinishing() && !isDestroyed()) request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else request.deny();
    }
    private void exportDone(String status) {
        pendingExport = null;
        if (exportPort != null) exportPort.postMessage(new WebMessage(status));
    }
    private void chooseDestination(String data) {
        if (pendingExport != null) return;
        int split = data == null ? -1 : data.indexOf('\n');
        if (!onAppPage() || split < 1 || split > 180 || data.length() > 22400000) {
            exportDone("error");
            return;
        }
        String name = data.substring(0, split).replace('/', '-').replace('\\', '-');
        String type;
        if (name.endsWith(".pdf")) type = "application/pdf";
        else if (name.endsWith(".md")) type = "text/markdown";
        else if (name.endsWith(".docx")) type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        else { exportDone("error"); return; }
        pendingExport = data.substring(split + 1);
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(type).putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(intent, SAVE); }
        catch (ActivityNotFoundException ignored) { exportDone("error"); }
    }
    private void writeExport(Uri uri) {
        final String content = pendingExport;
        new Thread(() -> {
            try (OutputStream output = getContentResolver().openOutputStream(uri, "w")) {
                if (output == null) throw new IOException();
                output.write(Base64.decode(content, Base64.DEFAULT));
            } catch (IOException | RuntimeException error) {
                runOnUiThread(() -> exportDone("error"));
                return;
            }
            runOnUiThread(() -> exportDone("saved"));
        }, "LockenExport").start();
    }

    @Override protected void onActivityResult(int id, int status, Intent data) {
        super.onActivityResult(id, status, data);
        if (id == SAVE && pendingExport != null) {
            Uri target = data == null ? null : data.getData();
            if (status != RESULT_OK) exportDone("cancelled");
            else if (target == null || !"content".equals(target.getScheme())) exportDone("error");
            else writeExport(target);
            return;
        }
        if (id != PICK || picker == null) return;
        Uri[] files = null;
        if (status == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                files = new Uri[data.getClipData().getItemCount()];
                for (int i=0; i<files.length; ++i) files[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) files = new Uri[]{data.getData()};
        }
        if (files != null) for (Uri file : files) {
            if (file == null || !"content".equals(file.getScheme())) { files = null; break; }
        }
        picker.onReceiveValue(files);
        picker = null;
    }
    @Override public void onBackPressed() { goBack(); }
    private void goBack() {
        web.evaluateJavascript("window.dispatchEvent(new Event('locken-back',{cancelable:true}))", unhandled -> {
            if ("false".equals(unhandled)) return;
            if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
        });
    }
    @Override protected void onResume() {
        super.onResume();
        visible = true;
        web.onResume();
    }
    @Override protected void onPause() {
        visible = false;
        web.onPause();
        super.onPause();
    }
    @Override protected void onStop() {
        web.evaluateJavascript("window.dispatchEvent(new Event('locken-background'))", null);
        super.onStop();
    }
    @Override protected void onDestroy() {
        if (exportPort != null) { exportPort.close(); exportPort = null; }
        if (mic != null) mic.deny();
        if (picker != null) picker.onReceiveValue(null);
        ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
