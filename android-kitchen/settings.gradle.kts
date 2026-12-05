// Red Stone Kitchen: the kitchen screen as an Android app, with Bluetooth
// printing to the Star printer. Built by GitHub Actions
// (.github/workflows/android-kitchen.yml); see README.md.
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "RedStoneKitchen"
include(":app")
