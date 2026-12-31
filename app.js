(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const connectPanel = $('#connectPanel');
  const controller = $('#controller');
  const form = $('#connectForm');
  const pinInput = $('#pinInput');
  const connectMessage = $('#connectMessage');
  const connectionState = $('#connectionState');
  const connectionText = $('#connectionText');
  const disconnectButton = $('#disconnectButton');
  const hapticsButton = $('#hapticsButton');
  const fullscreenButton = $('#fullscreenButton');
  const latencyValue = $('#latencyValue');
  const centerLatency = $('#centerLatency');

  let socket = null;
  let authorized = false;
  let activePin = '';
  let reconnectTimer = 0;
  let heartbeatTimer = 0;
  let sendFrame = 0;
  let reconnectAttempts = 0;
  let hapticsEnabled = true;
  let manuallyDisconnected = false;

  const state = {
    buttons: new Set(),
    axes: { lx: 0, ly: 0, rx: 0, ry: 0 },
    triggers: { lt: 0, rt: 0 }
  };
  const buttonPointers = new Map();
  const triggerPointers = new Map();

  function setConnection(mode, label) {
    connectionState.classList.toggle('connected', mode === 'connected');
    connectionState.classList.toggle('connecting', mode === 'connecting');
    connectionText.textContent = label;
  }

  function showMessage(message, isError = false) {
    connectMessage.textContent = message;
    connectMessage.classList.toggle('error', isError);
  }

  function vibrate(duration = 8) {
    if (hapticsEnabled && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(duration); } catch (_) { /* Haptics are optional. */ }
    }
  }

  function currentPacket() {
    return {
      type: 'input',
      buttons: Array.from(state.buttons),
      axes: { ...state.axes },
      triggers: { ...state.triggers }
    };
  }

  function sendPacket() {
    if (socket && socket.readyState === WebSocket.OPEN && authorized) {
      try { socket.send(JSON.stringify(currentPacket())); } catch (_) { /* Close handler recovers. */ }
    }
  }

  function queueSend() {
    if (sendFrame) return;
    sendFrame = requestAnimationFrame(() => {
      sendFrame = 0;
      sendPacket();
    });
  }

  function clearHeartbeat() {
    if (heartbeatTimer) window.clearInterval(heartbeatTimer);
    heartbeatTimer = 0;
  }

  function startHeartbeat(currentSocket) {
    clearHeartbeat();
    heartbeatTimer = window.setInterval(() => {
      if (socket !== currentSocket || currentSocket.readyState !== WebSocket.OPEN || !authorized) return;
      const sentAt = performance.now();
      try {
        currentSocket.send(JSON.stringify({ type: 'heartbeat', sentAt }));
      } catch (_) {
        // The WebSocket close event handles recovery.
      }
    }, 2000);
  }

  function updateLatency(value) {
    const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : null;
    const label = safe === null ? '-- ms' : safe + ' ms';
    latencyValue.textContent = label;
    centerLatency.textContent = safe === null ? '--' : String(safe);
    const unit = document.createElement('small');
    unit.textContent = 'ms';
    centerLatency.appendChild(unit);
    latencyValue.title = safe === null ? 'Waiting for latency sample' : 'Round-trip: ' + safe + ' milliseconds';
  }

  function clearVisualPresses() {
    $$('.is-down').forEach((element) => element.classList.remove('is-down'));
    $$('[aria-pressed="true"]', controller).forEach((element) => element.setAttribute('aria-pressed', 'false'));
  }

  function resetLocalState() {
    state.buttons.clear();
    Object.keys(state.axes).forEach((key) => { state.axes[key] = 0; });
    Object.keys(state.triggers).forEach((key) => { state.triggers[key] = 0; });
    buttonPointers.clear();
    triggerPointers.clear();
    clearVisualPresses();
    $$('.stick-knob').forEach((knob) => { knob.style.transform = 'translate(-50%, -50%)'; });
  }

  function returnToPairing(message, isError = false) {
    controller.hidden = true;
    connectPanel.hidden = false;
    setConnection('disconnected', 'NOT CONNECTED');
    showMessage(message, isError);
    updateLatency(null);
  }

  function disconnect(manual = true) {
    manuallyDisconnected = manual;
    clearTimeout(reconnectTimer);
    reconnectTimer = 0;
    clearHeartbeat();
    authorized = false;
    resetLocalState();
    if (socket) {
      const old = socket;
      socket = null;
      try { old.close(1000, 'User disconnected'); } catch (_) { /* Already closed. */ }
    }
    activePin = '';
    reconnectAttempts = 0;
    returnToPairing('Disconnected. Enter the PC PIN to reconnect.');
  }

  function scheduleReconnect() {
    if (manuallyDisconnected || !activePin || reconnectAttempts >= 4) {
      activePin = '';
      returnToPairing('Connection lost. Check the PC and Wi-Fi, then enter the current PIN.', true);
      return;
    }
    const delays = [700, 1400, 2600, 4000];
    const delay = delays[reconnectAttempts] || 4000;
    reconnectAttempts += 1;
    setConnection('connecting', 'RECONNECTING');
    showMessage('Wi-Fi link interrupted. Reconnecting…');
    reconnectTimer = window.setTimeout(() => connect(activePin, true), delay);
  }

  function connect(pin, isReconnect = false) {
    clearTimeout(reconnectTimer);
    reconnectTimer = 0;
    manuallyDisconnected = false;

    if (socket) {
      const old = socket;
      socket = null;
      try { old.close(1000, 'Replacing connection'); } catch (_) { /* Ignore old socket. */ }
    }

    activePin = pin;
    authorized = false;
    setConnection('connecting', isReconnect ? 'RECONNECTING' : 'CONNECTING');
    showMessage(isReconnect ? 'Restoring the controller link…' : 'Connecting to your PC…');

    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const port = location.port || '8765';
    const current = new WebSocket(protocol + '//' + location.hostname + ':' + port + '/ws');
    socket = current;

    current.addEventListener('open', () => {
      if (socket !== current) return;
      try {
        current.send(JSON.stringify({ type: 'auth', pin }));
      } catch (_) {
        showMessage('Could not send the pairing code. Reconnect and try again.', true);
      }
    });

    current.addEventListener('message', (event) => {
      if (socket !== current) return;
      let message;
      try { message = JSON.parse(event.data); } catch (_) { return; }

      if (message.type === 'auth') {
        if (message.ok) {
          authorized = true;
          reconnectAttempts = 0;
          connectPanel.hidden = true;
          controller.hidden = false;
          setConnection('connected', 'PC CONNECTED');
          showMessage('Connected.');
          startHeartbeat(current);
          sendPacket();
          vibrate(18);
        } else {
          authorized = false;
          activePin = '';
          returnToPairing(message.message || 'Pairing was rejected. Check the PIN.', true);
          try { current.close(1008, 'Pairing rejected'); } catch (_) { /* Ignore. */ }
        }
      } else if (message.type === 'pong' && Number.isFinite(message.sentAt)) {
        updateLatency(performance.now() - message.sentAt);
      } else if (message.type === 'error') {
        showMessage(message.message || 'The PC reported an input error.', true);
      }
    });

    current.addEventListener('close', () => {
      if (socket !== current) return;
      socket = null;
      clearHeartbeat();
      const wasAuthorized = authorized;
      authorized = false;
      resetLocalState();
      if (wasAuthorized && !manuallyDisconnected) {
        scheduleReconnect();
      } else if (!manuallyDisconnected && activePin) {
        activePin = '';
        returnToPairing('Could not connect. Check the PIN and make sure both devices share the same Wi-Fi.', true);
      } else if (manuallyDisconnected) {
        returnToPairing('Disconnected. Enter the PC PIN to reconnect.');
      }
    });

    current.addEventListener('error', () => {
      if (socket === current) showMessage('Could not reach the PC. Check its IP address and Wi-Fi.', true);
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const pin = pinInput.value.trim();
    if (!/^\d{6}$/.test(pin)) {
      showMessage('Enter the six-digit PIN shown in the PC terminal.', true);
      pinInput.focus();
      return;
    }
    connect(pin);
  });

  disconnectButton.addEventListener('click', () => disconnect(true));

  hapticsButton.addEventListener('click', () => {
    hapticsEnabled = !hapticsEnabled;
    hapticsButton.setAttribute('aria-pressed', String(hapticsEnabled));
    hapticsButton.title = hapticsEnabled ? 'Turn haptic feedback off' : 'Turn haptic feedback on';
    vibrate(12);
  });

  fullscreenButton.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch (_) {
      showMessage('Fullscreen is not available in this browser.', true);
    }
  });

  function pressButton(button, pointerId) {
    const name = button.dataset.button;
    if (!name) return;
    let pointers = buttonPointers.get(button);
    if (!pointers) {
      pointers = new Set();
      buttonPointers.set(button, pointers);
    }
    if (pointers.has(pointerId)) return;
    pointers.add(pointerId);
    state.buttons.add(name);
    button.classList.add('is-down');
    button.setAttribute('aria-pressed', 'true');
    queueSend();
    vibrate(7);
  }

  function releaseButton(button, pointerId) {
    const name = button.dataset.button;
    const pointers = buttonPointers.get(button);
    if (!pointers || !pointers.has(pointerId)) return;
    pointers.delete(pointerId);
    if (pointers.size === 0) {
      buttonPointers.delete(button);
      state.buttons.delete(name);
      button.classList.remove('is-down');
      button.setAttribute('aria-pressed', 'false');
    }
    queueSend();
  }

  $$('[data-button]').forEach((button) => {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      try { button.setPointerCapture(event.pointerId); } catch (_) { /* Optional. */ }
      pressButton(button, event.pointerId);
    });
    const release = (event) => {
      event.preventDefault();
      releaseButton(button, event.pointerId);
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => button.addEventListener(name, release));
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  });

  $$('[data-trigger]').forEach((button) => {
    const name = button.dataset.trigger;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      try { button.setPointerCapture(event.pointerId); } catch (_) { /* Optional. */ }
      let pointers = triggerPointers.get(name);
      if (!pointers) {
        pointers = new Set();
        triggerPointers.set(name, pointers);
      }
      pointers.add(event.pointerId);
      state.triggers[name] = 1;
      button.classList.add('is-down');
      button.setAttribute('aria-pressed', 'true');
      queueSend();
      vibrate(7);
    });
    const release = (event) => {
      event.preventDefault();
      const pointers = triggerPointers.get(name);
      if (!pointers) return;
      pointers.delete(event.pointerId);
      if (pointers.size === 0) {
        triggerPointers.delete(name);
        state.triggers[name] = 0;
        button.classList.remove('is-down');
        button.setAttribute('aria-pressed', 'false');
      }
      queueSend();
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => button.addEventListener(name, release));
  });

  $$('[data-stick]').forEach((stick) => {
    const side = stick.dataset.stick;
    const xKey = side === 'left' ? 'lx' : 'rx';
    const yKey = side === 'left' ? 'ly' : 'ry';
    const knob = $('.stick-knob', stick);
    let activePointer = null;

    function moveStick(event) {
      const rect = stick.getBoundingClientRect();
      const radius = Math.min(rect.width, rect.height) * .34;
      let x = (event.clientX - (rect.left + rect.width / 2)) / radius;
      let y = (event.clientY - (rect.top + rect.height / 2)) / radius;
      const length = Math.hypot(x, y);
      if (length > 1) {
        x /= length;
        y /= length;
      }
      if (Math.hypot(x, y) < .075) {
        x = 0;
        y = 0;
      }
      state.axes[xKey] = Number(x.toFixed(3));
      state.axes[yKey] = Number((-y).toFixed(3));
      knob.style.transform = 'translate(calc(-50% + ' + (x * radius) + 'px), calc(-50% + ' + (y * radius) + 'px))';
      queueSend();
    }

    stick.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      activePointer = event.pointerId;
      try { stick.setPointerCapture(event.pointerId); } catch (_) { /* Optional. */ }
      moveStick(event);
    });
    stick.addEventListener('pointermove', (event) => {
      if (activePointer === event.pointerId) moveStick(event);
    });
    const releaseStick = (event) => {
      if (activePointer !== event.pointerId) return;
      activePointer = null;
      state.axes[xKey] = 0;
      state.axes[yKey] = 0;
      knob.style.transform = 'translate(-50%, -50%)';
      queueSend();
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => stick.addEventListener(name, releaseStick));
  });

  function releaseEverything() {
    resetLocalState();
    sendPacket();
  }

  window.addEventListener('blur', releaseEverything);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseEverything();
  });
  window.addEventListener('pagehide', () => {
    resetLocalState();
    sendPacket();
  });

  pinInput.addEventListener('input', () => {
    pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 6);
  });

  updateLatency(null);

  // Installable app support. Service workers are available on secure origins.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // The controller remains usable if the browser blocks service workers on local HTTP.
    });
  }
})();