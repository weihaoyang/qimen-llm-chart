package com.singseq.zhiji;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.LayerDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * 知几 Android 客户端主容器。
 * 承载 https://qmdj.singseq.com/paipan，支持 SingSeq 统一登录态持久化、
 * 支付宝等外部协议唤起、出生档案文件导入、盘面资料本地导出下载及离线重连页。
 */
public class MainActivity extends Activity {
    private static final String ENTRY_URL = "https://qmdj.singseq.com/paipan?source=android-app";
    private static final int FILE_CHOOSER_REQUEST_CODE = 2048;

    private static final Set<String> IN_APP_HOSTS = new HashSet<>(Arrays.asList(
            "qmdj.singseq.com",
            "platform.singseq.com",
            "auth.singseq.com",
            "shengtian.singseq.com",
            "singseq.com",
            "www.singseq.com"
    ));

    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPressMs = 0L;
    private String lastRequestedUrl = ENTRY_URL;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        configureSystemBars();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#151C27"));
        root.setFitsSystemWindows(true);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#EAE3D5"));
        FrameLayout.LayoutParams webParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        );
        root.addView(webView, webParams);

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setProgress(0);
        ColorDrawable bg = new ColorDrawable(Color.TRANSPARENT);
        ClipDrawable fg = new ClipDrawable(
                new ColorDrawable(Color.parseColor("#D4A23C")),
                Gravity.START,
                ClipDrawable.HORIZONTAL
        );
        LayerDrawable progressDrawable = new LayerDrawable(new android.graphics.drawable.Drawable[]{bg, fg});
        progressDrawable.setId(0, android.R.id.background);
        progressDrawable.setId(1, android.R.id.progress);
        progressBar.setProgressDrawable(progressDrawable);
        int barHeightPx = Math.round(2.5f * getResources().getDisplayMetrics().density);
        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                Math.max(4, barHeightPx),
                Gravity.TOP
        );
        root.addView(progressBar, barParams);

        setContentView(root);

        configureWebView();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            String targetUrl = resolveLaunchUrl(getIntent());
            lastRequestedUrl = targetUrl;
            webView.loadUrl(targetUrl);
        }
    }

    private void configureSystemBars() {
        getWindow().setStatusBarColor(Color.parseColor("#151C27"));
        getWindow().setNavigationBarColor(Color.parseColor("#151C27"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsAppearance(
                        0,
                        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                );
            }
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUserAgentString(settings.getUserAgentString() + " ZhijiAndroid/1.0.0");

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new ZhijiAndroidBridge(), "ZhijiAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return handleUri(uri);
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                if (url != null && url.startsWith("https://")) {
                    lastRequestedUrl = url;
                }
                progressBar.setVisibility(View.VISIBLE);
                progressBar.setProgress(15);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                progressBar.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    showOfflineFallback(view);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 100) {
                    progressBar.setProgress(100);
                    progressBar.setVisibility(View.GONE);
                } else {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(Math.max(12, newProgress));
                }
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST_CODE);
                    return true;
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "未找到可用的文件选择器", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                    String url,
                    String userAgent,
                    String contentDisposition,
                    String mimeType,
                    long contentLength
            ) {
                String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
                if (url != null && url.startsWith("blob:")) {
                    bridgeBlobDownload(url, filename, mimeType);
                    return;
                }
                openExternally(Uri.parse(url));
            }
        });
    }

    private boolean handleUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (scheme == null) return false;
        String lowerScheme = scheme.toLowerCase();

        if ("http".equals(lowerScheme) || "https".equals(lowerScheme)) {
            String host = uri.getHost();
            if (host != null && IN_APP_HOSTS.contains(host.toLowerCase())) {
                String path = uri.getPath();
                if (path != null && path.toLowerCase().endsWith(".apk")) {
                    openExternally(uri);
                    return true;
                }
                return false;
            }
            openExternally(uri);
            return true;
        }

        if ("mailto".equals(lowerScheme) || "tel".equals(lowerScheme)
                || "alipays".equals(lowerScheme) || "alipay".equals(lowerScheme)
                || "weixin".equals(lowerScheme)) {
            openExternally(uri);
            return true;
        }

        return false;
    }

    private void openExternally(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "未安装可处理该链接的应用", Toast.LENGTH_SHORT).show();
        }
    }

    private void bridgeBlobDownload(String blobUrl, String filename, String mimeType) {
        String safeUrl = blobUrl.replace("\\", "\\\\").replace("'", "\\'");
        String safeName = (filename == null || filename.isEmpty() ? "知几盘面资料.txt" : filename)
                .replace("\\", "\\\\").replace("'", "\\'");
        String safeMime = (mimeType == null || mimeType.isEmpty() ? "text/plain" : mimeType)
                .replace("\\", "\\\\").replace("'", "\\'");
        String js = "(function(){"
                + "fetch('" + safeUrl + "')"
                + ".then(function(r){return r.blob();})"
                + ".then(function(b){"
                + "  var rd=new FileReader();"
                + "  rd.onloadend=function(){"
                + "    var s=String(rd.result||'');"
                + "    var i=s.indexOf(',');"
                + "    window.ZhijiAndroid.saveBase64File('" + safeName + "','" + safeMime + "',i>=0?s.slice(i+1):s);"
                + "  };"
                + "  rd.readAsDataURL(b);"
                + "}).catch(function(){});"
                + "})();";
        webView.evaluateJavascript(js, null);
    }

    private void showOfflineFallback(WebView view) {
        String html = "<!doctype html><html lang='zh-CN'><head><meta charset='utf-8'/>"
                + "<meta name='viewport' content='width=device-width,initial-scale=1'/>"
                + "<style>"
                + "body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
                + "background:#151C27;color:#FAF6EC;font-family:-apple-system,sans-serif;padding:24px;box-sizing:border-box;}"
                + ".card{max-width:320px;width:100%;padding:28px 22px;border-radius:14px;background:#1C2534;"
                + "border:1px solid rgba(212,162,60,.32);text-align:center;}"
                + ".seal{width:46px;height:46px;margin:0 auto 14px;border-radius:10px;background:#BD3C2A;"
                + "color:#FFF6E8;font:700 22px/46px serif;}"
                + "h1{margin:0 0 8px;font:700 20px/1.3 serif;color:#FCF8EF;}"
                + "p{margin:0 0 20px;font-size:13px;line-height:1.6;color:#C2BBB0;}"
                + "button{width:100%;padding:11px 16px;border:0;border-radius:8px;background:#D4A23C;"
                + "color:#151C27;font-size:14px;font-weight:700;cursor:pointer;}"
                + "</style></head><body><div class='card'>"
                + "<div class='seal'>几</div>"
                + "<h1>网络暂时不可用</h1>"
                + "<p>请检查手机网络连接后重试，盘面与云端存档将在恢复连接后自动同步。</p>"
                + "<button onclick='window.ZhijiAndroid.reload()'>重新连接</button>"
                + "</div></body></html>";
        view.loadDataWithBaseURL("https://qmdj.singseq.com/", html, "text/html", "UTF-8", null);
    }

    private String resolveLaunchUrl(Intent intent) {
        if (intent != null && intent.getData() != null) {
            Uri data = intent.getData();
            if ("https".equalsIgnoreCase(data.getScheme())
                    && "qmdj.singseq.com".equalsIgnoreCase(data.getHost())) {
                return data.toString();
            }
        }
        return ENTRY_URL;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String url = resolveLaunchUrl(intent);
        if (webView != null && !url.equals(webView.getUrl())) {
            lastRequestedUrl = url;
            webView.loadUrl(url);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST_CODE && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 2000L) {
            super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "再按一次退出知几", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }

    private final class ZhijiAndroidBridge {
        @JavascriptInterface
        public void reload() {
            runOnUiThread(() -> {
                if (webView != null) {
                    webView.loadUrl(lastRequestedUrl != null ? lastRequestedUrl : ENTRY_URL);
                }
            });
        }

        @JavascriptInterface
        public void saveBase64File(String fileName, String mimeType, String base64Payload) {
            try {
                byte[] bytes = Base64.decode(base64Payload, Base64.DEFAULT);
                String safeName = fileName.replaceAll("[\\\\/:*?\"<>|]", "_");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Zhiji");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                            if (out != null) out.write(bytes);
                        }
                    }
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir != null) {
                        if (!dir.exists()) dir.mkdirs();
                        try (FileOutputStream out = new FileOutputStream(new File(dir, safeName))) {
                            out.write(bytes);
                        }
                    }
                }
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "已保存：" + safeName,
                        Toast.LENGTH_SHORT
                ).show());
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "保存文件失败，请稍后重试",
                        Toast.LENGTH_SHORT
                ).show());
            }
        }
    }
}
