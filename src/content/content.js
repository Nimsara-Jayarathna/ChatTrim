(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants, Storage, DomUtils, Streaming, DomTrimmer, WidgetOverlay, Logger } = root.ChatTrim;
  if (!Constants || !Storage || !DomUtils || !Streaming || !DomTrimmer || !WidgetOverlay || !Logger) {
    return;
  }

  if (!DomUtils.isChatPage()) {
    return;
  }

  const state = {
    settings: { ...Constants.DEFAULT_SETTINGS },
    paused: false,
    chatReady: false,
    trimTimer: null,
    observer: null,
    storageUnsubscribe: null,
    urlPollTimer: null,
    lastUrl: window.location.href,
    trimmer: null,
    widget: null
  };

  const logger = Logger.createLogger("content", () => state.settings.debug);

  function getStreamingStatus() {
    return Streaming.getStreamingStatus();
  }

  function getThemeClass() {
    return DomUtils.resolveThemeClass(state.settings.theme);
  }

  function shouldAutoTrim() {
    return state.settings.enabled && state.settings.autoRun && !state.paused;
  }

  function getStatusPayload() {
    const streaming = getStreamingStatus();
    const trimmerStatus = state.trimmer ? state.trimmer.getStatus() : {};

    return {
      enabled: state.settings.enabled,
      autoRun: state.settings.autoRun,
      paused: state.paused,
      streaming: streaming.active,
      streamingReason: streaming.reason,
      trimMode: state.settings.trimMode,
      keepLastN: state.settings.keepLastN,
      trimThreshold: state.settings.trimThreshold,
      widgetEnabled: state.settings.widgetEnabled,
      widgetCompact: state.settings.widgetCompact,
      widgetPosition: state.settings.widgetPosition,
      chatReady: state.chatReady,
      ...trimmerStatus
    };
  }

  function updateWidget() {
    if (!state.widget) {
      return;
    }

    if (!state.settings.widgetEnabled) {
      state.widget.unmount();
      return;
    }

    if (!document.body) {
      return;
    }

    state.widget.mount();
    state.widget.update({
      enabled: state.settings.enabled,
      paused: state.paused,
      streaming: getStreamingStatus().active,
      mode: state.settings.trimMode,
      widgetCompact: state.settings.widgetCompact,
      widgetPosition: state.settings.widgetPosition,
      themeClass: getThemeClass(),
      stats: state.trimmer ? state.trimmer.getStats() : undefined
    });
  }

  function scheduleTrim(reason, delayMs = Constants.TRIM_DEBOUNCE_MS) {
    if (state.trimTimer) {
      clearTimeout(state.trimTimer);
    }

    state.trimTimer = window.setTimeout(() => {
      state.trimTimer = null;
      runTrim({ reason });
    }, delayMs);
  }

  function runTrim({
    reason,
    force = false,
    resetManualExpand = false,
    allowDuringStreaming = false
  } = {}) {
    if (!state.chatReady || !state.trimmer) {
      return { skipped: true, details: "chat-not-ready" };
    }

    if (!state.settings.enabled) {
      return { skipped: true, details: "disabled" };
    }

    if (state.paused && !force) {
      return { skipped: true, details: "paused" };
    }

    if (!state.settings.autoRun && !force) {
      return { skipped: true, details: "autorun-disabled" };
    }

    const streaming = getStreamingStatus();
    // Avoid DOM mutations during active generation to prevent interfering with the current turn.
    if (streaming.active && !allowDuringStreaming) {
      scheduleTrim("streaming-settle", Constants.STREAMING_SETTLE_DELAY_MS);
      updateWidget();
      return { skipped: true, details: "streaming" };
    }

    const result = state.trimmer.trimNow({
      reason,
      force,
      resetManualExpand,
      allowDuringStreaming
    });
    updateWidget();
    return result;
  }

  function restoreAll({ includeRemoved = true } = {}) {
    if (!state.trimmer) {
      return { restored: 0, removedRestored: 0 };
    }

    const result = state.trimmer.restoreAll({ includeRemoved });
    updateWidget();
    return result;
  }

  function setPaused(nextPaused) {
    state.paused = Boolean(nextPaused);
    if (!state.paused && shouldAutoTrim()) {
      scheduleTrim("resume", 120);
    }
    updateWidget();
  }

  function applySettings(nextSettings) {
    state.settings = { ...state.settings, ...nextSettings };

    if (state.trimmer) {
      state.trimmer.updateSettings(state.settings);
    }

    if (!state.settings.enabled && state.trimmer) {
      state.trimmer.restoreAll({ includeRemoved: true, silent: true });
    }

    updateWidget();

    if (shouldAutoTrim()) {
      scheduleTrim("settings-updated", 180);
    }
  }

  function onMutations(mutations) {
    if (!shouldAutoTrim()) {
      return;
    }

    if (!DomUtils.hasRelevantMutation(mutations)) {
      return;
    }

    if (getStreamingStatus().active) {
      scheduleTrim("streaming-settle", Constants.STREAMING_SETTLE_DELAY_MS);
      return;
    }

    scheduleTrim("dom-mutation");
  }

  function startObserver() {
    if (!document.body) {
      window.addEventListener(
        "DOMContentLoaded",
        () => {
          startObserver();
        },
        { once: true }
      );
      return;
    }

    if (state.observer) {
      state.observer.disconnect();
    }

    state.observer = new MutationObserver(onMutations);
    state.observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "data-testid", "aria-busy"]
    });
  }

  function handleRouteChange() {
    if (!state.trimmer) {
      return;
    }

    state.paused = false;
    state.trimmer.resetExpansion();
    state.trimmer.restoreAll({ includeRemoved: true, silent: true });

    state.chatReady = false;
    DomUtils.waitForChatRoot().then((rootNode) => {
      state.chatReady = Boolean(rootNode);
      updateWidget();
      if (state.chatReady && shouldAutoTrim()) {
        scheduleTrim("route-change", 260);
      }
    });
  }

  function startUrlWatcher() {
    if (state.urlPollTimer) {
      clearInterval(state.urlPollTimer);
    }

    state.urlPollTimer = window.setInterval(() => {
      const current = window.location.href;
      if (current === state.lastUrl) {
        return;
      }

      logger.log("route change", { from: state.lastUrl, to: current });
      state.lastUrl = current;
      handleRouteChange();
    }, Constants.URL_POLL_MS);
  }

  function attachRuntimeListener() {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || typeof message.type !== "string") {
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.GET_STATUS) {
        sendResponse({ ok: true, status: getStatusPayload() });
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.TRIM_NOW) {
        const result = runTrim({
          reason: "manual",
          force: true,
          resetManualExpand: true,
          allowDuringStreaming: false
        });
        sendResponse({ ok: true, result, status: getStatusPayload() });
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.RESTORE_ALL) {
        const result = restoreAll({ includeRemoved: true });
        sendResponse({ ok: true, result, status: getStatusPayload() });
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.TOGGLE_PAUSE) {
        setPaused(!state.paused);
        sendResponse({ ok: true, paused: state.paused, status: getStatusPayload() });
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.SETTINGS_UPDATED) {
        Storage.getSettings()
          .then((settings) => {
            applySettings(settings);
            sendResponse({ ok: true, status: getStatusPayload() });
          })
          .catch((error) => {
            sendResponse({ ok: false, error: String(error) });
          });
        return true;
      }

      return false;
    });
  }

  function initializeWidget() {
    state.widget = new WidgetOverlay({
      logger,
      onTrim: () => {
        runTrim({
          reason: "widget",
          force: true,
          resetManualExpand: true,
          allowDuringStreaming: false
        });
      },
      onRestore: () => {
        restoreAll({ includeRemoved: true });
      },
      onTogglePause: () => {
        setPaused(!state.paused);
      }
    });

    if (document.body) {
      updateWidget();
    } else {
      window.addEventListener(
        "DOMContentLoaded",
        () => {
          updateWidget();
        },
        { once: true }
      );
    }
  }

  async function init() {
    state.settings = await Storage.getSettings();

    state.trimmer = new DomTrimmer({
      logger,
      getStreamingStatus
    });

    state.trimmer.updateSettings(state.settings);
    initializeWidget();
    attachRuntimeListener();

    state.storageUnsubscribe = Storage.onSettingsChanged((settings) => {
      logger.log("settings changed from storage");
      applySettings(settings);
    });

    startObserver();
    startUrlWatcher();

    const chatRoot = await DomUtils.waitForChatRoot();
    state.chatReady = Boolean(chatRoot);

    applySettings(state.settings);
    updateWidget();

    if (state.chatReady && shouldAutoTrim()) {
      scheduleTrim("initial", 220);
    }
  }

  window.addEventListener("beforeunload", () => {
    if (state.observer) {
      state.observer.disconnect();
    }
    if (state.storageUnsubscribe) {
      state.storageUnsubscribe();
    }
    if (state.urlPollTimer) {
      clearInterval(state.urlPollTimer);
    }
    if (state.trimTimer) {
      clearTimeout(state.trimTimer);
    }
  });

  init().catch((error) => {
    logger.error("failed to initialize content script", error);
  });
})();
