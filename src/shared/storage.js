(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const constants = root.ChatTrim.Constants;
  if (!constants) {
    throw new Error("ChatTrim constants must be loaded before storage module.");
  }

  const { DEFAULT_SETTINGS, MODES, STORAGE_AREA, STORAGE_KEYS } = constants;

  function getStorageArea() {
    const area = chrome.storage[STORAGE_AREA];
    return area || chrome.storage.local;
  }

  function sanitizeSettings(input = {}) {
    const settings = {
      enabled: typeof input.enabled === "boolean" ? input.enabled : DEFAULT_SETTINGS.enabled,
      trimMode: Object.values(MODES).includes(input.trimMode) ? input.trimMode : DEFAULT_SETTINGS.trimMode,
      keepLastN: root.ChatTrim.clampKeepLastN(input.keepLastN),
      debug: typeof input.debug === "boolean" ? input.debug : DEFAULT_SETTINGS.debug,
      overlayEnabled:
        typeof input.overlayEnabled === "boolean"
          ? input.overlayEnabled
          : DEFAULT_SETTINGS.overlayEnabled
    };

    return settings;
  }

  function getFromStorage(keys) {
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

  function setInStorage(values) {
    return new Promise((resolve, reject) => {
      getStorageArea().set(values, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  async function getSettings() {
    const stored = await getFromStorage(STORAGE_KEYS);
    return sanitizeSettings({ ...DEFAULT_SETTINGS, ...stored });
  }

  async function setSettings(partialSettings) {
    const current = await getSettings();
    const next = sanitizeSettings({ ...current, ...partialSettings });
    await setInStorage(next);
    return next;
  }

  function onSettingsChanged(callback) {
    if (typeof callback !== "function") {
      return () => {};
    }

    const listener = (changes, areaName) => {
      if (areaName !== STORAGE_AREA && !(STORAGE_AREA === "sync" && areaName === "local")) {
        return;
      }

      const changedKeys = Object.keys(changes || {});
      if (!changedKeys.some((key) => STORAGE_KEYS.includes(key))) {
        return;
      }

      getSettings()
        .then((settings) => callback(settings))
        .catch(() => {
          callback({ ...DEFAULT_SETTINGS });
        });
    };

    chrome.storage.onChanged.addListener(listener);
    return () => {
      chrome.storage.onChanged.removeListener(listener);
    };
  }

  root.ChatTrim.Storage = {
    sanitizeSettings,
    getSettings,
    setSettings,
    onSettingsChanged
  };
})();
