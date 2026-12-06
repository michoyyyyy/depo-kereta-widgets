plugins {
    id("com.android.application")
}

android {
    namespace = "id.depokereta.widget"
    compileSdk = 36

    defaultConfig {
        applicationId = "id.depokereta.widget"
        minSdk = 26
        targetSdk = 35
        versionCode = 16
        versionName = "0.5.4"
        buildConfigField("String", "WIDGET_API_BASE", "\"https://depo-kereta.vercel.app/api/widget\"")
    }

    buildFeatures { buildConfig = true }
}

dependencies {
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.work:work-runtime:2.10.0")
    implementation("com.github.Dimezis:BlurView:version-3.2.0")
}
