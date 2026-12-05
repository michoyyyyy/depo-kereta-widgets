plugins {
    id("com.android.application")
}

android {
    namespace = "id.depokereta.widget"
    compileSdk = 35

    defaultConfig {
        applicationId = "id.depokereta.widget"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "WIDGET_API_BASE", "\"https://YOUR-DEPO-KERETA-DOMAIN/api/widget\"")
    }

    buildFeatures { buildConfig = true }
}

dependencies {
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.work:work-runtime:2.10.0")
}
