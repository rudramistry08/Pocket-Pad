# PocketPad

Use your phone as a virtual Xbox 360 controller for Windows PC games over your local Wi-Fi network.

## What is included

- Mobile browser controller UI designed for touch and landscape mode
- A/B/X/Y, D-pad, LB/RB, LT/RT, Start/Back, L3/R3
- Two analogue sticks
- Six-digit pairing PIN
- Windows bridge that exposes a virtual Xbox 360 controller to games
- Automatic reset of all controls when the phone disconnects

## Requirements

- Windows 10 or Windows 11 PC
- Python 3 installed on Windows
- Phone and PC connected to the same Wi-Fi network
- A game running on the Windows PC that supports an Xbox/XInput controller

This is a Wi-Fi controller for games running on the PC. It does not pair with an Xbox console. Bluetooth phone-to-PC HID mode is not included in this browser-based version.

## Install

1. Extract the entire `PocketPad` folder on your Windows PC.
2. Double-click `Install.bat`.
3. The installer creates a local Python environment and installs the required libraries. The `vgamepad` package may launch a separate ViGEmBus driver installer. Read its prompts; it installs a Windows virtual-controller driver and may request administrator approval or a reboot.
4. After installation, double-click `Run.bat`.
5. The terminal displays a phone URL and a six-digit pairing PIN. Keep that window open. Startup output and errors are also saved to `pocketpad.log`.
6. Connect your phone to the same Wi-Fi network, open the displayed URL in Chrome/Safari, enter the PIN, and tap **Connect to PC**.
7. Rotate the phone to landscape for the controller layout.
8. Launch your PC game and enable/select controller input in its settings if necessary.

## Check that Windows sees the controller

While PocketPad is running, press `Win + R`, enter `joy.cpl`, and press Enter. Windows should list an Xbox 360-compatible controller. Open its properties to test buttons and sticks.

## Troubleshooting

- **No IP address or PIN appears:** Keep the Run.bat window open and read the error shown there. The same details are saved in `pocketpad.log`. Run `Diagnose.bat` and check its virtual-controller test. If controller creation fails, install/repair the ViGEmBus driver and restart Windows if requested.
- **Run.bat window closes too quickly:** The updated Run.bat pauses after the server exits. Make sure you extracted the latest ZIP to a normal folder before running it.
- **Phone cannot open the page:** Confirm both devices are on the same Wi-Fi. Guest networks and router client-isolation settings can block device-to-device traffic.
- **Windows Firewall prompt appears:** Allow Python on **Private networks only** when you are on your trusted home Wi-Fi. Do not enable access on public networks.
- **PIN is rejected:** Use the current PIN printed in the PC terminal. Each server launch creates a new PIN.
- **Virtual controller is missing:** Run `Install.bat` again and check whether the ViGEmBus driver installer completed. Restart Windows if requested.
- **Game does not react:** Confirm `joy.cpl` detects the controller, then check the game's controller/input settings. Some games only read controllers when enabled in their settings.
- **Input sticks after leaving the page:** PocketPad resets the virtual controller on a normal disconnect. If a browser or PC process is force-closed, restart `Run.bat` to clear the virtual controller state.

## Network and privacy

PocketPad serves the controller page and WebSocket on the same local port (default `8765`). It is intended for a trusted private home network. Do not port-forward this port on your router or expose the server to the public internet. The pairing PIN is generated each time the server starts.

## Driver note

The current `vgamepad` Python package documents Xbox 360 controller emulation on Windows and uses ViGEmBus. The original ViGEmBus project has been retired and is no longer receiving updates. This project uses it because it provides a straightforward XInput-compatible virtual controller, but the driver is an older dependency.

## Stop

Switch to the PocketPad terminal and press `Ctrl + C`.
