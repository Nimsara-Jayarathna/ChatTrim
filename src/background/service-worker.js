importScripts("../shared/constants.js");

const constants = self.ChatTrim && self.ChatTrim.Constants;

function ensureDefaults() {
  if (!constants) {
    return;
  }

  const defaults = constants.DEFAULT_SETTINGS;
  const keys = Object.keys(defaults);

  chrome.storage.sync.get(keys, (stored) => {
    if (chrome.runtime.lastError) {
      return;
    }

    const patch = {};
    for (const [key, defaultValue] of Object.entries(defaults)) {
      if (typeof stored[key] === "undefined") {
        patch[key] = defaultValue;
      }
    }

    if (Object.keys(patch).length > 0) {
      chrome.storage.sync.set(patch);
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaults();
});

chrome.runtime.onStartup.addListener(() => {
  ensureDefaults();
});
