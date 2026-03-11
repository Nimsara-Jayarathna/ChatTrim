(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants, Storage, DomUtils, DomTrimmer, OverlayControl, createLogger } = root.ChatTrim;
  if (!Constants || !Storage || !DomUtils || !DomTrimmer || !OverlayControl || !createLogger) {
    return;
  }

  if (!DomUtils.isChatPage()) {
    return;
  }

  const state = {
    settings: { ...Constants.DEFAULT_SETTINGS },
    paused: false,
    trimTimer: null,
    observer: null,
    unwatchStorage: null,
    urlPollTimer: null,
    lastUrl: window.location.href,
    trimmer: null,
    overlay: null
  };

  const logger = createLogger("content", () => state.settings.debug);

  function shouldRun() {
    return state.settings.enabled && !state.paused;
  }

  function scheduleTrim(reason, delay = Constants.TRIM_DEBOUNCE_MS) {
    if (state.trimTimer) {
      clearTimeout(state.trimTimer);
    }

    state.trimTimer = window.setTimeout(() => {
      state.trimTimer = null;
      executeTrim(reason);
    }, delay);
  }

  function getStatus() {
    return {
      enabled: state.settings.enabled,
      paused: state.paused,
      mode: state.settings.trimMode,
      keepLastN: state.settings.keepLastN,
      overlayEnabled: state.settings.overlayEnabled,
      debug: state.settings.debug,
      ...state.trimmer.getStatus()
    };
  }

  function updateOverlayStatus(extra = {}) {
    if (!state.overlay) {
      return;
    }

    state.overlay.setState({
      enabled: state.settings.enabled,
      paused: state.paused,
      mode: state.settings.trimMode,
      keepLastN: state.settings.keepLastN,
      ...extra
    });
  }

  function executeTrim(reason) {
    if (!shouldRun()) {
      return { skipped: true, details: "disabled-or-paused" };
    }

    const result = state.trimmer.trimNow({ reason });
    updateOverlayStatus({ lastResult: result });
    return result;
  }

  function restoreAll() {
    const result = state.trimmer.restoreAll({ includeRemoved: true });
    updateOverlayStatus();
    return result;
  }

  function setPaused(nextPaused) {
    state.paused = Boolean(nextPaused);
    if (!state.paused && state.settings.enabled) {
      scheduleTrim("resume", 150);
    }
    updateOverlayStatus();
  }

  function applySettings(nextSettings) {
    state.settings = { ...state.settings, ...nextSettings };
    state.trimmer.updateSettings(state.settings);

    if (state.settings.overlayEnabled) {
      state.overlay.mount();
    } else {
      state.overlay.unmount();
    }

    if (!state.settings.enabled) {
      restoreAll();
    } else if (!state.paused) {
      scheduleTrim("settings-updated", 200);
    }

    updateOverlayStatus();
  }

  function onMutations(mutations) {
    if (!shouldRun()) {
      return;
    }

    if (!DomUtils.hasRelevantMutation(mutations)) {
      return;
    }

    if (state.trimmer.isStreamingActive()) {
      scheduleTrim("streaming-settle", Constants.STREAMING_RETRY_MS);
      return;
    }

    scheduleTrim("dom-mutation");
  }

  function startObserver() {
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

  function startUrlWatcher() {
    if (state.urlPollTimer) {
      clearInterval(state.urlPollTimer);
    }

    state.urlPollTimer = window.setInterval(() => {
      const currentUrl = window.location.href;
      if (currentUrl === state.lastUrl) {
        return;
      }

      logger("route changed", { from: state.lastUrl, to: currentUrl });
      state.lastUrl = currentUrl;
      state.paused = false;

      state.trimmer.restoreAll({ includeRemoved: true, silent: true });
      state.trimmer.clearRemovedCache();
      updateOverlayStatus();

      if (state.settings.enabled) {
        scheduleTrim("route-change", 450);
      }
    }, Constants.URL_POLL_MS);
  }

  function attachRuntimeListener() {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || typeof message.type !== "string") {
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.TRIM_NOW) {
        try {
          const result = executeTrim("manual");
          sendResponse({ ok: true, result, status: getStatus() });
        } catch (error) {
          sendResponse({ ok: false, error: String(error) });
        }
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.RESTORE) {
        const result = restoreAll();
        sendResponse({ ok: true, result, status: getStatus() });
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.TOGGLE_PAUSE) {
        setPaused(!state.paused);
        sendResponse({ ok: true, paused: state.paused, status: getStatus() });
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.GET_STATUS) {
        sendResponse({ ok: true, status: getStatus() });
        return false;
      }

      if (message.type === Constants.MESSAGE_TYPES.SETTINGS_UPDATED) {
        Storage.getSettings()
          .then((settings) => {
            applySettings(settings);
            sendResponse({ ok: true, status: getStatus() });
          })
          .catch((error) => {
            sendResponse({ ok: false, error: String(error) });
          });
        return true;
      }

      return false;
    });
  }

  async function init() {
    state.settings = await Storage.getSettings();

    state.trimmer = new DomTrimmer({ logger });
    state.trimmer.updateSettings(state.settings);

    state.overlay = new OverlayControl({
      logger,
      onTrim: () => executeTrim("overlay"),
      onRestore: () => restoreAll(),
      onTogglePause: () => setPaused(!state.paused)
    });

    applySettings(state.settings);
    startObserver();
    startUrlWatcher();
    attachRuntimeListener();

    state.unwatchStorage = Storage.onSettingsChanged((settings) => {
      logger("storage changed");
      applySettings(settings);
    });

    if (shouldRun()) {
      scheduleTrim("initial", 300);
    }
  }

  init().catch((error) => {
    logger("failed to initialize content script", error);
  });
})();
