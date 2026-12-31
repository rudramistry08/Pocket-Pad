package com.rudramistry.pocketpad

import android.content.pm.ActivityInfo
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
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
                PocketPadApp { controllerWebView = it }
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
private fun PocketPadApp(onWebViewCreated: (WebView) -> Unit) {
    var serverAddress by remember { mutableStateOf("http://192.168.1.100:8765") }
    var connectedUrl by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF080D16)) {
        val url = connectedUrl
        if (url == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(
                    modifier = Modifier.widthIn(max = 480.dp).fillMaxWidth().padding(24.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text("POCKETPAD", color = Color(0xFF61E7D4), style = MaterialTheme.typography.headlineMedium)
                    Text("Connect to your Windows PC", color = Color.White)
                    OutlinedTextField(
                        value = serverAddress,
                        onValueChange = { serverAddress = it },
                        label = { Text("PC address") },
                        placeholder = { Text("http://192.168.1.20:8765") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text(
                        "Start Run.bat on your PC first. Enter the address printed in its terminal. Your phone and PC must use the same Wi-Fi.",
                        color = Color(0xFF9BAAC0)
                    )
                    error?.let { Text(it, color = Color(0xFFFF9BA7)) }
                    Button(onClick = {
                        val candidate = serverAddress.trim().trimEnd('/')
                        val normalized = if (candidate.startsWith("http://") || candidate.startsWith("https://")) candidate else "http://$candidate"
                        val hostIsValid = android.util.Patterns.WEB_URL.matcher(normalized).matches()
                        if (hostIsValid && (normalized.startsWith("http://") || normalized.startsWith("https://"))) {
                            error = null
                            connectedUrl = normalized
                        } else {
                            error = "Enter a valid PC address, including its port."
                        }
                    }) { Text("OPEN CONTROLLER") }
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
