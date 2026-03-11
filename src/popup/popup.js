(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  const { Constants, Storage, clampKeepLastN } = root.ChatTrim || {};

  if (!Constants || !Storage || !clampKeepLastN) {
    return;
  }

  const ui = {
    enabledToggle: document.getElementById("enabledToggle"),
    modeSelect: document.getElementById("modeSelect"),
    keepLastInput: document.getElementById("keepLastInput"),
    overlayToggle: document.getElementById("overlayToggle"),
    debugToggle: document.getElementById("debugToggle"),
    trimNowBtn: document.getElementById("trimNowBtn"),
    restoreBtn: document.getElementById("restoreBtn"),
    statusText: document.getElementById("statusText")
  };

  function setStatus(text) {
    ui.statusText.textContent = text;
  }

  function isChatUrl(url) {
    try {
      const parsed = new URL(url);
      return Constants.CHAT_HOSTS.some(
        (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
      );
    } catch {
      return false;
    }
  }

  function queryActiveTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(Array.isArray(tabs) ? tabs[0] : null);
      });
    });
  }

  async function sendToActiveChatTab(message) {
    const tab = await queryActiveTab();
    if (!tab || typeof tab.id !== "number" || !isChatUrl(tab.url || "")) {
      return { ok: false, error: "Open a chat.openai.com or chatgpt.com tab to use page actions." };
    }

    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tab.id, message, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, error: "No response from content script." });
      });
    });
  }

  function readFormSettings() {
    return {
      enabled: ui.enabledToggle.checked,
      trimMode: ui.modeSelect.value,
      keepLastN: clampKeepLastN(ui.keepLastInput.value),
      overlayEnabled: ui.overlayToggle.checked,
      debug: ui.debugToggle.checked
    };
  }

  function writeFormSettings(settings) {
    ui.enabledToggle.checked = Boolean(settings.enabled);
    ui.modeSelect.value = settings.trimMode;
    ui.keepLastInput.value = String(settings.keepLastN);
    ui.overlayToggle.checked = Boolean(settings.overlayEnabled);
    ui.debugToggle.checked = Boolean(settings.debug);
  }

  async function saveSettings() {
    const next = readFormSettings();
    await Storage.setSettings(next);
    await sendToActiveChatTab({ type: Constants.MESSAGE_TYPES.SETTINGS_UPDATED });
    setStatus("Settings saved.");
    await refreshStatus();
  }

  function bindAutoSaveEvents() {
    const inputs = [
      ui.enabledToggle,
      ui.modeSelect,
      ui.keepLastInput,
      ui.overlayToggle,
      ui.debugToggle
    ];

    for (const input of inputs) {
      const eventName = input === ui.keepLastInput ? "change" : "input";
      input.addEventListener(eventName, () => {
        saveSettings().catch((error) => {
          setStatus(`Error saving settings: ${error}`);
        });
      });
    }
  }

  async function refreshStatus() {
    const settings = await Storage.getSettings();
    writeFormSettings(settings);

    const response = await sendToActiveChatTab({ type: Constants.MESSAGE_TYPES.GET_STATUS });
    if (!response.ok) {
      setStatus(
        `Configured: ${settings.enabled ? "enabled" : "disabled"}, ${settings.trimMode}, keep ${settings.keepLastN}.`
      );
      return;
    }

    const status = response.status || {};
    const trimInfo = status.lastTrimResult || {};
    const pausedText = status.paused ? "paused" : "active";
    const when = trimInfo.timestamp
      ? new Date(trimInfo.timestamp).toLocaleTimeString()
      : "never";

    setStatus(
      `Page: ${status.enabled ? "enabled" : "disabled"}, ${pausedText}, ${status.mode}, keep ${status.keepLastN}. Last trim: ${trimInfo.trimmed || 0} (${when}).`
    );
  }

  async function runManualAction(type) {
    const response = await sendToActiveChatTab({ type });
    if (!response.ok) {
      setStatus(`Action failed: ${response.error || "unknown error"}`);
      return;
    }

    await refreshStatus();
  }

  async function init() {
    const settings = await Storage.getSettings();
    writeFormSettings(settings);
    bindAutoSaveEvents();

    ui.trimNowBtn.addEventListener("click", () => {
      runManualAction(Constants.MESSAGE_TYPES.TRIM_NOW).catch((error) => {
        setStatus(`Trim failed: ${error}`);
      });
    });

    ui.restoreBtn.addEventListener("click", () => {
      runManualAction(Constants.MESSAGE_TYPES.RESTORE).catch((error) => {
        setStatus(`Restore failed: ${error}`);
      });
    });

    await refreshStatus();
  }

  init().catch((error) => {
    setStatus(`Initialization failed: ${error}`);
  });
})();
