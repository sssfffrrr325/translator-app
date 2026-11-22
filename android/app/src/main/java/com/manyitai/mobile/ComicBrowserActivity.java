package com.manyitai.mobile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

public class ComicBrowserActivity extends Activity {
    private static final String TAG = "ManyitaiBrowser";
    private static final String DESKTOP_USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    private WebView webView;
    private EditText address;
    private ProgressBar progress;
    private String currentUrl;
    private Button scanButton;
    private final Handler scanHandler = new Handler(Looper.getMainLooper());
    private Runnable scanPollRunnable;
    private int scanPollAttempts;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        currentUrl = getIntent().getStringExtra("url");
        if (currentUrl == null || currentUrl.trim().isEmpty()) {
            currentUrl = "https://www.pixiv.net/";
        }
        setContentView(createContentView());
        configureWebView();
        webView.loadUrl(currentUrl);
    }

    private View createContentView() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(248, 246, 242));

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        int statusBarHeight =
            getResources().getIdentifier("status_bar_height", "dimen", "android");
        int topInset = statusBarHeight > 0
            ? getResources().getDimensionPixelSize(statusBarHeight)
            : dp(24);
        toolbar.setPadding(dp(6), topInset + dp(6), dp(6), dp(6));
        toolbar.setBackgroundColor(Color.rgb(248, 246, 242));

        Button close = toolbarButton("关闭");
        close.setOnClickListener(view -> finish());
        toolbar.addView(close, new LinearLayout.LayoutParams(dp(58), dp(44)));

        address = new EditText(this);
        address.setSingleLine(true);
        address.setTextColor(Color.rgb(23, 32, 42));
        address.setTextSize(12);
        address.setHint("输入网址");
        address.setText(currentUrl);
        address.setBackgroundColor(Color.rgb(239, 237, 233));
        LinearLayout.LayoutParams addressParams =
            new LinearLayout.LayoutParams(0, dp(44), 1f);
        addressParams.setMargins(dp(6), 0, dp(6), 0);
        toolbar.addView(address, addressParams);

        Button go = toolbarButton("打开");
        go.setOnClickListener(view -> {
            String target = address.getText().toString().trim();
            if (!target.startsWith("http://") && !target.startsWith("https://")) {
                target = "https://" + target;
            }
            webView.loadUrl(target);
        });
        toolbar.addView(go, new LinearLayout.LayoutParams(dp(58), dp(44)));

        Button reload = toolbarButton("刷新");
        reload.setOnClickListener(view -> webView.reload());
        toolbar.addView(reload, new LinearLayout.LayoutParams(dp(58), dp(44)));

        root.addView(toolbar);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        root.addView(progress, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            dp(3)
        ));

        FrameLayout webContainer = new FrameLayout(this);
        webView = new WebView(this);
        webContainer.addView(webView, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        root.addView(webContainer, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            0,
            1f
        ));

        LinearLayout scanBar = new LinearLayout(this);
        scanBar.setPadding(dp(10), dp(8), dp(10), dp(10));
        scanBar.setBackgroundColor(Color.rgb(248, 246, 242));

        TextView hint = new TextView(this);
        hint.setText("登录后打开作品详情页，再扫描全部漫画图片");
        hint.setTextColor(Color.rgb(102, 113, 126));
        hint.setTextSize(11);
        scanBar.addView(hint, new LinearLayout.LayoutParams(0, dp(48), 1f));

        scanButton = toolbarButton("扫描并返回");
        scanButton.setTextColor(Color.WHITE);
        scanButton.setBackgroundColor(Color.rgb(23, 32, 42));
        scanButton.setOnClickListener(view -> scanAndFinish());
        scanBar.addView(scanButton, new LinearLayout.LayoutParams(dp(118), dp(46)));
        root.addView(scanBar);

        return root;
    }

    private Button toolbarButton(String label) {
        Button button = new Button(this);
        button.setText(label);
        button.setTextSize(11);
        button.setAllCaps(false);
        button.setTextColor(Color.rgb(23, 32, 42));
        return button;
    }

    @SuppressWarnings("deprecation")
    private void configureWebView() {
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUserAgentString(DESKTOP_USER_AGENT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                currentUrl = url;
                address.setText(url);
                CookieManager.getInstance().flush();
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progress.setProgress(newProgress);
                progress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
            }
        });
    }

    private void scanAndFinish() {
        if (scanButton == null || !scanButton.isEnabled()) return;
        stopScanPolling();
        scanButton.setEnabled(false);
        scanButton.setText("扫描中…");
        scanPollAttempts = 0;
        Log.d(TAG, "Starting asynchronous page scan");
        webView.evaluateJavascript(START_SCAN_JAVASCRIPT, value ->
            Log.d(TAG, "Scan starter returned: " + value)
        );
        scanPollRunnable = new Runnable() {
            @Override
            public void run() {
                if (scanPollAttempts >= 225) {
                    failScan("扫描超时，请检查网页是否仍在加载");
                    return;
                }
                scanPollAttempts += 1;
                webView.evaluateJavascript(
                    SCAN_STATE_JAVASCRIPT,
                    ComicBrowserActivity.this::handleScanState
                );
                scanHandler.postDelayed(this, 200);
            }
        };
        scanHandler.postDelayed(scanPollRunnable, 200);
    }

    private void handleScanState(String value) {
        try {
            Object decoded = new JSONTokener(value).nextValue();
            if (!(decoded instanceof String)) return;
            String serialized = (String) decoded;
            if (serialized == null || serialized.equals("null")) return;
            JSONObject state = new JSONObject(serialized);
            String status = state.optString("status");
            if ("error".equals(status)) {
                failScan(state.optString("message", "网页扫描脚本失败"));
                return;
            }
            if (!"done".equals(status)) return;
            stopScanPolling();
            JSONArray candidates = state.optJSONArray("candidates");
            if (candidates == null || candidates.length() == 0) {
                resetScanButton();
                Toast.makeText(
                    this,
                    "当前页面没有扫描到漫画图片，请确认已打开作品正文",
                    Toast.LENGTH_LONG
                ).show();
                return;
            }
            JSONObject result = new JSONObject();
            result.put(
                "pageUrl",
                state.optString("pageUrl", currentUrl)
            );
            result.put(
                "pageTitle",
                state.optString("pageTitle", webView.getTitle())
            );
            result.put(
                "tags",
                state.optJSONArray("tags") != null
                    ? state.optJSONArray("tags")
                    : new JSONArray()
            );
            result.put("candidates", candidates);
            Intent intent = new Intent();
            intent.putExtra("scanResult", result.toString());
            setResult(RESULT_OK, intent);
            Log.d(TAG, "Page scan completed with " + candidates.length() + " candidates");
            finish();
        } catch (Exception error) {
            Log.e(TAG, "Unable to read scan state", error);
            failScan("扫描结果解析失败：" + error.getMessage());
        }
    }

    private void failScan(String message) {
        stopScanPolling();
        resetScanButton();
        Log.e(TAG, message);
        Toast.makeText(this, "扫描失败：" + message, Toast.LENGTH_LONG).show();
    }

    private void resetScanButton() {
        if (scanButton != null) {
            scanButton.setEnabled(true);
            scanButton.setText("扫描并返回");
        }
    }

    private void stopScanPolling() {
        if (scanPollRunnable != null) {
            scanHandler.removeCallbacks(scanPollRunnable);
            scanPollRunnable = null;
        }
    }

    @Override
    protected void onDestroy() {
        stopScanPolling();
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private static final String SCAN_STATE_JAVASCRIPT =
        "JSON.stringify(window.__manyitaiScanState || null)";

    private static final String START_SCAN_JAVASCRIPT =
        "window.__manyitaiScanState = { status: 'running' };" +
        "(async () => {" +
        "  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));" +
        "  const artwork = location.pathname.match(/\\/artworks\\/(\\d+)/);" +
        "  const tags = new Set();" +
        "  if (artwork) {" +
        "    try {" +
        "      const [response, infoResponse] = await Promise.all([" +
        "        fetch('/ajax/illust/' + artwork[1] + '/pages?lang=zh', { credentials: 'include' })," +
        "        fetch('/ajax/illust/' + artwork[1], { credentials: 'include' })" +
        "      ]);" +
        "      if (infoResponse.ok) {" +
        "        const info = await infoResponse.json();" +
        "        const sourceTags = info && info.body && info.body.tags && info.body.tags.tags;" +
        "        if (Array.isArray(sourceTags)) {" +
        "          sourceTags.forEach((item) => {" +
        "            if (item && item.tag) tags.add(String(item.tag));" +
        "          });" +
        "        }" +
        "      }" +
        "      if (response.ok) {" +
        "        const data = await response.json();" +
        "        if (Array.isArray(data.body) && data.body.length) {" +
        "          const candidates = data.body.map((page, index) => ({" +
        "            id: 'pixiv-' + artwork[1] + '-p' + index," +
        "            url: page.urls.regular || page.urls.original," +
        "            width: Number(page.width) || 0," +
        "            height: Number(page.height) || 0," +
        "            y: index * 100000," +
        "            pageIndex: index," +
        "            subjectId: artwork[1]," +
        "            title: document.title" +
        "          })).filter((item) => item.url && item.width >= 320 && item.height >= 320);" +
        "          return { candidates, tags: Array.from(tags) };" +
        "        }" +
        "      }" +
        "    } catch (_) {}" +
        "  }" +
        "  const found = new Map();" +
        "  const collect = () => {" +
        "    for (const image of document.images) {" +
        "      if (!image.complete || image.naturalWidth < 320 || image.naturalHeight < 320) continue;" +
        "      const ratio = Math.max(image.naturalWidth, image.naturalHeight) / Math.min(image.naturalWidth, image.naturalHeight);" +
        "      if (ratio < 1.18) continue;" +
        "      const rect = image.getBoundingClientRect();" +
        "      const url = image.currentSrc || image.src;" +
        "      const pageMatch = url.match(/_p(\\d+)(?:_|\\.)/i);" +
        "      const artworkMatch = url.match(/\\/(\\d+)_p\\d+(?:_|\\.)/i);" +
        "      const pageIndex = pageMatch ? Number(pageMatch[1]) : undefined;" +
        "      const subjectId = artworkMatch ? artworkMatch[1] : undefined;" +
        "      const key = subjectId && pageIndex !== undefined ? subjectId + ':p' + pageIndex : url;" +
        "      if (!found.has(key)) found.set(key, {" +
        "        id: subjectId && pageIndex !== undefined ? 'pixiv-' + subjectId + '-p' + pageIndex : 'page-' + found.size," +
        "        url, width: image.naturalWidth, height: image.naturalHeight," +
        "        y: rect.top + window.scrollY, pageIndex, subjectId, title: document.title" +
        "      });" +
        "    }" +
        "  };" +
        "  const originalY = window.scrollY;" +
        "  const step = Math.max(300, Math.floor(window.innerHeight * 0.72));" +
        "  let stepIndex = 0;" +
        "  for (let y = 0; stepIndex < 120 && y <= document.documentElement.scrollHeight; y += step, stepIndex += 1) {" +
        "    window.scrollTo(0, y);" +
        "    await wait(180);" +
        "    collect();" +
        "  }" +
        "  window.scrollTo(0, originalY);" +
        "  collect();" +
        "  const candidates = Array.from(found.values()).sort((left, right) =>" +
        "    left.subjectId && left.subjectId === right.subjectId && left.pageIndex !== undefined && right.pageIndex !== undefined" +
        "      ? left.pageIndex - right.pageIndex" +
        "      : left.y - right.y" +
        "  );" +
        "  return { candidates, tags: Array.from(tags) };" +
        "})().then((result) => {" +
        "  window.__manyitaiScanState = {" +
        "    status: 'done'," +
        "    pageUrl: location.href," +
        "    pageTitle: document.title," +
        "    tags: result.tags," +
        "    candidates: result.candidates" +
        "  };" +
        "}).catch((error) => {" +
        "  window.__manyitaiScanState = {" +
        "    status: 'error'," +
        "    message: String(error && error.message ? error.message : error)" +
        "  };" +
        "});";
}
