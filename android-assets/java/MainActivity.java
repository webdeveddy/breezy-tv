package tv.breezy.app;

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
import android.graphics.Color;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.util.DisplayMetrics;
import android.util.Rational;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.List;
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
    private static final String ACTION_PIP_TOGGLE = "tv.breezy.app.PIP_TOGGLE";
    private static final String ACTION_PIP_CLOSE = "tv.breezy.app.PIP_CLOSE";

    private String pendingVoiceQuery = null;
    private boolean pendingVoiceAutoPlay = false;
    private volatile boolean isPlaybackActive = false;
    private boolean receiversRegistered = false;
    private boolean tvWebViewConfigured = false;

    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;

    private final AudioManager.OnAudioFocusChangeListener audioFocusListener = focusChange -> {
        if (
            focusChange == AudioManager.AUDIOFOCUS_LOSS ||
            focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT
        ) {
            dispatchAudioInterruptToWeb("focus_loss");
        }
    };

    private final BroadcastReceiver mediaBroadcastReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) return;
            String action = intent.getAction();
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(action)) {
                dispatchAudioInterruptToWeb("becoming_noisy");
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
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (isTvDevice()) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        }
        configureEdgeToEdge();
        attachFireRemoteBridge();
        registerMediaReceivers();
        handleSearchIntent(getIntent());
    }

    @Override
    public void onStart() {
        super.onStart();
        attachFireRemoteBridge();
        flushPendingVoiceQuery();
        requestCurrentInsetsDispatch();
    }

    @Override
    public void onDestroy() {
        unregisterMediaReceivers();
        abandonAudioFocusInternal();
        super.onDestroy();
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
        handleSearchIntent(intent);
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
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        View decorView = window.getDecorView();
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

    private void requestAudioFocusInternal() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                .build();
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attrs)
                .setAcceptsDelayedFocusGain(true)
                .setOnAudioFocusChangeListener(audioFocusListener)
                .build();
            audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            audioManager.requestAudioFocus(
                audioFocusListener,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN
            );
        }
    }

    private void abandonAudioFocusInternal() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
                audioFocusRequest = null;
            }
        } else {
            audioManager.abandonAudioFocus(audioFocusListener);
        }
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
        configureTvWebViewSettings(webView);
        webView.addJavascriptInterface(new FireRemoteJsBridge(), "BreezyFireRemote");
    }

    private void handleSearchIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        boolean isSearch =
            Intent.ACTION_SEARCH.equals(action) ||
            "android.media.action.MEDIA_PLAY_FROM_SEARCH".equals(action) ||
            "com.amazon.device.REQUEST_SEARCH".equals(action);

        if (!isSearch) return;

        String query = intent.getStringExtra(SearchManager.QUERY);
        if (query == null || query.trim().isEmpty()) {
            query = intent.getStringExtra("query");
        }
        if (query == null || query.trim().isEmpty()) return;

        boolean autoPlay = "android.media.action.MEDIA_PLAY_FROM_SEARCH".equals(action);
        pendingVoiceQuery = query.trim();
        pendingVoiceAutoPlay = autoPlay;
        flushPendingVoiceQuery();
    }

    private void flushPendingVoiceQuery() {
        if (pendingVoiceQuery == null || this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;

        final String q = pendingVoiceQuery;
        final boolean autoPlay = pendingVoiceAutoPlay;
        pendingVoiceQuery = null;
        pendingVoiceAutoPlay = false;

        webView.postDelayed(() -> dispatchVoiceResultToWeb(q, autoPlay), 350);
    }

    private void launchNativeVoiceRecognizer() {
        runOnUiThread(() -> {
            try {
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                );
                intent.putExtra(
                    RecognizerIntent.EXTRA_PROMPT,
                    "Speak a channel, movie, or command for Breezy TV"
                );
                startActivityForResult(intent, VOICE_SEARCH_REQUEST_CODE);
            } catch (Exception ex) {
                dispatchVoiceErrorToWeb(
                    "Voice recognizer is unavailable on this device. Use the on-screen commands or keyboard."
                );
            }
        });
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
            dispatchVoiceErrorToWeb("No speech recognized. Hold the Voice button and try again.");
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

    private void dispatchRemoteActionToWeb(String actionName) {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        String js =
            "window.dispatchEvent(new CustomEvent('breezy-remote-key', { detail: { action: " +
            JSONObject.quote(actionName) +
            " } }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            switch (event.getKeyCode()) {
                case KeyEvent.KEYCODE_SEARCH:
                case KeyEvent.KEYCODE_ASSIST:
                case KeyEvent.KEYCODE_VOICE_ASSIST:
                    dispatchRemoteActionToWeb("VOICE_SEARCH");
                    return true;
                case KeyEvent.KEYCODE_MENU:
                    dispatchRemoteActionToWeb("MENU");
                    return true;
                case KeyEvent.KEYCODE_GUIDE:
                    dispatchRemoteActionToWeb("GUIDE");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                    dispatchRemoteActionToWeb("PLAY_PAUSE");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_PLAY:
                    dispatchRemoteActionToWeb("PLAY");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_PAUSE:
                    dispatchRemoteActionToWeb("PAUSE");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_REWIND:
                    dispatchRemoteActionToWeb("REWIND");
                    return true;
                case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                    dispatchRemoteActionToWeb("FAST_FORWARD");
                    return true;
                case KeyEvent.KEYCODE_CHANNEL_UP:
                    dispatchRemoteActionToWeb("CHANNEL_UP");
                    return true;
                case KeyEvent.KEYCODE_CHANNEL_DOWN:
                    dispatchRemoteActionToWeb("CHANNEL_DOWN");
                    return true;
                default:
                    break;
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
        public boolean isFireTv() {
            return isTvDevice();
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
                if (active) {
                    requestAudioFocusInternal();
                } else {
                    abandonAudioFocusInternal();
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
    }
}
