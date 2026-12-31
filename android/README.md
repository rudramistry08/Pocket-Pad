# PocketPad Android app

This is a native Android wrapper for the PocketPad controller. It opens the existing PocketPad interface inside a full-screen Android WebView, so gameplay does not use the Chrome browser UI.

## Build an APK

1. Install Android Studio and its Android SDK (API 35).
2. Open the `android/` folder as an Android Studio project.
3. Let Gradle sync and download the Android dependencies.
4. Connect an Android phone with USB debugging enabled, or choose **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
5. Install the generated debug APK from `app/build/outputs/apk/debug/app-debug.apk`.

## Use

1. Start the Windows PocketPad companion with `Run.bat`.
2. Note the local URL printed in the PC terminal, for example `http://192.168.1.20:8765`.
3. Open the PocketPad Android app and enter that address.
4. The controller opens in landscape, without browser address bars or tabs.
5. Enter the six-digit pairing PIN in the PocketPad screen.

The Android app and PC companion must be on the same Wi-Fi. This wrapper uses local-network HTTP to reach the PC; it is intended for a trusted private network only. It does not connect directly to an Xbox console and does not replace the Windows virtual gamepad driver.

The repository contains Android Studio source code, not a prebuilt signed APK. Build the APK locally with Android Studio.
