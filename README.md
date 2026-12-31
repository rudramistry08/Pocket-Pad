# PocketPad

**Turn your phone into a wireless Xbox 360-compatible controller for Windows PC games.**

PocketPad connects a mobile browser to a small Windows companion over your private Wi-Fi network. The companion translates touch input into a virtual XInput gamepad, so compatible Windows games can read it like a controller.

## PocketPad 3.0 highlights

- Redesigned controller with a true landscape-first layout and a portrait rotation prompt
- Installable app-style home-screen experience with standalone display mode and landscape orientation hint
- Compact touch controls that fit the phone screen without browser-page scrolling
- Full ABXY face buttons, D-pad, L2/R2 triggers, LB/RB bumpers, Start/Back and L3/R3 stick clicks
- Two analogue sticks with circular range and a small centre dead zone
- Six-digit pairing PIN; one active phone session at a time
- Live round-trip latency indicator
- Optional phone haptic feedback and fullscreen mode
- Short automatic reconnect attempts after brief Wi-Fi interruptions
- Input heartbeat and server-side timeout that resets the virtual controller if the phone disappears
- Efficient change-driven input packets, with a lightweight heartbeat for connection health
- No cloud account, external JavaScript libraries, or third-party web assets
- Web app manifest, app icon and service-worker shell caching where the browser supports secure-origin service workers

## Requirements

- Windows 10 or Windows 11
- Python 3 installed on Windows
- Phone and PC connected to the same trusted Wi-Fi network
- Windows virtual gamepad driver used by the vgamepad package (ViGEmBus)
- A Windows game that supports an Xbox/XInput controller

PocketPad controls games running on the Windows PC. It does **not** pair directly with an Xbox console. This browser-based version uses Wi-Fi; Bluetooth controller mode is not included.

## Install on Windows

1. Download the repository using **Code → Download ZIP**, then extract the folder.
2. Double-click Install.bat.
3. Allow the Python packages to install. The virtual gamepad dependency may also require the ViGEmBus driver installer to complete. Follow its prompts and restart Windows if requested.
4. Double-click Run.bat.
5. Keep the terminal window open. It displays the PC's local network address and a six-digit pairing PIN.
6. Connect your phone to the same Wi-Fi network. Open the displayed address in your mobile browser.
7. Enter the PIN and tap **Connect to PC**.
8. Rotate your phone to landscape for the full controller layout.
9. Open your game and enable controller input if the game has an input-selection setting.


## Use PocketPad like an app on Android

PocketPad 3.0 includes an app manifest, icon, standalone display preference, and landscape orientation setting.

1. Start the Windows companion with Run.bat.
2. Open the PC address shown in the terminal on your Android phone using Chrome.
3. Rotate the phone to landscape.
4. Open Chrome's menu (⋮). If **Install app** is offered, tap it. Otherwise choose **Add to Home screen**.
5. Launch PocketPad from the new home-screen icon.

The standalone install removes most browser chrome when supported. Because the current PC companion serves the page over local HTTP, Android/browser installation support can vary. The installable web app is not a native APK; the Windows PC companion must still be running, and the phone and PC must remain on the same Wi-Fi.

## Native Android app (no browser UI)

The `android/` folder contains an Android Studio project for a landscape, full-screen PocketPad app. It opens the PC-hosted controller inside an Android WebView, so the phone app has no Chrome tabs or address bar.

1. Install Android Studio with Android SDK API 35.
2. Open the `android/` folder in Android Studio and let Gradle sync.
3. Build with **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Install the debug APK shown by Android Studio.
5. Start `Run.bat` on Windows, then enter the PC URL printed in its terminal in the Android app.
6. Enter the six-digit PIN on the controller screen.

This repository includes Android source code, not a prebuilt APK. The Android app and Windows PC must be on the same trusted Wi-Fi network. The native wrapper still uses the existing PC server and Windows virtual gamepad driver.

## New controls and indicators

- **Haptics:** Toggle phone vibration feedback for button presses (only on browsers and devices that support vibration).
- **Fullscreen:** Hide browser chrome where the browser supports fullscreen mode.
- **Latency:** The displayed value is the browser-to-PC WebSocket round-trip time. It is a useful connection indicator, not a guaranteed measurement of in-game input delay.
- **Reconnect:** After a brief connection loss, PocketPad tries to reconnect using the PIN entered for the current session. If the PC server restarts and generates a new PIN, enter the new code manually.

## Verify the virtual controller

While PocketPad is running, press Win + R, enter joy.cpl, and press Enter. Windows should show an Xbox 360-compatible controller. Open its properties to test the buttons and analogue sticks.

## Troubleshooting

- **No IP address or PIN:** Keep the server terminal open and check pocketpad.log. Run Diagnose.bat for Python, network, port and virtual-driver checks.
- **Phone cannot open the page:** Confirm both devices are on the same Wi-Fi. Guest networks and router client isolation can prevent devices from seeing each other.
- **Windows Firewall prompt:** Allow Python on **Private networks only** while using a trusted home network. Do not enable access on public networks.
- **Pairing fails:** Use the current PIN printed by the running PC server. A new PIN is generated each time PocketPad starts.
- **Controller does not appear in joy.cpl:** Check that the ViGEmBus driver completed installation. Run Install.bat and Diagnose.bat again; restart Windows if the driver installer asks.
- **Game does not respond:** Confirm joy.cpl sees the controller, then check the game's controller/input settings.
- **Controller disconnects:** Keep both devices on the same Wi-Fi. PocketPad makes a few automatic reconnect attempts; after that, return to the PIN screen and reconnect.
- **Input appears stuck:** The server clears input on disconnect and after a missed heartbeat. Restart Run.bat if Windows still shows a stuck virtual controller.

## Network and privacy

PocketPad serves its page and WebSocket on the local network, using port 8765 by default. It is designed for a trusted private network.

- Do not port-forward port 8765 or expose the server to the public internet.
- Only one authenticated phone can control the virtual gamepad at a time.
- The pairing PIN is generated when the server starts.
- No input data is sent to a cloud service.

## Project structure

- server.py — Windows HTTP/WebSocket server and virtual gamepad bridge
- index.html — Mobile controller interface
- style.css — Responsive controller design
- app.js — Touch input, pairing, latency and reconnect logic
- requirements.txt — Python dependencies
- Install.bat — Windows setup
- Run.bat — Start the controller server
- Diagnose.bat — Troubleshooting checks

## Driver note

PocketPad uses vgamepad with ViGEmBus to expose a virtual Xbox 360-compatible controller to Windows. The original ViGEmBus project has been retired and no longer receives upstream updates. This dependency is kept for compatibility with the existing Windows virtual-controller implementation; it should be treated as a legacy driver dependency.

## Stop the server

Switch to the PocketPad terminal and press Ctrl + C.
