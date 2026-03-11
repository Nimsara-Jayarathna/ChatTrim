(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const constants = root.ChatTrim.Constants;
  if (!constants) {
    throw new Error("ChatTrim constants must be loaded before storage module.");
  }

  const {
    DEFAULT_SETTINGS,
    MODES,
    THEMES,
    WIDGET_POSITIONS,
    STORAGE_AREA,
    STORAGE_KEYS
  } = constants;

  function getStorageArea() {
    return chrome.storage[STORAGE_AREA] || chrome.storage.local;
  }

  function sanitizeSettings(input = {}) {
    const keepLastN = root.ChatTrim.clampKeepLastN(input.keepLastN);
    const trimThreshold = root.ChatTrim.clampTrimThreshold(input.trimThreshold);

    return {
      enabled: typeof input.enabled === "boolean" ? input.enabled : DEFAULT_SETTINGS.enabled,
      autoRun: typeof input.autoRun === "boolean" ? input.autoRun : DEFAULT_SETTINGS.autoRun,
      widgetEnabled:
        typeof input.widgetEnabled === "boolean"
          ? input.widgetEnabled
          : DEFAULT_SETTINGS.widgetEnabled,
      widgetCompact:
        typeof input.widgetCompact === "boolean"
          ? input.widgetCompact
          : DEFAULT_SETTINGS.widgetCompact,
      widgetPosition: Object.values(WIDGET_POSITIONS).includes(input.widgetPosition)
        ? input.widgetPosition
        : DEFAULT_SETTINGS.widgetPosition,
      trimMode: Object.values(MODES).includes(input.trimMode)
        ? input.trimMode
        : DEFAULT_SETTINGS.trimMode,
      keepLastN,
      trimThreshold: Math.max(keepLastN, trimThreshold),
      debug: typeof input.debug === "boolean" ? input.debug : DEFAULT_SETTINGS.debug,
      theme: Object.values(THEMES).includes(input.theme) ? input.theme : DEFAULT_SETTINGS.theme
    };
  }

  function getRaw(keys) {
    return new Promise((resolve, reject) => {
      getStorageArea().get(keys, (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(result || {});
      });
    });
  }

  function setRaw(data) {
    return new Promise((resolve, reject) => {
      getStorageArea().set(data, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  async function getSettings() {
    const raw = await getRaw(STORAGE_KEYS);
    return sanitizeSettings({ ...DEFAULT_SETTINGS, ...raw });
  }

  async function setSettings(partialSettings) {
    const current = await getSettings();
    const merged = sanitizeSettings({ ...current, ...partialSettings });
    await setRaw(merged);
    return merged;
  }

  function onSettingsChanged(callback) {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (changes, areaName) => {
      if (areaName !== STORAGE_AREA && !(STORAGE_AREA === "sync" && areaName === "local")) {
        return;
      }

      if (!Object.keys(changes || {}).some((key) => STORAGE_KEYS.includes(key))) {
        return;
      }

      getSettings()
        .then(callback)
        .catch(() => callback({ ...DEFAULT_SETTINGS }));
    };

    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  root.ChatTrim.Storage = {
    sanitizeSettings,
    getSettings,
    setSettings,
    onSettingsChanged
  };
})();
