(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  const { Constants, Storage, Logger, clampKeepLastN, clampTrimThreshold } = root.ChatTrim || {};

  if (!Constants || !Storage || !Logger || !clampKeepLastN || !clampTrimThreshold) {
    return;
  }

  const ui = {
    enabledToggle: document.getElementById("enabledToggle"),
    autoRunToggle: document.getElementById("autoRunToggle"),
    widgetEnabledToggle: document.getElementById("widgetEnabledToggle"),
    widgetCompactToggle: document.getElementById("widgetCompactToggle"),
    widgetPositionSelect: document.getElementById("widgetPositionSelect"),
    trimModeSelect: document.getElementById("trimModeSelect"),
    keepLastInput: document.getElementById("keepLastInput"),
    thresholdInput: document.getElementById("thresholdInput"),
    debugToggle: document.getElementById("debugToggle"),
    themeSelect: document.getElementById("themeSelect"),
    presetRow: document.getElementById("presetRow"),
    statTotal: document.getElementById("statTotal"),
    statVisible: document.getElementById("statVisible"),
    statHidden: document.getElementById("statHidden"),
    statusLine: document.getElementById("statusLine"),
    saveBtn: document.getElementById("saveBtn"),
    trimNowBtn: document.getElementById("trimNowBtn"),
    restoreBtn: document.getElementById("restoreBtn"),
    pauseBtn: document.getElementById("pauseBtn"),
    feedbackLine: document.getElementById("feedbackLine")
  };

  const state = {
    settings: { ...Constants.DEFAULT_SETTINGS },
    pageStatus: null
  };

  const logger = Logger.createLogger("popup", () => state.settings.debug);

  function setFeedback(message, isError = false) {
    ui.feedbackLine.textContent = message || "";
    ui.feedbackLine.classList.toggle("error", Boolean(isError));
  }

  function setStatusLine(message) {
    ui.statusLine.textContent = message;
  }

  function writeSettingsForm(settings) {
    ui.enabledToggle.checked = settings.enabled;
    ui.autoRunToggle.checked = settings.autoRun;
    ui.widgetEnabledToggle.checked = settings.widgetEnabled;
    ui.widgetCompactToggle.checked = settings.widgetCompact;
    ui.widgetPositionSelect.value = settings.widgetPosition;
    ui.trimModeSelect.value = settings.trimMode;
    ui.keepLastInput.value = String(settings.keepLastN);
    ui.thresholdInput.value = String(settings.trimThreshold);
    ui.debugToggle.checked = settings.debug;
    ui.themeSelect.value = settings.theme;

    setWidgetControlState(settings.widgetEnabled);
    highlightPreset(settings.keepLastN);
  }

  function readSettingsForm() {
    const keepLastN = clampKeepLastN(ui.keepLastInput.value);
    const threshold = Math.max(keepLastN, clampTrimThreshold(ui.thresholdInput.value));

    return {
      enabled: ui.enabledToggle.checked,
      autoRun: ui.autoRunToggle.checked,
      widgetEnabled: ui.widgetEnabledToggle.checked,
      widgetCompact: ui.widgetCompactToggle.checked,
      widgetPosition: ui.widgetPositionSelect.value,
      trimMode: ui.trimModeSelect.value,
      keepLastN,
      trimThreshold: threshold,
      debug: ui.debugToggle.checked,
      theme: ui.themeSelect.value
    };
  }

  function highlightPreset(value) {
    const numberValue = Number.parseInt(value, 10);
    const buttons = Array.from(ui.presetRow.querySelectorAll("button[data-preset]"));

    for (const button of buttons) {
      const preset = Number.parseInt(button.dataset.preset, 10);
      button.classList.toggle("is-active", preset === numberValue);
    }
  }

  function setWidgetControlState(enabled) {
    ui.widgetCompactToggle.disabled = !enabled;
    ui.widgetPositionSelect.disabled = !enabled;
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
      return { ok: false, error: "Open an active chat.openai.com or chatgpt.com tab." };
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

  function applyStatus(status) {
    state.pageStatus = status || null;

    const stats = status?.stats || {
      totalMessages: 0,
      visibleMessages: 0,
      hiddenMessages: 0
    };

    ui.statTotal.textContent = String(stats.totalMessages ?? 0);
    ui.statVisible.textContent = String(stats.visibleMessages ?? 0);
    ui.statHidden.textContent = String(stats.hiddenMessages ?? 0);

    const stateLabel = status
      ? status.streaming
        ? "Streaming"
        : status.paused
          ? "Paused"
          : status.enabled
            ? "Active"
            : "Disabled"
      : "Not connected";

    const mode = status?.trimMode || state.settings.trimMode;
    const keep = status?.keepLastN || state.settings.keepLastN;
    const threshold = status?.trimThreshold || state.settings.trimThreshold;

    setStatusLine(
      `${stateLabel} | mode: ${mode} | keep ${keep} | threshold ${threshold}`
    );

    ui.pauseBtn.textContent = status?.paused ? "Resume" : "Pause";
  }

  async function refreshStatus() {
    state.settings = await Storage.getSettings();
    writeSettingsForm(state.settings);

    const response = await sendToActiveChatTab({ type: Constants.MESSAGE_TYPES.GET_STATUS });
    if (!response.ok) {
      applyStatus(null);
      setStatusLine(
        `Configured: ${state.settings.trimMode}, keep ${state.settings.keepLastN}, threshold ${state.settings.trimThreshold}.`
      );
      return;
    }

    applyStatus(response.status || null);
  }

  async function saveSettings() {
    const form = readSettingsForm();
    const saved = await Storage.setSettings(form);
    state.settings = saved;
    writeSettingsForm(saved);

    await sendToActiveChatTab({ type: Constants.MESSAGE_TYPES.SETTINGS_UPDATED });

    setFeedback("Settings saved.");
    await refreshStatus();
  }

  async function runAction(type) {
    const response = await sendToActiveChatTab({ type });
    if (!response.ok) {
      setFeedback(response.error || "Action failed.", true);
      return;
    }

    setFeedback("Action completed.");
    applyStatus(response.status || null);
  }

  function bindEvents() {
    const settingInputs = [
      ui.enabledToggle,
      ui.autoRunToggle,
      ui.widgetEnabledToggle,
      ui.widgetCompactToggle,
      ui.widgetPositionSelect,
      ui.trimModeSelect,
      ui.keepLastInput,
      ui.thresholdInput,
      ui.debugToggle,
      ui.themeSelect
    ];

    for (const input of settingInputs) {
      input.addEventListener("input", () => {
        if (input === ui.widgetEnabledToggle) {
          setWidgetControlState(ui.widgetEnabledToggle.checked);
        }
        if (input === ui.keepLastInput) {
          highlightPreset(input.value);
        }
        setFeedback("Unsaved changes.");
      });
    }

    ui.presetRow.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLButtonElement)) {
        return;
      }

      const preset = Number.parseInt(target.dataset.preset || "", 10);
      if (!Number.isFinite(preset)) {
        return;
      }

      ui.keepLastInput.value = String(clampKeepLastN(preset));
      highlightPreset(preset);
      setFeedback("Preset selected. Save to apply.");
    });

    ui.saveBtn.addEventListener("click", () => {
      saveSettings().catch((error) => {
        logger.error("save failed", error);
        setFeedback(`Save failed: ${String(error)}`, true);
      });
    });

    ui.trimNowBtn.addEventListener("click", () => {
      runAction(Constants.MESSAGE_TYPES.TRIM_NOW).catch((error) => {
        setFeedback(`Trim failed: ${String(error)}`, true);
      });
    });

    ui.restoreBtn.addEventListener("click", () => {
      runAction(Constants.MESSAGE_TYPES.RESTORE_ALL).catch((error) => {
        setFeedback(`Restore failed: ${String(error)}`, true);
      });
    });

    ui.pauseBtn.addEventListener("click", () => {
      runAction(Constants.MESSAGE_TYPES.TOGGLE_PAUSE).catch((error) => {
        setFeedback(`Pause toggle failed: ${String(error)}`, true);
      });
    });
  }

  async function init() {
    state.settings = await Storage.getSettings();
    writeSettingsForm(state.settings);
    bindEvents();
    await refreshStatus();
  }

  init().catch((error) => {
    logger.error("popup init failed", error);
    setFeedback(`Initialization failed: ${String(error)}`, true);
  });
})();
