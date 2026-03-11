(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const MODES = {
    COLLAPSE: "collapse",
    HIDE: "hide",
    REMOVE: "remove"
  };

  const DEFAULT_SETTINGS = {
    enabled: true,
    trimMode: MODES.COLLAPSE,
    keepLastN: 20,
    debug: false,
    overlayEnabled: true
  };

  const MESSAGE_TYPES = {
    TRIM_NOW: "CHATTRIM_TRIM_NOW",
    RESTORE: "CHATTRIM_RESTORE",
    TOGGLE_PAUSE: "CHATTRIM_TOGGLE_PAUSE",
    GET_STATUS: "CHATTRIM_GET_STATUS",
    SETTINGS_UPDATED: "CHATTRIM_SETTINGS_UPDATED"
  };

  const Constants = {
    EXTENSION_NAME: "ChatGPT DOM Trimmer",
    STORAGE_AREA: "sync",
    MODES,
    DEFAULT_SETTINGS,
    STORAGE_KEYS: Object.keys(DEFAULT_SETTINGS),
    MESSAGE_TYPES,
    MIN_KEEP_LAST_N: 1,
    MAX_KEEP_LAST_N: 500,
    TRIM_DEBOUNCE_MS: 800,
    STREAMING_RETRY_MS: 1500,
    URL_POLL_MS: 1200,
    ATTR_STATE: "data-chattrim-state",
    ATTR_NODE_ID: "data-chattrim-id",
    ATTR_PLACEHOLDER: "data-chattrim-placeholder",
    ATTR_REMOVED_PLACEHOLDER: "data-chattrim-removed-placeholder",
    STATE_COLLAPSED: "collapsed",
    STATE_HIDDEN: "hidden",
    CLASS_COLLAPSED: "ct-collapsed-message",
    CLASS_HIDDEN: "ct-hidden-message",
    CLASS_PLACEHOLDER: "ct-message-placeholder",
    CLASS_REMOVED_PLACEHOLDER: "ct-removed-placeholder",
    CLASS_INLINE_EXPAND: "ct-inline-expand",
    OVERLAY_ID: "chattrim-overlay",
    OVERLAY_Z_INDEX: 2147483000,
    MESSAGE_SELECTORS: [
      'article[data-testid^="conversation-turn-"]',
      'main [data-testid^="conversation-turn-"]',
      "main div[data-message-author-role]"
    ],
    STOP_BUTTON_SELECTORS: [
      'button[data-testid="stop-button"]',
      'button[aria-label*="Stop"]',
      'button[title*="Stop"]'
    ],
    STREAMING_MARKER_SELECTORS: [
      ".result-streaming",
      '[data-testid="message-streaming"]',
      ".typing",
      ".animate-pulse"
    ],
    CHAT_HOSTS: ["chat.openai.com", "chatgpt.com"]
  };

  function clampKeepLastN(value) {
    const num = Number.parseInt(value, 10);
    if (!Number.isFinite(num)) {
      return DEFAULT_SETTINGS.keepLastN;
    }
    return Math.min(Constants.MAX_KEEP_LAST_N, Math.max(Constants.MIN_KEEP_LAST_N, num));
  }

  function createLogger(namespace, getDebugFlag) {
    const prefix = `[ChatTrim:${namespace}]`;
    return (...args) => {
      if (!getDebugFlag || !getDebugFlag()) {
        return;
      }
      console.log(prefix, ...args);
    };
  }

  root.ChatTrim.Constants = Constants;
  root.ChatTrim.clampKeepLastN = clampKeepLastN;
  root.ChatTrim.createLogger = createLogger;
})();
