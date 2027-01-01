# ==============================================================================
# Breezy TV — Production R8 / ProGuard Shrinking & Optimization Rules
# Minimizes APK footprint for 8GB/16GB Amazon Fire TV Sticks while preserving
# Capacitor WebView bridge, Media3/ExoPlayer, OkHttp/Retrofit, JSON models,
# and Manual GitHub Atomic Updater classes.
# ==============================================================================

-optimizationpasses 5
-allowaccessmodification
-repackageclasses ''

# Keep line numbers for clean crash stack traces
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod

# ------------------------------------------------------------------------------
# 1. Breezy TV MainActivity & JavaScript Bridge (@JavascriptInterface)
# ------------------------------------------------------------------------------
-keep class tv.breezy.app.MainActivity { *; }
-keep class tv.breezy.app.MainActivity$FireRemoteJsBridge { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# ------------------------------------------------------------------------------
# 2. Capacitor 6 Runtime & Plugins
# ------------------------------------------------------------------------------
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}

# ------------------------------------------------------------------------------
# 3. Media3 / ExoPlayer Playback Preservation
# ------------------------------------------------------------------------------
-keep class androidx.media3.** { *; }
-keep class com.google.android.exoplayer2.** { *; }
-dontwarn androidx.media3.**
-dontwarn com.google.android.exoplayer2.**

# ------------------------------------------------------------------------------
# 4. OkHttp / Retrofit / Okio Networking
# ------------------------------------------------------------------------------
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn retrofit2.**
-keepattributes Exceptions
-keep class retrofit2.** { *; }
-keepclasseswithmembers class * {
    @retrofit2.http.* <methods>;
}

# ------------------------------------------------------------------------------
# 5. JSON Serialization Models & Manual GitHub Atomic Updater
# ------------------------------------------------------------------------------
-keep class tv.breezy.app.model.** { *; }
-keep class tv.breezy.app.updater.** { *; }
-keep class org.json.** { *; }
-keep class com.google.gson.** { *; }
-keepclassmembers class * {
    @com.google.gson.annotations.SerializedName <fields>;
}
-keepattributes *Annotation*,EnclosingMethod,Signature
-dontwarn com.google.gson.**
-dontwarn kotlinx.serialization.**

# ------------------------------------------------------------------------------
# 6. Strip verbose debug logs in release builds for smaller DEX & faster startup
# ------------------------------------------------------------------------------
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
