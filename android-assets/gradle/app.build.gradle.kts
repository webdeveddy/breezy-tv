// =============================================================================
// Breezy TV — Standalone Kotlin DSL Android/Fire TV app/build.gradle.kts Reference
// Mirrors the active CI optimization rules for Android Studio / Gradle 8+ builds.
// =============================================================================
plugins {
    id("com.android.application")
}

val enableAbiSplits = providers.gradleProperty("splitAbi").orNull == "true"

android {
    namespace = "tv.breezy.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "tv.breezy.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 40200
        versionName = "4.2.0"

        // Strip unused AndroidX/AppCompat locale tables
        resourceConfigurations += listOf("en")
        vectorDrawables.useSupportLibrary = true

        if (!enableAbiSplits) {
            ndk {
                abiFilters += listOf("arm64-v8a", "armeabi-v7a")
            }
        }
    }

    if (enableAbiSplits) {
        splits {
            abi {
                isEnable = true
                reset()
                include("armeabi-v7a", "arm64-v8a")
                isUniversalApk = true
            }
        }
    }

    signingConfigs {
        create("breezyRelease") {
            val ksPath = System.getenv("BREEZY_KEYSTORE_PATH")
            if (!ksPath.isNullOrBlank() && file(ksPath).exists()) {
                storeFile = file(ksPath)
                storePassword = System.getenv("BREEZY_KEYSTORE_PASSWORD") ?: ""
                keyAlias = System.getenv("BREEZY_KEY_ALIAS") ?: "breezy"
                keyPassword = System.getenv("BREEZY_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            val ksPath = System.getenv("BREEZY_KEYSTORE_PATH")
            signingConfig = if (!ksPath.isNullOrBlank() && file(ksPath).exists()) {
                signingConfigs.getByName("breezyRelease")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        resources {
            excludes += setOf(
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/AL2.0",
                "META-INF/LGPL2.1",
                "META-INF/*.kotlin_module",
                "DebugProbesKt.bin",
                "kotlin-tooling-metadata.json"
            )
        }
    }
}
