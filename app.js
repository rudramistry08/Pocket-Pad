(() => {
  'use strict';

  const connectPanel = document.getElementById('connectPanel');
  const controller = document.getElementById('controller');
  const form = document.getElementById('connectForm');
  const pinInput = document.getElementById('pinInput');
  const connectMessage = document.getElementById('connectMessage');
  const connectionState = document.getElementById('connectionState');
  const connectionText = document.getElementById('connectionText');
  const disconnectButton = document.getElementById('disconnectButton');

  let socket = null;
  let authorized = false;
  let retryTimer = null;
  let animationFrame = 0;
  let lastPin = '';

  const state = {
    buttons: new Set(),
    axes: { lx: 0, ly: 0, rx: 0, ry: 0 },
    triggers: { lt: 0, rt: 0 },
  };

  function setConnection(connected, label) {
    connectionState.classList.toggle('connected', connected);
    connectionText.textContent = label;
  }

  function showMessage(message, isError = false) {
    connectMessage.textContent = message;
    connectMessage.classList.toggle('error', isError);
  }

  function packet() {
    return {
      type: 'input',
      buttons: Array.from(state.buttons),
      axes: { ...state.axes },
      triggers: { ...state.triggers },
    };
  }

  function sendNow() {
    if (socket && socket.readyState === WebSocket.OPEN && authorized) {
      socket.send(JSON.stringify(packet()));
    }
  }

  function scheduleSend() {
    if (animationFrame) return;
    animationFrame = requestAnimationFrame(() => {
      animationFrame = 0;
      sendNow();
    });
  }

  function resetLocalState() {
    state.buttons.clear();
    Object.keys(state.axes).forEach((key) => { state.axes[key] = 0; });
    Object.keys(state.triggers).forEach((key) => { state.triggers[key] = 0; });
    document.querySelectorAll('.is-down').forEach((button) => button.classList.remove('is-down'));
    document.querySelectorAll('.stick-knob').forEach((knob) => { knob.style.transform = 'translate(-50%, -50%)'; });
  }

  function disconnect(manual = true) {
    clearTimeout(retryTimer);
    authorized = false;
    resetLocalState();
    if (socket) {
      const oldSocket = socket;
      socket = null;
      try { oldSocket.close(); } catch (_) { /* already closed */ }
    }
    controller.hidden = true;
    connectPanel.hidden = false;
    setConnection(false, 'NOT CONNECTED');
    if (manual) showMessage('Disconnected. Enter the PC PIN to reconnect.');
  }

  function connect(pin) {
    clearTimeout(retryTimer);
    if (socket) {
      try { socket.close(); } catch (_) { /* ignore */ }
    }
    lastPin = pin;
    authorized = false;
    showMessage('Connecting to your PC…');
    setConnection(false, 'CONNECTING');

    const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsPort = location.port || '8765';
    const address = `${wsProtocol}//${location.hostname}:${wsPort}/ws`;
    socket = new WebSocket(address);

    socket.addEventListener('open', () => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'auth', pin }));
      }
    });

    socket.addEventListener('message', (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch (_) { return; }
      if (message.type === 'auth') {
        if (message.ok) {
          authorized = true;
          connectPanel.hidden = true;
          controller.hidden = false;
          setConnection(true, 'PC CONNECTED');
          sendNow();
        } else {
          showMessage(message.message || 'Could not connect.', true);
          if (socket) socket.close();
          setConnection(false, 'PAIRING FAILED');
        }
      } else if (message.type === 'error') {
        showMessage(message.message || 'Connection error.', true);
      }
    });

    socket.addEventListener('close', () => {
      const wasConnected = authorized;
      authorized = false;
      resetLocalState();
      if (socket && socket.readyState === WebSocket.CLOSED) socket = null;
      if (!controller.hidden) {
        controller.hidden = true;
        connectPanel.hidden = false;
        setConnection(false, 'CONNECTION LOST');
        showMessage(wasConnected ? 'Connection lost. Reconnect using the PIN.' : 'Could not connect. Check the PIN and Wi-Fi.', true);
      }
    });

    socket.addEventListener('error', () => {
      showMessage('Could not reach the PC. Check the address and Wi-Fi.', true);
      setConnection(false, 'CONNECTION ERROR');
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const pin = pinInput.value.trim();
    if (!/^\d{6}$/.test(pin)) {
      showMessage('Enter the 6-digit PIN shown on the PC.', true);
      pinInput.focus();
      return;
    }
    connect(pin);
  });

  disconnectButton.addEventListener('click', () => disconnect(true));

  // Hold buttons while a pointer is down. Pointer cancellation also releases them.
  document.querySelectorAll('[data-button]').forEach((button) => {
    const name = button.dataset.button;
    const down = (event) => {
      event.preventDefault();
      try { button.setPointerCapture(event.pointerId); } catch (_) { /* optional */ }
      state.buttons.add(name);
      button.classList.add('is-down');
      scheduleSend();
    };
    const up = (event) => {
      event.preventDefault();
      state.buttons.delete(name);
      button.classList.remove('is-down');
      scheduleSend();
    };
    button.addEventListener('pointerdown', down);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => button.addEventListener(name, up));
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  });

  // Triggers behave like a full analogue press while held.
  document.querySelectorAll('[data-trigger]').forEach((button) => {
    const trigger = button.dataset.trigger;
    const down = (event) => {
      event.preventDefault();
      try { button.setPointerCapture(event.pointerId); } catch (_) { /* optional */ }
      state.triggers[trigger] = 1;
      button.classList.add('is-down');
      scheduleSend();
    };
    const up = (event) => {
      event.preventDefault();
      state.triggers[trigger] = 0;
      button.classList.remove('is-down');
      scheduleSend();
    };
    button.addEventListener('pointerdown', down);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => button.addEventListener(name, up));
  });

  // Circular analogue sticks with a radial dead zone.
  document.querySelectorAll('[data-stick]').forEach((stick) => {
    const side = stick.dataset.stick;
    const xKey = side === 'left' ? 'lx' : 'rx';
    const yKey = side === 'left' ? 'ly' : 'ry';
    const knob = stick.querySelector('.stick-knob');
    let activePointer = null;

    function updateStick(event) {
      const rect = stick.getBoundingClientRect();
      const radius = Math.min(rect.width, rect.height) * 0.36;
      let x = (event.clientX - (rect.left + rect.width / 2)) / radius;
      let y = (event.clientY - (rect.top + rect.height / 2)) / radius;
      const length = Math.hypot(x, y);
      if (length > 1) { x /= length; y /= length; }
      const deadZone = 0.08;
      if (Math.hypot(x, y) < deadZone) { x = 0; y = 0; }
      state.axes[xKey] = Number(x.toFixed(3));
      state.axes[yKey] = Number((-y).toFixed(3));
      knob.style.transform = `translate(calc(-50% + ${x * radius}px), calc(-50% + ${y * radius}px))`;
      scheduleSend();
    }

    stick.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      activePointer = event.pointerId;
      try { stick.setPointerCapture(event.pointerId); } catch (_) { /* optional */ }
      updateStick(event);
    });
    stick.addEventListener('pointermove', (event) => {
      if (activePointer === event.pointerId) updateStick(event);
    });
    const release = (event) => {
      if (activePointer !== event.pointerId) return;
      activePointer = null;
      state.axes[xKey] = 0;
      state.axes[yKey] = 0;
      knob.style.transform = 'translate(-50%, -50%)';
      scheduleSend();
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((name) => stick.addEventListener(name, release));
  });

  // Never leave a key/button held if the browser is backgrounded or the tab is closed.
  window.addEventListener('blur', () => {
    resetLocalState();
    sendNow();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      resetLocalState();
      sendNow();
    }
  });
  window.addEventListener('pagehide', () => {
    resetLocalState();
    sendNow();
  });

  pinInput.addEventListener('input', () => {
    pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 6);
  });
})();
