plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Each GitHub build gets a higher version number, so Android installs it
// as an update (APP_VERSION_CODE comes from the workflow's run number).
val versionCodeFromCi = (System.getenv("APP_VERSION_CODE") ?: "1").toInt()

android {
    namespace = "com.redstonepizza.kitchen"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.redstonepizza.kitchen"
        minSdk = 26 // Star's printer library needs Android 8 or newer
        targetSdk = 34
        versionCode = versionCodeFromCi
        versionName = "1.0.$versionCodeFromCi"
    }

    // The app is signed with this project's own key (kitchen-app.keystore,
    // see README.md) so every new build installs over the old one, keeping the
    // login and printer choice.
    signingConfigs {
        create("kitchen") {
            storeFile = file("../kitchen-app.keystore")
            storePassword = "redstone-kitchen"
            keyAlias = "kitchen"
            keyPassword = "redstone-kitchen"
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("kitchen")
        }
        debug {
            signingConfig = signingConfigs.getByName("kitchen")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    // Star Micronics' printer library (Bluetooth printing)
    // 1.12.1: newer versions need a newer Android toolkit (compileSdk 37)
    implementation("com.starmicronics:stario10:1.12.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.7.3")
}
