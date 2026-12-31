package com.rudramistry.pocketpad

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothHidDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothHidDeviceAppSdpSettings
import android.content.Intent
import android.bluetooth.BluetoothProfile
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView

class MainActivity : ComponentActivity() {
    private var controllerWebView: WebView? = null
    private var hidDeviceProxy: BluetoothHidDevice? = null
    private val hidExecutor = Executors.newSingleThreadExecutor()
    private var hidCallback: BluetoothHidDevice.Callback? = null

    fun retainHidDeviceProxy(proxy: BluetoothHidDevice) { hidDeviceProxy = proxy }

    fun registerGamepad(onStatus: (String) -> Unit) {
        val adapter = getSystemService(BluetoothManager::class.java)?.adapter
        if (adapter == null || !adapter.isEnabled) { onStatus("Turn Bluetooth on first."); return }
        val proxy = hidDeviceProxy
        if (proxy == null) { onStatus("HID profile is not connected. Run the compatibility check first."); return }
        val descriptor = byteArrayOf(
            0x05,0x01, 0x09,0x05, 0xA1.toByte(),0x01, 0x85.toByte(),0x01,
            0x05,0x09, 0x19,0x01, 0x29,0x10, 0x15,0x00, 0x25,0x01,
            0x95.toByte(),0x10, 0x75,0x01, 0x81.toByte(),0x02,
            0x05,0x01, 0x09,0x39, 0x15,0x00, 0x25,0x07, 0x35,0x00, 0x46,0x3B,0x01,
            0x65,0x14, 0x75,0x04, 0x95.toByte(),0x01, 0x81.toByte(),0x42,
            0x75,0x04, 0x95.toByte(),0x01, 0x81.toByte(),0x01,
            0x05,0x01, 0x09,0x30, 0x09,0x31, 0x09,0x33, 0x09,0x34,
            0x15,0x00, 0x26,0xFF.toByte(),0x00, 0x75,0x08, 0x95.toByte(),0x04, 0x81.toByte(),0x02,
            0xC0.toByte()
        )
        val callback = object : BluetoothHidDevice.Callback() {
            override fun onAppStatusChanged(device: android.bluetooth.BluetoothDevice?, registered: Boolean) {
                runOnUiThread { onStatus(if (registered) "Gamepad registered. Make the phone discoverable, then pair it from the LG TV." else "Gamepad registration was rejected or stopped by Android.") }
            }
            override fun onConnectionStateChanged(device: android.bluetooth.BluetoothDevice?, state: Int) {
                runOnUiThread { onStatus(when(state) {
                    BluetoothProfile.STATE_CONNECTED -> "LG TV connected to PocketPad HID gamepad. Button-report testing is next."
                    BluetoothProfile.STATE_CONNECTING -> "TV is connecting to PocketPad..."
                    BluetoothProfile.STATE_DISCONNECTED -> "Gamepad registered; no TV connection yet. Open Bluetooth pairing on the TV."
                    else -> "Bluetooth gamepad state: $state"
                }) }
            }
        }
        hidCallback = callback
        val sdp = BluetoothHidDeviceAppSdpSettings("PocketPad Gamepad", "Android Bluetooth gamepad", "PocketPad", BluetoothHidDevice.SUBCLASS1_GAMEPAD, descriptor)
        try {
            val ok = proxy.registerApp(sdp, null, null, hidExecutor, callback)
            onStatus(if (ok) "Registering PocketPad as a Bluetooth gamepad..." else "Android refused gamepad registration.")
        } catch (e: SecurityException) { onStatus("Bluetooth permission missing: allow Nearby devices.") }
    }

    override fun onDestroy() {
        hidDeviceProxy?.let { proxy ->
            getSystemService(BluetoothManager::class.java)?.adapter
                ?.closeProfileProxy(BluetoothProfile.HID_DEVICE, proxy)
        }
        hidDeviceProxy = null
        super.onDestroy()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = Color(0xFF61E7D4),
                background = Color(0xFF080D16),
                surface = Color(0xFF111C2C)
            )) {
                PocketPadApp(this) { controllerWebView = it }
            }
        }
    }

    @Deprecated("Deprecated in Android, retained for compatibility with older devices")
    override fun onBackPressed() {
        val view = controllerWebView
        if (view?.canGoBack() == true) view.goBack() else super.onBackPressed()
    }
}

@Composable
private fun PocketPadApp(activity: ComponentActivity, onWebViewCreated: (WebView) -> Unit) {
    var serverAddress by remember { mutableStateOf("http://192.168.1.100:8765") }
    var connectedUrl by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var hidStatus by remember { mutableStateOf("Not checked yet. This test checks whether Android exposes the Bluetooth HID Device profile.") }
    var checking by remember { mutableStateOf(false) }
    var gamepadStatus by remember { mutableStateOf("Gamepad not registered yet.") }

    fun checkHidProfile() {
        val manager = activity.getSystemService(BluetoothManager::class.java)
        val adapter = manager?.adapter
        if (adapter == null) {
            hidStatus = "Bluetooth adapter not found on this phone."
            checking = false
            return
        }
        if (!adapter.isEnabled) {
            hidStatus = "Turn Bluetooth on in Android Settings, then run this test again."
            checking = false
            return
        }
        checking = true
        hidStatus = "Checking whether the phone exposes Bluetooth HID Device..."
        val handler = Handler(Looper.getMainLooper())
        val completed = java.util.concurrent.atomic.AtomicBoolean(false)
        val timeout = Runnable {
            if (completed.compareAndSet(false, true)) {
                checking = false
                hidStatus = "No HID Device profile response. This phone's software may not expose the required Bluetooth role."
            }
        }
        handler.postDelayed(timeout, 6000)
        val listener = object : BluetoothProfile.ServiceListener {
            override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) {
                if (profile == BluetoothProfile.HID_DEVICE && proxy is BluetoothHidDevice) {
                    if (completed.compareAndSet(false, true)) {
                        handler.removeCallbacks(timeout)
                        checking = false
                        hidStatus = "HID Device service connected and available. This confirms Android exposed the profile service; PocketPad still needs to register as a gamepad and test TV pairing."
                        (activity as? MainActivity)?.retainHidDeviceProxy(proxy)
                    }
                }
            }

            override fun onServiceDisconnected(profile: Int) {
                if (profile == BluetoothProfile.HID_DEVICE) {
                    checking = false
                    hidStatus = "HID Device service disconnected. Try the test again after toggling Bluetooth."
                }
            }
        }
        try {
            val accepted = adapter.getProfileProxy(activity, listener, BluetoothProfile.HID_DEVICE)
            if (!accepted && completed.compareAndSet(false, true)) {
                handler.removeCallbacks(timeout)
                checking = false
                hidStatus = "Android rejected the HID Device profile request. The manufacturer Bluetooth stack may not support this role."
            }
        } catch (security: SecurityException) {
            handler.removeCallbacks(timeout)
            completed.set(true)
            checking = false
            hidStatus = "Bluetooth permission was not granted. Allow Nearby devices and run the test again."
        } catch (exception: Exception) {
            handler.removeCallbacks(timeout)
            completed.set(true)
            checking = false
            hidStatus = "HID profile check failed: ${exception.javaClass.simpleName}"
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) checkHidProfile()
        else hidStatus = "Nearby devices permission is required to test Bluetooth HID support."
    }

    Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF080D16)) {
        val url = connectedUrl
        if (url == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(
                    modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth().padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text("POCKETPAD", color = Color(0xFF61E7D4), style = MaterialTheme.typography.headlineMedium)
                    Text("Choose your connection mode", color = Color.White)
                    Text("TV MODE · Bluetooth HID compatibility test", color = Color(0xFF61E7D4))
                    Text(hidStatus, color = Color(0xFFB7C5D8))
                    Button(
                        enabled = !checking,
                        onClick = {
                            if (activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED) {
                                checkHidProfile()
                            } else {
                                permissionLauncher.launch(Manifest.permission.BLUETOOTH_CONNECT)
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text(if (checking) "CHECKING..." else "CHECK TV MODE SUPPORT") }

                    Button(onClick = { (activity as? MainActivity)?.registerGamepad { gamepadStatus = it } }, modifier = Modifier.fillMaxWidth()) { Text("REGISTER BLUETOOTH GAMEPAD") }
                    Text(gamepadStatus, color = Color(0xFFB7C5D8))
                    Text("After registration, open LG TV Bluetooth controller pairing and look for PocketPad Gamepad.", color = Color(0xFFB7C5D8))
                    Text("PC MODE · Existing Windows controller", color = Color(0xFF61E7D4))
                    OutlinedTextField(
                        value = serverAddress,
                        onValueChange = { serverAddress = it },
                        label = { Text("Windows PC address") },
                        placeholder = { Text("http://192.168.1.20:8765") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                        modifier = Modifier.fillMaxWidth()
                    )
                    error?.let { Text(it, color = Color(0xFFFF9BA7)) }
                    Button(onClick = {
                        val candidate = serverAddress.trim().trimEnd('/')
                        val normalized = if (candidate.startsWith("http://") || candidate.startsWith("https://")) candidate else "http://$candidate"
                        val valid = android.util.Patterns.WEB_URL.matcher(normalized).matches()
                        if (valid) {
                            error = null
                            connectedUrl = normalized
                        } else {
                            error = "Enter a valid PC address, including its port."
                        }
                    }, modifier = Modifier.fillMaxWidth()) { Text("OPEN PC CONTROLLER") }
                }
            }
        } else {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    WebView(context).apply {
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.loadsImagesAutomatically = true
                        settings.mediaPlaybackRequiresUserGesture = true
                        isVerticalScrollBarEnabled = false
                        isHorizontalScrollBarEnabled = false
                        webChromeClient = WebChromeClient()
                        webViewClient = object : WebViewClient() {
                            override fun onReceivedError(
                                view: WebView,
                                request: WebResourceRequest,
                                error: WebResourceError
                            ) {
                                if (request.isForMainFrame) {
                                    connectedUrl = null
                                    view.stopLoading()
                                }
                            }
                        }
                        loadUrl(url)
                        onWebViewCreated(this)
                    }
                },
                update = { view -> onWebViewCreated(view) }
            )
            BackHandler(enabled = true) {
                connectedUrl = null
            }
        }
    }
}
