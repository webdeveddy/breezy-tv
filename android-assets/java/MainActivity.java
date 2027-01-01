package tv.breezy.app;

import android.Manifest;
import android.app.ActivityManager;
import android.app.PendingIntent;
import android.app.PictureInPictureParams;
import android.app.RemoteAction;
import android.app.SearchManager;
import android.app.UiModeManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.DisplayMetrics;
import android.util.Rational;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.PushbackInputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Breezy TV Universal Adaptive MainActivity (Amazon Fire TV / Android TV + Mobile / Foldables / Tablets).
 * - True Edge-to-Edge rendering with WindowInsets forwarding (systemBars, displayCutout, ime) for Android 15/16/17.
 * - Dynamic form-factor detection (TV Leanback, Low-RAM, Metered Cellular, PiP) without hardcoded phone dimensions.
 * - Native Picture-in-Picture (PiP) on Android 8+ with Play/Pause and Close RemoteActions.
 * - Audio Focus & Headphone/Bluetooth disconnect (ACTION_AUDIO_BECOMING_NOISY) auto-pause.
 * - Full Amazon Fire TV hardware remote mapping & Alexa Voice Search intent handling.
 */
public class MainActivity extends BridgeActivity {
    private static final int VOICE_SEARCH_REQUEST_CODE = 4201;
    private static final int RECORD_AUDIO_PERMISSION_REQUEST_CODE = 4202;
    private static final String ACTION_PIP_TOGGLE = "tv.breezy.app.PIP_TOGGLE";
    private static final String ACTION_PIP_CLOSE = "tv.breezy.app.PIP_CLOSE";
    private static final String NATIVE_PROXY_PATH = "/__native_proxy";
    private static final String PROXY_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 11; AFTMM) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";
    private static final long MAX_DISK_CACHE_BYTES = 25L * 1024L * 1024L; // 25 MB hard LRU disk cap
    private static final Pattern HLS_URI_ATTR_PATTERN = Pattern.compile(
        "URI=\"([^\"]+)\"",
        Pattern.CASE_INSENSITIVE
    );

    private volatile boolean isActivityInForeground = false;
    private volatile boolean isPlaybackActive = false;
    private SpeechRecognizer inAppSpeechRecognizer = null;
    private final Handler voiceHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingVoiceStartRunnable = null;
    private long inAppVoiceStartedAtMs = 0L;
    private int inAppVoiceRetryCount = 0;
    private String lastPartialVoiceText = "";
    private boolean pendingVoiceStartAfterPermission = false;
    private boolean receiversRegistered = false;
    private boolean tvWebViewConfigured = false;
    private boolean mediaWebViewConfigured = false;

    private final BroadcastReceiver mediaBroadcastReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) return;
            String action = intent.getAction();
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(action)) {
                // Only auto-pause on mobile/tablet headphone or Bluetooth disconnect (never Fire TV HDMI handshakes)
                if (!isTvDevice()) {
                    dispatchAudioInterruptToWeb("becoming_noisy");
                }
            } else if (ACTION_PIP_TOGGLE.equals(action)) {
                dispatchPipActionToWeb("toggle");
            } else if (ACTION_PIP_CLOSE.equals(action)) {
                dispatchPipActionToWeb("close");
            }
        }
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Enable generous HTTP keep-alive pooling for fast HLS segment reuse on Firestick
        System.setProperty("http.keepAlive", "true");
        System.setProperty("http.maxConnections", "16");
        if (isTvDevice()) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        }
        configureEdgeToEdge();
        attachFireRemoteBridge();
        registerMediaReceivers();
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    dispatchRemoteActionToWeb("BACK", false);
                }
            }
        );
        enforceDiskCacheCapAsync();
    }

    @Override
    public void onStart() {
        super.onStart();
        attachFireRemoteBridge();
        requestCurrentInsetsDispatch();
    }

    @Override
    public void onResume() {
        super.onResume();
        isActivityInForeground = true;
        if (
            pendingVoiceStartAfterPermission &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            pendingVoiceStartAfterPermission = false;
            startInAppSpeechRecognizerNow();
        }
    }

    @Override
    public void onPause() {
        isActivityInForeground = false;
        stopInAppSpeechRecognizer();
        super.onPause();
    }

    @Override
    public void onStop() {
        isActivityInForeground = false;
        pendingVoiceStartAfterPermission = false;
        stopInAppSpeechRecognizer();
        super.onStop();
    }

    @Override
    public void onDestroy() {
        isActivityInForeground = false;
        stopInAppSpeechRecognizer();
        unregisterMediaReceivers();
        super.onDestroy();
    }

    @Override
    public boolean onSearchRequested() {
        // Keep Alexa / Search button strictly inside Breezy TV while in the foreground.
        // Once the user exits Breezy TV, this Activity is no longer active so Fire OS Alexa works untouched.
        if (isActivityInForeground) {
            dispatchRemoteActionToWeb("VOICE_SEARCH", false);
            return true;
        }
        return false;
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        requestCurrentInsetsDispatch();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (isActivityInForeground) {
            handleInAppSearchIntent(intent);
        }
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (isPlaybackActive && !isTvDevice() && supportsPictureInPictureMode()) {
            enterPiPModeInternal();
        }
    }

    /**
     * Android 15/16/17 compliant edge-to-edge drawing behind transparent status & gesture bars,
     * forwarding live systemBars, displayCutout, and ime insets (in dp) to the WebView.
     */
    private void configureEdgeToEdge() {
        Window window = getWindow();
        if (window == null) return;
        int surfaceDark = Color.parseColor("#0B0D12");
        window.setBackgroundDrawable(new ColorDrawable(surfaceDark));
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        View decorView = window.getDecorView();
        decorView.setBackgroundColor(surfaceDark);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        ViewCompat.setOnApplyWindowInsetsListener(decorView, (v, windowInsets) -> {
            Insets safe = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() |
                WindowInsetsCompat.Type.displayCutout() |
                WindowInsetsCompat.Type.ime()
            );
            float density = Math.max(1f, getResources().getDisplayMetrics().density);
            int topDp = Math.round(safe.top / density);
            int rightDp = Math.round(safe.right / density);
            int bottomDp = Math.round(safe.bottom / density);
            int leftDp = Math.round(safe.left / density);
            dispatchWindowInsetsToWeb(topDp, rightDp, bottomDp, leftDp);
            return windowInsets;
        });
    }

    private void requestCurrentInsetsDispatch() {
        Window window = getWindow();
        if (window != null && window.getDecorView() != null) {
            ViewCompat.requestApplyInsets(window.getDecorView());
        }
    }

    private void registerMediaReceivers() {
        if (receiversRegistered) return;
        IntentFilter filter = new IntentFilter();
        filter.addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        filter.addAction(ACTION_PIP_TOGGLE);
        filter.addAction(ACTION_PIP_CLOSE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(mediaBroadcastReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(mediaBroadcastReceiver, filter);
        }
        receiversRegistered = true;
    }

    private void unregisterMediaReceivers() {
        if (!receiversRegistered) return;
        try {
            unregisterReceiver(mediaBroadcastReceiver);
        } catch (IllegalArgumentException ignored) {
            // Already unregistered
        }
        receiversRegistered = false;
    }

    private boolean isTvDevice() {
        UiModeManager uiModeManager = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        if (
            uiModeManager != null &&
            uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION
        ) {
            return true;
        }
        PackageManager pm = getPackageManager();
        if (pm != null && pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK)) {
            return true;
        }
        String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER.toLowerCase() : "";
        String model = Build.MODEL != null ? Build.MODEL.toUpperCase() : "";
        return manufacturer.contains("amazon") && model.startsWith("AFT");
    }

    private boolean isLowRamDevice() {
        ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
        return am != null && am.isLowRamDevice();
    }

    private boolean isMeteredNetwork() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        return cm != null && cm.isActiveNetworkMetered();
    }

    private boolean supportsPictureInPictureMode() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        PackageManager pm = getPackageManager();
        return pm != null && pm.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    private boolean enterPiPModeInternal() {
        if (!supportsPictureInPictureMode()) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;

        try {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }

            PendingIntent togglePending = PendingIntent.getBroadcast(
                this,
                101,
                new Intent(ACTION_PIP_TOGGLE).setPackage(getPackageName()),
                flags
            );
            PendingIntent closePending = PendingIntent.getBroadcast(
                this,
                102,
                new Intent(ACTION_PIP_CLOSE).setPackage(getPackageName()),
                flags
            );

            List<RemoteAction> actions = new ArrayList<>();
            actions.add(
                new RemoteAction(
                    Icon.createWithResource(this, android.R.drawable.ic_media_play),
                    "Play / Pause",
                    "Toggle video playback",
                    togglePending
                )
            );
            actions.add(
                new RemoteAction(
                    Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel),
                    "Close",
                    "Close video player",
                    closePending
                )
            );

            PictureInPictureParams params = new PictureInPictureParams.Builder()
                .setAspectRatio(new Rational(16, 9))
                .setActions(actions)
                .build();

            return enterPictureInPictureMode(params);
        } catch (Exception ignored) {
            return false;
        }
    }

    private void configureUniversalMediaWebView(WebView webView) {
        if (mediaWebViewConfigured || webView == null) return;
        // CRITICAL: Keep LAYER_TYPE_NONE (with android:hardwareAccelerated="true" on <application>).
        // Using LAYER_TYPE_HARDWARE forces WebView into an offscreen FBO texture, which blocks
        // MediaCodec hardware <video> surface compositing on Fire OS / Android GPUs (white screen with audio).
        webView.setLayerType(View.LAYER_TYPE_NONE, null);
        webView.setBackgroundColor(Color.parseColor("#0B0D12"));
        WebSettings ws = webView.getSettings();
        if (ws != null) {
            // Allow live TV/HLS streams to start immediately after async manifest load on Firestick remote click
            ws.setMediaPlaybackRequiresUserGesture(false);
            // Allow http:// IPTV & local HDHomeRun feeds when Capacitor serves the UI on https://localhost
            ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            ws.setCacheMode(WebSettings.LOAD_DEFAULT);
            ws.setDomStorageEnabled(true);
            ws.setDatabaseEnabled(true);
        }
        if (this.bridge != null) {
            webView.setWebChromeClient(new BreezyVideoWebChromeClient(this.bridge));
            this.bridge.setWebViewClient(new BreezyNativeProxyWebViewClient(this.bridge));
        }
        mediaWebViewConfigured = true;
    }

    private void configureTvWebViewSettings(WebView webView) {
        if (tvWebViewConfigured || webView == null || !isTvDevice()) return;
        WebSettings ws = webView.getSettings();
        if (ws != null) {
            // Fire TV / Firestick only: enable overview wide viewport & lock textZoom=100%
            // so the 1440px TV menu zooms out cleanly to 100% visibility instead of 2x zoomed 960x540.
            ws.setUseWideViewPort(true);
            ws.setLoadWithOverviewMode(true);
            ws.setTextZoom(100);
            ws.setSupportZoom(false);
            ws.setBuiltInZoomControls(false);
        }
        tvWebViewConfigured = true;
    }

    private void attachFireRemoteBridge() {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        configureUniversalMediaWebView(webView);
        configureTvWebViewSettings(webView);
        webView.addJavascriptInterface(new FireRemoteJsBridge(), "BreezyFireRemote");
    }

    private static Map<String, String> buildCorsHeaders() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        headers.put("Access-Control-Allow-Headers", "Range, Content-Type");
        headers.put("Access-Control-Expose-Headers", "Content-Length, Content-Range, Content-Type");
        headers.put("Cache-Control", "no-store");
        return headers;
    }

    private static WebResourceResponse buildProxyErrorResponse(int statusCode, String message) {
        Map<String, String> headers = buildCorsHeaders();
        byte[] body = (message != null ? message : "Stream proxy error").getBytes(StandardCharsets.UTF_8);
        return new WebResourceResponse(
            "text/plain",
            "UTF-8",
            statusCode,
            statusCode == 404 ? "Not Found" : "Bad Gateway",
            headers,
            new ByteArrayInputStream(body)
        );
    }

    private static String wrapProxyRef(String rawRef, String baseUrl) {
        if (rawRef == null) return "";
        String trimmed = rawRef.trim();
        if (trimmed.isEmpty()) return rawRef;
        try {
            String resolved = new URL(new URL(baseUrl), trimmed).toString();
            String lower = resolved.toLowerCase(Locale.ROOT);
            if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
                return rawRef;
            }
            return NATIVE_PROXY_PATH + "?mode=hls&url=" + URLEncoder.encode(resolved, "UTF-8").replace("+", "%20");
        } catch (Exception ignored) {
            return rawRef;
        }
    }

    private static String rewriteHlsManifestForNativeProxy(String manifestText, String baseUrl) {
        String[] lines = manifestText.split("\\r?\\n");
        StringBuilder out = new StringBuilder(manifestText.length() + 512);
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            String trimmed = line.trim();
            if (trimmed.isEmpty()) {
                out.append(line);
            } else if (trimmed.startsWith("#")) {
                Matcher matcher = HLS_URI_ATTR_PATTERN.matcher(line);
                if (matcher.find()) {
                    matcher.reset();
                    StringBuffer sb = new StringBuffer();
                    while (matcher.find()) {
                        String wrapped = wrapProxyRef(matcher.group(1), baseUrl);
                        matcher.appendReplacement(
                            sb,
                            Matcher.quoteReplacement("URI=\"" + wrapped + "\"")
                        );
                    }
                    matcher.appendTail(sb);
                    out.append(sb.toString());
                } else {
                    out.append(line);
                }
            } else {
                out.append(wrapProxyRef(trimmed, baseUrl));
            }
            if (i + 1 < lines.length) {
                out.append('\n');
            }
        }
        return out.toString();
    }

    private static byte[] readStreamBounded(InputStream in, int maxBytes) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(16384);
        byte[] buf = new byte[32768];
        int total = 0;
        int n;
        while ((n = in.read(buf)) != -1) {
            total += n;
            if (total > maxBytes) {
                break;
            }
            baos.write(buf, 0, n);
        }
        return baos.toByteArray();
    }

    private static class ClosingConnectionInputStream extends FilterInputStream {
        private final HttpURLConnection connection;
        private boolean closed = false;

        ClosingConnectionInputStream(InputStream in, HttpURLConnection connection) {
            super(in);
            this.connection = connection;
        }

        @Override
        public void close() throws IOException {
            if (closed) return;
            closed = true;
            try {
                super.close();
            } finally {
                try {
                    connection.disconnect();
                } catch (Exception ignored) {
                    // Ignore disconnect errors
                }
            }
        }
    }

    /**
     * Prevents Android WebView from painting its default white/light-gray placeholder poster
     * over HTML5 <video> elements during hardware surface initialization.
     */
    private class BreezyVideoWebChromeClient extends BridgeWebChromeClient {
        private Bitmap darkPosterBitmap;

        BreezyVideoWebChromeClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public Bitmap getDefaultVideoPoster() {
            if (darkPosterBitmap == null || darkPosterBitmap.isRecycled()) {
                darkPosterBitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                darkPosterBitmap.eraseColor(Color.parseColor("#0B0D12"));
            }
            return darkPosterBitmap;
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            if (request == null) return;
            String[] resources = request.getResources();
            if (resources != null) {
                for (String res : resources) {
                    if (
                        PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) &&
                        ContextCompat.checkSelfPermission(
                            MainActivity.this,
                            Manifest.permission.RECORD_AUDIO
                        ) == PackageManager.PERMISSION_GRANTED
                    ) {
                        request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                        return;
                    }
                }
            }
            super.onPermissionRequest(request);
        }
    }

    /**
     * Same-origin native HTTP & HLS relay for Capacitor WebView (Firestick + Android Mobile/Tablet).
     * Bypasses upstream CDN CORS restrictions, follows cross-protocol 302 redirects (Pluto, Plex,
     * Samsung TV Plus, iptv-org, m3u.codes, XMLTV EPG), and rewrites nested HLS playlists transparently.
     */
    private class BreezyNativeProxyWebViewClient extends BridgeWebViewClient {
        BreezyNativeProxyWebViewClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (request != null && request.getUrl() != null) {
                Uri uri = request.getUrl();
                if (NATIVE_PROXY_PATH.equals(uri.getPath())) {
                    return handleNativeProxyRequest(request);
                }
            }
            return super.shouldInterceptRequest(view, request);
        }

        private WebResourceResponse handleNativeProxyRequest(WebResourceRequest request) {
            String method = request.getMethod() != null
                ? request.getMethod().toUpperCase(Locale.ROOT)
                : "GET";

            if ("OPTIONS".equals(method)) {
                return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    204,
                    "No Content",
                    buildCorsHeaders(),
                    new ByteArrayInputStream(new byte[0])
                );
            }

            Uri reqUri = request.getUrl();
            String targetUrl = reqUri != null ? reqUri.getQueryParameter("url") : null;
            String mode = reqUri != null ? reqUri.getQueryParameter("mode") : null;
            boolean rewriteHls = "hls".equalsIgnoreCase(mode);

            if (targetUrl == null || targetUrl.trim().isEmpty()) {
                return buildProxyErrorResponse(400, "Missing url parameter");
            }
            targetUrl = targetUrl.trim();
            String lowerTarget = targetUrl.toLowerCase(Locale.ROOT);
            if (!lowerTarget.startsWith("http://") && !lowerTarget.startsWith("https://")) {
                return buildProxyErrorResponse(400, "Unsupported URL scheme");
            }

            Map<String, String> reqHeaders = request.getRequestHeaders();
            String rangeHeader = null;
            if (reqHeaders != null) {
                for (Map.Entry<String, String> entry : reqHeaders.entrySet()) {
                    if ("range".equalsIgnoreCase(entry.getKey())) {
                        rangeHeader = entry.getValue();
                        break;
                    }
                }
            }

            HttpURLConnection conn = null;
            String currentUrl = targetUrl;
            StringBuilder cookieJar = new StringBuilder();

            try {
                int statusCode = 0;
                for (int hop = 0; hop < 8; hop++) {
                    URL parsed = new URL(currentUrl);
                    conn = (HttpURLConnection) parsed.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestMethod("HEAD".equals(method) ? "HEAD" : "GET");
                    conn.setConnectTimeout(10000);
                    conn.setReadTimeout(18000);
                    conn.setRequestProperty("User-Agent", PROXY_USER_AGENT);
                    conn.setRequestProperty("Accept", "*/*");
                    conn.setRequestProperty("Connection", "keep-alive");
                    if (rangeHeader != null && !rangeHeader.isEmpty()) {
                        conn.setRequestProperty("Range", rangeHeader);
                    }
                    if (cookieJar.length() > 0) {
                        conn.setRequestProperty("Cookie", cookieJar.toString());
                    }

                    statusCode = conn.getResponseCode();

                    // Collect cookies across redirect hops if set
                    Map<String, List<String>> respHeaderFields = conn.getHeaderFields();
                    if (respHeaderFields != null) {
                        for (Map.Entry<String, List<String>> entry : respHeaderFields.entrySet()) {
                            if ("set-cookie".equalsIgnoreCase(entry.getKey()) && entry.getValue() != null) {
                                for (String rawCookie : entry.getValue()) {
                                    if (rawCookie == null) continue;
                                    int semi = rawCookie.indexOf(';');
                                    String pair = semi > 0 ? rawCookie.substring(0, semi).trim() : rawCookie.trim();
                                    if (!pair.isEmpty()) {
                                        if (cookieJar.length() > 0) cookieJar.append("; ");
                                        cookieJar.append(pair);
                                    }
                                }
                            }
                        }
                    }

                    if (
                        statusCode == HttpURLConnection.HTTP_MOVED_PERM ||
                        statusCode == HttpURLConnection.HTTP_MOVED_TEMP ||
                        statusCode == HttpURLConnection.HTTP_SEE_OTHER ||
                        statusCode == 307 ||
                        statusCode == 308
                    ) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (location == null || location.trim().isEmpty()) {
                            return buildProxyErrorResponse(502, "Redirect missing Location header");
                        }
                        currentUrl = new URL(parsed, location.trim()).toString();
                        String lowerNext = currentUrl.toLowerCase(Locale.ROOT);
                        if (!lowerNext.startsWith("http://") && !lowerNext.startsWith("https://")) {
                            return buildProxyErrorResponse(502, "Unsupported redirect scheme");
                        }
                        continue;
                    }
                    break;
                }

                if (conn == null) {
                    return buildProxyErrorResponse(502, "Too many redirects");
                }

                if (statusCode < 100 || statusCode >= 600) {
                    statusCode = 502;
                }

                String reason = conn.getResponseMessage();
                if (reason == null || reason.trim().isEmpty()) {
                    reason = statusCode >= 200 && statusCode < 300 ? "OK" : "Error";
                }

                String rawContentType = conn.getContentType();
                String cleanMime = "application/octet-stream";
                if (rawContentType != null && !rawContentType.trim().isEmpty()) {
                    int semi = rawContentType.indexOf(';');
                    String parsedMime = (semi > 0 ? rawContentType.substring(0, semi) : rawContentType).trim();
                    if (!parsedMime.isEmpty()) {
                        cleanMime = parsedMime;
                    }
                }

                Map<String, String> headers = buildCorsHeaders();
                String contentRange = conn.getHeaderField("Content-Range");
                if (contentRange != null && !contentRange.isEmpty()) {
                    headers.put("Content-Range", contentRange);
                }
                String acceptRanges = conn.getHeaderField("Accept-Ranges");
                if (acceptRanges != null && !acceptRanges.isEmpty()) {
                    headers.put("Accept-Ranges", acceptRanges);
                }

                if (statusCode >= 400) {
                    InputStream errStream = conn.getErrorStream();
                    byte[] errBytes = errStream != null
                        ? readStreamBounded(errStream, 65536)
                        : ("HTTP " + statusCode).getBytes(StandardCharsets.UTF_8);
                    conn.disconnect();
                    return new WebResourceResponse(
                        "text/plain",
                        "UTF-8",
                        statusCode,
                        reason,
                        headers,
                        new ByteArrayInputStream(errBytes)
                    );
                }

                InputStream rawIn = conn.getInputStream();
                if (rawIn == null) {
                    conn.disconnect();
                    return new WebResourceResponse(
                        cleanMime,
                        null,
                        statusCode,
                        reason,
                        headers,
                        new ByteArrayInputStream(new byte[0])
                    );
                }

                if (rewriteHls) {
                    PushbackInputStream pb = new PushbackInputStream(rawIn, 32);
                    byte[] peek = new byte[32];
                    int peekLen = pb.read(peek);
                    boolean isExtM3u = false;
                    if (peekLen > 0) {
                        pb.unread(peek, 0, peekLen);
                        String head = new String(peek, 0, peekLen, StandardCharsets.UTF_8)
                            .replace("\uFEFF", "")
                            .trim();
                        isExtM3u = head.startsWith("#EXTM3U");
                    }

                    if (isExtM3u) {
                        byte[] allBytes = readStreamBounded(pb, 4 * 1024 * 1024);
                        try {
                            pb.close();
                        } catch (Exception ignored) {
                            // Ignore
                        }
                        conn.disconnect();
                        String manifestText = new String(allBytes, StandardCharsets.UTF_8);
                        String rewritten = rewriteHlsManifestForNativeProxy(manifestText, currentUrl);
                        byte[] outBytes = rewritten.getBytes(StandardCharsets.UTF_8);
                        headers.put("Content-Length", String.valueOf(outBytes.length));
                        return new WebResourceResponse(
                            "application/vnd.apple.mpegurl",
                            "UTF-8",
                            200,
                            "OK",
                            headers,
                            new ByteArrayInputStream(outBytes)
                        );
                    }

                    String contentLength = conn.getHeaderField("Content-Length");
                    if (contentLength != null && !contentLength.isEmpty()) {
                        headers.put("Content-Length", contentLength);
                    }
                    return new WebResourceResponse(
                        cleanMime,
                        null,
                        statusCode,
                        reason,
                        headers,
                        new ClosingConnectionInputStream(pb, conn)
                    );
                }

                String contentLength = conn.getHeaderField("Content-Length");
                if (contentLength != null && !contentLength.isEmpty()) {
                    headers.put("Content-Length", contentLength);
                }
                return new WebResourceResponse(
                    cleanMime,
                    null,
                    statusCode,
                    reason,
                    headers,
                    new ClosingConnectionInputStream(rawIn, conn)
                );
            } catch (Exception ex) {
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
                return buildProxyErrorResponse(502, ex.getMessage());
            }
        }
    }

    /**
     * Handles ONLY local in-app Intent.ACTION_SEARCH requests while Breezy TV is active in the foreground.
     * Never intercepts external global Fire TV Alexa searches when the user is outside Breezy TV.
     */
    private void handleInAppSearchIntent(Intent intent) {
        if (!isActivityInForeground || intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEARCH.equals(action)) return;

        String query = intent.getStringExtra(SearchManager.QUERY);
        if (query == null || query.trim().isEmpty()) {
            query = intent.getStringExtra(SearchManager.USER_QUERY);
        }
        if (query == null || query.trim().isEmpty()) {
            query = intent.getStringExtra("query");
        }
        if (query == null || query.trim().isEmpty()) return;

        dispatchVoiceResultToWeb(query.trim(), false);
    }

    /**
     * Starts an in-process Android SpeechRecognizer inside Breezy TV so spoken queries
     * stay 100% inside the app (never launching Fire TV's external Alexa search results overlay).
     */
    private void launchNativeVoiceRecognizer() {
        runOnUiThread(() -> {
            if (!isActivityInForeground) return;

            if (
                ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                pendingVoiceStartAfterPermission = true;
                ActivityCompat.requestPermissions(
                    this,
                    new String[] { Manifest.permission.RECORD_AUDIO },
                    RECORD_AUDIO_PERMISSION_REQUEST_CODE
                );
                return;
            }

            startInAppSpeechRecognizerNow();
        });
    }

    private void startInAppSpeechRecognizerNow() {
        if (!isActivityInForeground) return;
        boolean hadActive = inAppSpeechRecognizer != null;
        stopInAppSpeechRecognizer();
        inAppVoiceRetryCount = 0;
        lastPartialVoiceText = "";

        long startDelayMs = hadActive ? 180L : 60L;
        pendingVoiceStartRunnable = () -> startInAppSpeechRecognizerInternal();
        voiceHandler.postDelayed(pendingVoiceStartRunnable, startDelayMs);
    }

    private void startInAppSpeechRecognizerInternal() {
        pendingVoiceStartRunnable = null;
        if (!isActivityInForeground) return;

        // Primary path: in-app SpeechRecognizer captures microphone audio inside Breezy TV
        // with live partial transcripts and zero external Fire OS overlay.
        if (SpeechRecognizer.isRecognitionAvailable(this)) {
            try {
                SpeechRecognizer recognizer = SpeechRecognizer.createSpeechRecognizer(this);
                inAppSpeechRecognizer = recognizer;
                inAppVoiceStartedAtMs = System.currentTimeMillis();
                recognizer.setRecognitionListener(
                    new RecognitionListener() {
                        @Override
                        public void onReadyForSpeech(Bundle params) {
                            if (inAppSpeechRecognizer != recognizer || !isActivityInForeground) return;
                            dispatchVoiceReadyToWeb();
                        }

                        @Override
                        public void onBeginningOfSpeech() {
                            // Live speech started
                        }

                        @Override
                        public void onRmsChanged(float rmsdB) {
                            // Unused
                        }

                        @Override
                        public void onBufferReceived(byte[] buffer) {
                            // Unused
                        }

                        @Override
                        public void onEndOfSpeech() {
                            // Speech ended, awaiting final transcript
                        }

                        @Override
                        public void onError(int error) {
                            if (inAppSpeechRecognizer != recognizer) return;
                            long elapsedMs = System.currentTimeMillis() - inAppVoiceStartedAtMs;
                            String capturedPartial = lastPartialVoiceText;
                            stopInAppSpeechRecognizer();
                            if (!isActivityInForeground) return;

                            if (capturedPartial != null && !capturedPartial.trim().isEmpty()) {
                                dispatchVoiceResultToWeb(capturedPartial.trim(), false);
                                return;
                            }

                            // Retry once automatically when RecognitionService is still releasing from a prior call
                            if (
                                (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY ||
                                    error == SpeechRecognizer.ERROR_CLIENT ||
                                    (error == SpeechRecognizer.ERROR_AUDIO && elapsedMs < 1500L)) &&
                                inAppVoiceRetryCount < 1
                            ) {
                                inAppVoiceRetryCount++;
                                pendingVoiceStartRunnable = () -> startInAppSpeechRecognizerInternal();
                                voiceHandler.postDelayed(pendingVoiceStartRunnable, 300L);
                                return;
                            }

                            // If Fire OS stub SpeechRecognizer fails immediately, try standard on-device RecognizerIntent
                            if (
                                elapsedMs < 1500L &&
                                error != SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS &&
                                error != SpeechRecognizer.ERROR_NO_MATCH &&
                                error != SpeechRecognizer.ERROR_SPEECH_TIMEOUT &&
                                launchRecognizerIntentFallback()
                            ) {
                                return;
                            }

                            if (error == SpeechRecognizer.ERROR_CLIENT) return;
                            String msg;
                            if (
                                error == SpeechRecognizer.ERROR_NO_MATCH ||
                                error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                            ) {
                                msg =
                                    "No speech detected. Speak clearly into your Fire TV remote or choose a quick search below.";
                            } else if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                                msg =
                                    "Microphone permission is required for in-app voice search. Allow it in Fire TV Settings → Applications → Breezy TV.";
                            } else {
                                msg =
                                    "In-app voice listening stopped. Press Listen Again or pick a quick search below.";
                            }
                            dispatchVoiceErrorToWeb(msg);
                        }

                        @Override
                        public void onResults(Bundle results) {
                            String fallbackPartial = lastPartialVoiceText;
                            stopInAppSpeechRecognizer();
                            if (!isActivityInForeground) return;
                            if (results != null) {
                                ArrayList<String> matches = results.getStringArrayList(
                                    SpeechRecognizer.RESULTS_RECOGNITION
                                );
                                if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                                    String spoken = matches.get(0).trim();
                                    if (!spoken.isEmpty()) {
                                        dispatchVoiceResultToWeb(spoken, false);
                                        return;
                                    }
                                }
                            }
                            if (fallbackPartial != null && !fallbackPartial.trim().isEmpty()) {
                                dispatchVoiceResultToWeb(fallbackPartial.trim(), false);
                                return;
                            }
                            dispatchVoiceErrorToWeb(
                                "No speech recognized. Press Listen Again or pick a quick search below."
                            );
                        }

                        @Override
                        public void onPartialResults(Bundle partialResults) {
                            if (!isActivityInForeground || partialResults == null) return;
                            ArrayList<String> partial = partialResults.getStringArrayList(
                                SpeechRecognizer.RESULTS_RECOGNITION
                            );
                            if (partial != null && !partial.isEmpty() && partial.get(0) != null) {
                                String text = partial.get(0).trim();
                                if (!text.isEmpty()) {
                                    lastPartialVoiceText = text;
                                    dispatchVoiceInterimToWeb(text);
                                }
                            }
                        }

                        @Override
                        public void onEvent(int eventType, Bundle params) {
                            // Unused
                        }
                    }
                );

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                );
                intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
                intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
                intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 6000L);
                intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2200L);
                intent.putExtra(
                    RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS,
                    1600L
                );
                recognizer.startListening(intent);
                return;
            } catch (Exception ignored) {
                stopInAppSpeechRecognizer();
            }
        }

        if (launchRecognizerIntentFallback()) {
            return;
        }

        dispatchVoiceErrorToWeb(
            "On-device voice recognizer is unavailable on this Fire OS build. Pick a quick search below or press Back to type."
        );
    }

    private boolean launchRecognizerIntentFallback() {
        try {
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
            );
            intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
            intent.putExtra(
                RecognizerIntent.EXTRA_PROMPT,
                "Speak to search inside Breezy TV"
            );
            if (getPackageManager().resolveActivity(intent, 0) != null) {
                startActivityForResult(intent, VOICE_SEARCH_REQUEST_CODE);
                return true;
            }
        } catch (Exception ignored) {
            // Fall through to clean in-app prompt
        }
        return false;
    }

    private void dispatchVoiceReadyToWeb() {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.dispatchEvent(new CustomEvent('breezy-voice-result', { detail: { ready: true } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void stopInAppSpeechRecognizer() {
        if (pendingVoiceStartRunnable != null) {
            voiceHandler.removeCallbacks(pendingVoiceStartRunnable);
            pendingVoiceStartRunnable = null;
        }
        SpeechRecognizer active = inAppSpeechRecognizer;
        inAppSpeechRecognizer = null;
        lastPartialVoiceText = "";
        if (active != null) {
            try {
                active.cancel();
            } catch (Exception ignored) {
                // Ignore
            }
            try {
                active.destroy();
            } catch (Exception ignored) {
                // Ignore
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        String[] permissions,
        int[] grantResults
    ) {
        if (requestCode == RECORD_AUDIO_PERMISSION_REQUEST_CODE) {
            boolean granted =
                grantResults != null &&
                grantResults.length > 0 &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED;
            boolean shouldStart = pendingVoiceStartAfterPermission;
            if (granted && shouldStart) {
                if (isActivityInForeground) {
                    pendingVoiceStartAfterPermission = false;
                    startInAppSpeechRecognizerNow();
                } else {
                    // Android delivers onRequestPermissionsResult right before onResume();
                    // keep pending flag true so onResume() starts listening immediately.
                    pendingVoiceStartAfterPermission = true;
                }
            } else if (!granted) {
                pendingVoiceStartAfterPermission = false;
                dispatchVoiceErrorToWeb(
                    "Microphone permission was denied. Allow mic access in Fire TV Settings → Applications → Breezy TV → Permissions."
                );
            }
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == VOICE_SEARCH_REQUEST_CODE) {
            if (resultCode == RESULT_OK && data != null) {
                ArrayList<String> matches = data.getStringArrayListExtra(
                    RecognizerIntent.EXTRA_RESULTS
                );
                if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                    dispatchVoiceResultToWeb(matches.get(0).trim(), false);
                    return;
                }
            }
            dispatchVoiceErrorToWeb("No speech recognized. Try again or pick a quick search below.");
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private void dispatchWindowInsetsToWeb(int top, int right, int bottom, int left) {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.__breezyNativeInsets = { top: " + top +
            ", right: " + right +
            ", bottom: " + bottom +
            ", left: " + left +
            " }; window.dispatchEvent(new CustomEvent('breezy-window-insets', { detail: window.__breezyNativeInsets }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchAudioInterruptToWeb(String reason) {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.dispatchEvent(new CustomEvent('breezy-audio-interrupt', { detail: { reason: " +
            JSONObject.quote(reason) +
            " } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchPipActionToWeb(String action) {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.dispatchEvent(new CustomEvent('breezy-pip-action', { detail: { action: " +
            JSONObject.quote(action) +
            " } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchVoiceInterimToWeb(String interimText) {
        if (this.bridge == null || interimText == null || interimText.isEmpty()) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.dispatchEvent(new CustomEvent('breezy-voice-result', { detail: { interim: " +
            JSONObject.quote(interimText) +
            " } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchVoiceResultToWeb(String query, boolean autoPlay) {
        if (this.bridge == null || query == null || query.isEmpty()) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.dispatchEvent(new CustomEvent('breezy-voice-result', { detail: { query: " +
            JSONObject.quote(query) +
            ", autoPlay: " +
            (autoPlay ? "true" : "false") +
            " } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchVoiceErrorToWeb(String errorMessage) {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.dispatchEvent(new CustomEvent('breezy-voice-result', { detail: { error: " +
            JSONObject.quote(errorMessage) +
            " } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void dispatchRemoteActionToWeb(String actionName, boolean isRepeat) {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "document.documentElement.classList.add('keyboard-nav');" +
            "window.dispatchEvent(new CustomEvent('breezy-remote-key', { detail: { action: " +
            JSONObject.quote(actionName) +
            ", repeat: " +
            (isRepeat ? "true" : "false") +
            " } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    /**
     * Maps Amazon Fire TV Voice Remote (Lite, 2nd Gen, 3rd Gen, Pro & Fire TV Edition)
     * hardware KeyCodes into canonical Breezy TV remote actions.
     * Deliberately leaves HOME, VOLUME_UP/DOWN/MUTE, and POWER untouched for Fire OS / TV IR / HDMI-CEC.
     */
    private String mapFireKeyCodeToAction(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE:
                return "BACK";
            case KeyEvent.KEYCODE_SEARCH:
            case KeyEvent.KEYCODE_ASSIST:
            case KeyEvent.KEYCODE_VOICE_ASSIST:
                return "VOICE_SEARCH";
            case KeyEvent.KEYCODE_MENU:
            case KeyEvent.KEYCODE_INFO:
                return "MENU";
            case KeyEvent.KEYCODE_GUIDE:
            case KeyEvent.KEYCODE_TV:
            case KeyEvent.KEYCODE_TV_INPUT:
            case KeyEvent.KEYCODE_BOOKMARK:
                return "GUIDE";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                return "PLAY_PAUSE";
            case KeyEvent.KEYCODE_MEDIA_PLAY:
                return "PLAY";
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                return "PAUSE";
            case KeyEvent.KEYCODE_MEDIA_REWIND:
            case KeyEvent.KEYCODE_MEDIA_STEP_BACKWARD:
            case KeyEvent.KEYCODE_MEDIA_SKIP_BACKWARD:
                return "REWIND";
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
            case KeyEvent.KEYCODE_MEDIA_STEP_FORWARD:
            case KeyEvent.KEYCODE_MEDIA_SKIP_FORWARD:
                return "FAST_FORWARD";
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_MEDIA_NEXT:
                return "CHANNEL_UP";
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                return "CHANNEL_DOWN";
            default:
                break;
        }

        // On Fire TV / Android TV, intercept D-Pad & Select natively so Android WebView focus
        // never fights Breezy TV's predictable row-first spatial navigation or double-fires keys.
        if (isTvDevice()) {
            switch (keyCode) {
                case KeyEvent.KEYCODE_DPAD_UP:
                    return "UP";
                case KeyEvent.KEYCODE_DPAD_DOWN:
                    return "DOWN";
                case KeyEvent.KEYCODE_DPAD_LEFT:
                    return "LEFT";
                case KeyEvent.KEYCODE_DPAD_RIGHT:
                    return "RIGHT";
                case KeyEvent.KEYCODE_DPAD_CENTER:
                case KeyEvent.KEYCODE_ENTER:
                case KeyEvent.KEYCODE_NUMPAD_ENTER:
                    return "SELECT";
                case KeyEvent.KEYCODE_PAGE_UP:
                    return "CHANNEL_UP";
                case KeyEvent.KEYCODE_PAGE_DOWN:
                    return "CHANNEL_DOWN";
                default:
                    break;
            }
        }

        return null;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        String mappedAction = mapFireKeyCodeToAction(event.getKeyCode());
        if (mappedAction != null) {
            // Only capture Voice/Alexa button while Breezy TV is active in the foreground.
            if ("VOICE_SEARCH".equals(mappedAction) && !isActivityInForeground) {
                return super.dispatchKeyEvent(event);
            }
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                dispatchRemoteActionToWeb(mappedAction, event.getRepeatCount() > 0);
                return true;
            }
            if (event.getAction() == KeyEvent.ACTION_UP) {
                // Consume matching key release so WebView never triggers duplicate clicks or OS back.
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    public class FireRemoteJsBridge {
        @JavascriptInterface
        public void startVoiceSearch() {
            launchNativeVoiceRecognizer();
        }

        @JavascriptInterface
        public void stopVoiceSearch() {
            runOnUiThread(MainActivity.this::stopInAppSpeechRecognizer);
        }

        @JavascriptInterface
        public boolean isFireTv() {
            return isTvDevice();
        }

        @JavascriptInterface
        public boolean hasNativeProxy() {
            return true;
        }

        @JavascriptInterface
        public String getDeviceInfo() {
            try {
                DisplayMetrics metrics = getResources().getDisplayMetrics();
                JSONObject json = new JSONObject();
                json.put("isTvMode", isTvDevice());
                json.put("isLowRam", isLowRamDevice());
                json.put("isMetered", isMeteredNetwork());
                json.put("sdkInt", Build.VERSION.SDK_INT);
                json.put("supportsPiP", supportsPictureInPictureMode());
                json.put("density", metrics != null ? metrics.density : 2.0f);
                json.put("physicalWidth", metrics != null ? metrics.widthPixels : 1920);
                json.put("physicalHeight", metrics != null ? metrics.heightPixels : 1080);
                return json.toString();
            } catch (Exception ex) {
                return "{\"isTvMode\":false,\"isLowRam\":false,\"isMetered\":false,\"sdkInt\":34,\"supportsPiP\":false}";
            }
        }

        @JavascriptInterface
        public void setPlaybackActive(boolean active) {
            isPlaybackActive = active;
            runOnUiThread(() -> {
                Window window = getWindow();
                if (window == null) return;
                // Keep Fire TV / mobile display awake during active streaming.
                // Chromium WebView manages Android AudioFocus natively for <video>; requesting
                // a separate AudioFocus handle here causes Chromium to steal focus from MainActivity
                // and trigger a false AUDIOFOCUS_LOSS pause 0.5s after playback starts.
                if (active) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public boolean enterPiP() {
            if (!supportsPictureInPictureMode()) return false;
            runOnUiThread(MainActivity.this::enterPiPModeInternal);
            return true;
        }

        @JavascriptInterface
        public void setOrientation(String mode) {
            runOnUiThread(() -> {
                if ("landscape".equals(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                } else if ("portrait".equals(mode)) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                }
            });
        }

        @JavascriptInterface
        public void openUnknownSourcesSettings() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        Intent intent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName())
                        );
                        startActivity(intent);
                    }
                } catch (Exception ignored) {
                    // Fallback ignored if restricted on device
                }
            });
        }

        @JavascriptInterface
        public long getNativeCacheBytes() {
            return computeDirectorySizeBytes(getCacheDir());
        }

        @JavascriptInterface
        public void clearNativeCache() {
            runOnUiThread(() -> {
                if (MainActivity.this.bridge != null) {
                    WebView webView = MainActivity.this.bridge.getWebView();
                    if (webView != null) {
                        webView.clearCache(true);
                    }
                }
            });
            new Thread(() -> clearDirectoryContents(getCacheDir()), "breezy-cache-clear").start();
        }

        @JavascriptInterface
        public void enforceNativeCacheCap() {
            enforceDiskCacheCapAsync();
        }

        @JavascriptInterface
        public String consumePendingVoiceQuery() {
            // External cold-launch Alexa searches belong to Fire TV natively and are never hijacked.
            return "";
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(() -> {
                isActivityInForeground = false;
                stopInAppSpeechRecognizer();
                MainActivity.this.finish();
            });
        }
    }

    private void collectFilesRecursive(File dir, List<File> out) {
        if (dir == null || !dir.exists()) return;
        File[] children = dir.listFiles();
        if (children == null) return;
        for (File child : children) {
            if (child == null) continue;
            if ("update_staging".equals(child.getName())) continue;
            if (child.isDirectory()) {
                collectFilesRecursive(child, out);
            } else if (child.isFile()) {
                out.add(child);
            }
        }
    }

    private long computeDirectorySizeBytes(File dir) {
        List<File> files = new ArrayList<>();
        collectFilesRecursive(dir, files);
        long total = 0L;
        for (File f : files) {
            total += Math.max(0L, f.length());
        }
        return total;
    }

    private void clearDirectoryContents(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] children = dir.listFiles();
        if (children == null) return;
        for (File child : children) {
            if (child == null || "update_staging".equals(child.getName())) continue;
            if (child.isDirectory()) {
                clearDirectoryContents(child);
            }
            //noinspection ResultOfMethodCallIgnored
            child.delete();
        }
    }

    /**
     * Enforces a strict 25 MB LRU cap on Android/Firestick cacheDir (WebView HTTP & logo images)
     * so 8GB/16GB Firesticks never suffer storage bloat over time.
     */
    private void enforceDiskCacheCapAsync() {
        new Thread(() -> {
            try {
                File cacheRoot = getCacheDir();
                List<File> files = new ArrayList<>();
                collectFilesRecursive(cacheRoot, files);
                long total = 0L;
                for (File f : files) {
                    total += Math.max(0L, f.length());
                }
                if (total <= MAX_DISK_CACHE_BYTES) return;
                long target = (long) (MAX_DISK_CACHE_BYTES * 0.85);
                files.sort(Comparator.comparingLong(File::lastModified));
                for (File f : files) {
                    if (total <= target) break;
                    long len = Math.max(0L, f.length());
                    if (f.delete()) {
                        total -= len;
                    }
                }
            } catch (Exception ignored) {
                // Non-fatal cache sweep
            }
        }, "breezy-cache-cap").start();
    }
}
