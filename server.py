"""PocketPad: phone-to-Windows virtual Xbox 360 controller over local Wi-Fi."""
from __future__ import annotations

import argparse
import asyncio
import hmac
import json
import logging
import math
import secrets
import socket
import sys
import time
import traceback
from contextlib import suppress
from pathlib import Path
from typing import Any

from aiohttp import WSMsgType, web

ROOT = Path(__file__).resolve().parent
LOG_FILE = ROOT / "pocketpad.log"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)s  %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler(LOG_FILE, mode="w", encoding="utf-8"),
    ],
    force=True,
)
log = logging.getLogger("pocketpad")

try:
    import vgamepad as vg
except Exception as exc:
    log.error("Could not import the vgamepad package: %s", exc)
    log.error("Open this folder and run Install.bat again.")
    log.error("If Install.bat reports success, check that the ViGEmBus driver is installed.")
    raise SystemExit(2) from exc

BUTTON_MAP = {
    "A": vg.XUSB_BUTTON.XUSB_GAMEPAD_A,
    "B": vg.XUSB_BUTTON.XUSB_GAMEPAD_B,
    "X": vg.XUSB_BUTTON.XUSB_GAMEPAD_X,
    "Y": vg.XUSB_BUTTON.XUSB_GAMEPAD_Y,
    "LB": vg.XUSB_BUTTON.XUSB_GAMEPAD_LEFT_SHOULDER,
    "RB": vg.XUSB_BUTTON.XUSB_GAMEPAD_RIGHT_SHOULDER,
    "BACK": vg.XUSB_BUTTON.XUSB_GAMEPAD_BACK,
    "START": vg.XUSB_BUTTON.XUSB_GAMEPAD_START,
    "LS": vg.XUSB_BUTTON.XUSB_GAMEPAD_LEFT_THUMB,
    "RS": vg.XUSB_BUTTON.XUSB_GAMEPAD_RIGHT_THUMB,
    "UP": vg.XUSB_BUTTON.XUSB_GAMEPAD_DPAD_UP,
    "DOWN": vg.XUSB_BUTTON.XUSB_GAMEPAD_DPAD_DOWN,
    "LEFT": vg.XUSB_BUTTON.XUSB_GAMEPAD_DPAD_LEFT,
    "RIGHT": vg.XUSB_BUTTON.XUSB_GAMEPAD_DPAD_RIGHT,
}


def clamp_number(value: Any, lower: float, upper: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    if not math.isfinite(number):
        return 0.0
    return max(lower, min(upper, number))


def apply_state(gamepad: Any, previous: set[str], payload: dict[str, Any]) -> set[str]:
    raw_buttons = payload.get("buttons", [])
    if not isinstance(raw_buttons, list):
        raw_buttons = []
    pressed = {item for item in raw_buttons if isinstance(item, str) and item in BUTTON_MAP}

    for name in previous - pressed:
        gamepad.release_button(button=BUTTON_MAP[name])
    for name in pressed - previous:
        gamepad.press_button(button=BUTTON_MAP[name])

    axes = payload.get("axes", {})
    triggers = payload.get("triggers", {})
    if not isinstance(axes, dict):
        axes = {}
    if not isinstance(triggers, dict):
        triggers = {}

    gamepad.left_joystick_float(
        x_value_float=clamp_number(axes.get("lx", 0), -1.0, 1.0),
        y_value_float=clamp_number(axes.get("ly", 0), -1.0, 1.0),
    )
    gamepad.right_joystick_float(
        x_value_float=clamp_number(axes.get("rx", 0), -1.0, 1.0),
        y_value_float=clamp_number(axes.get("ry", 0), -1.0, 1.0),
    )
    gamepad.left_trigger_float(value_float=clamp_number(triggers.get("lt", 0), 0.0, 1.0))
    gamepad.right_trigger_float(value_float=clamp_number(triggers.get("rt", 0), 0.0, 1.0))
    gamepad.update()
    return pressed


def reset_gamepad(gamepad: Any) -> None:
    try:
        gamepad.reset()
        gamepad.update()
    except Exception as exc:
        log.warning("Could not reset the virtual controller cleanly: %s", exc)


def get_lan_ip() -> str:
    """Ask Windows which local address it would use for an outbound route."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("192.0.2.1", 80))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


async def index(_: web.Request) -> web.FileResponse:
    return web.FileResponse(ROOT / "index.html")


async def app_js(_: web.Request) -> web.FileResponse:
    return web.FileResponse(ROOT / "app.js")


async def app_css(_: web.Request) -> web.FileResponse:
    return web.FileResponse(ROOT / "style.css")


async def websocket_handler(request: web.Request) -> web.WebSocketResponse:
    ws = web.WebSocketResponse(heartbeat=15, max_msg_size=8 * 1024, compress=False)
    await ws.prepare(request)

    app = request.app
    authenticated = False
    pressed: set[str] = set()
    last_seen = [time.monotonic()]

    async def input_watchdog() -> None:
        while not ws.closed:
            await asyncio.sleep(1)
            if authenticated and time.monotonic() - last_seen[0] > 7:
                log.warning("Phone heartbeat timed out. Closing session and resetting controller.")
                await ws.close(code=1001, message=b"Controller heartbeat timed out")
                return

    watchdog_task = asyncio.create_task(input_watchdog())
    try:
        async for message in ws:
            if message.type == WSMsgType.TEXT:
                last_seen[0] = time.monotonic()
                try:
                    payload = json.loads(message.data)
                except json.JSONDecodeError:
                    await ws.send_json({"type": "error", "message": "Invalid message."})
                    continue

                if not isinstance(payload, dict):
                    continue

                if not authenticated:
                    supplied_pin = payload.get("pin", "")
                    if payload.get("type") != "auth" or not isinstance(supplied_pin, str):
                        await ws.send_json({"type": "auth", "ok": False, "message": "Enter the PIN shown on the PC."})
                        continue
                    if not hmac.compare_digest(supplied_pin, app["pin"]):
                        await ws.send_json({"type": "auth", "ok": False, "message": "Incorrect PIN. Try again."})
                        continue
                    active = app.get("active_ws")
                    if active is not None and not active.closed:
                        await ws.send_json({"type": "auth", "ok": False, "message": "Another phone is already connected."})
                        await ws.close()
                        break
                    authenticated = True
                    app["active_ws"] = ws
                    last_seen[0] = time.monotonic()
                    await ws.send_json({"type": "auth", "ok": True})
                    log.info("Phone connected.")
                    continue

                message_type = payload.get("type")
                if message_type == "input":
                    pressed = apply_state(app["gamepad"], pressed, payload)
                elif message_type == "heartbeat":
                    await ws.send_json({"type": "pong", "sentAt": payload.get("sentAt")})
                elif message_type == "release":
                    pressed = apply_state(app["gamepad"], pressed, {"buttons": [], "axes": {}, "triggers": {}})

            elif message.type == WSMsgType.ERROR:
                log.warning("WebSocket error: %s", ws.exception())
                break
    finally:
        watchdog_task.cancel()
        with suppress(asyncio.CancelledError):
            await watchdog_task
        if authenticated and app.get("active_ws") is ws:
            app["active_ws"] = None
            reset_gamepad(app["gamepad"])
            log.info("Phone disconnected. Virtual controller reset.")

    return ws


async def health(_: web.Request) -> web.Response:
    return web.json_response({"app": "PocketPad", "status": "ok"})


async def run_server(port: int) -> None:
    lan_ip = get_lan_ip()
    pin = f"{secrets.randbelow(1_000_000):06d}"

    log.info("PocketPad is starting...")
    log.info("Preparing the virtual Xbox 360 controller.")
    try:
        gamepad = vg.VX360Gamepad()
        reset_gamepad(gamepad)
    except Exception as exc:
        log.exception("Could not create the virtual Xbox 360 controller.")
        log.error("The ViGEmBus driver may be missing or Windows may need to be restarted.")
        log.error("Run Install.bat again, complete any driver prompt, and restart Windows if requested.")
        raise RuntimeError(f"Virtual controller initialization failed: {exc}") from exc

    app = web.Application(client_max_size=8 * 1024)
    app["gamepad"] = gamepad
    app["pin"] = pin
    app["active_ws"] = None
    app.add_routes([
        web.get("/", index),
        web.get("/app.js", app_js),
        web.get("/style.css", app_css),
        web.get("/manifest.webmanifest", lambda request: web.FileResponse(ROOT / "manifest.webmanifest", headers={"Content-Type": "application/manifest+json"})),
        web.get("/sw.js", lambda request: web.FileResponse(ROOT / "sw.js", headers={"Content-Type": "application/javascript", "Service-Worker-Allowed": "/"})),
        web.get("/icon.svg", lambda request: web.FileResponse(ROOT / "icon.svg", headers={"Content-Type": "image/svg+xml"})),
        web.get("/ws", websocket_handler),
        web.get("/health", health),
    ])

    runner = web.AppRunner(app, access_log=None)
    try:
        await runner.setup()
        site = web.TCPSite(runner, host="0.0.0.0", port=port)
        await site.start()
    except OSError as exc:
        reset_gamepad(gamepad)
        await runner.cleanup()
        if getattr(exc, "winerror", None) == 10048 or "address already in use" in str(exc).lower():
            log.error("Port %s is already in use. Close the other app using it or change the port.", port)
        else:
            log.error("Could not start the local web server: %s", exc)
            log.error("Check firewall/security software and whether this port is available.")
        raise

    log.info("========================================")
    log.info("POCKETPAD IS READY")
    log.info("On your phone, open: http://%s:%s", lan_ip, port)
    if lan_ip == "127.0.0.1":
        log.warning("No active LAN address was detected. Connect this PC to Wi-Fi/Ethernet.")
        log.info("For a PC-only test, open: http://127.0.0.1:%s", port)
    log.info("Pairing PIN: %s", pin)
    log.info("Keep the phone and PC on the same Wi-Fi.")
    log.info("Keep this window open. Press Ctrl+C here to stop PocketPad.")
    log.info("========================================")

    try:
        await asyncio.Event().wait()
    finally:
        if app.get("active_ws") is not None:
            await app["active_ws"].close()
        reset_gamepad(gamepad)
        await runner.cleanup()


def main() -> None:
    parser = argparse.ArgumentParser(description="Phone-controlled virtual Xbox 360 gamepad")
    parser.add_argument("--port", type=int, default=8765, help="HTTP/WebSocket port (default: 8765)")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("--port must be between 1024 and 65535")
    try:
        asyncio.run(run_server(args.port))
    except KeyboardInterrupt:
        log.info("PocketPad stopped.")
    except Exception:
        log.error("PocketPad could not start. Full details:")
        log.error(traceback.format_exc())
        log.error("See pocketpad.log in this folder and share its contents for help.")
        raise SystemExit(1)


if __name__ == "__main__":
    main()
