(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const MODES = {
    GROUPED: "grouped",
    HIDE: "hide",
    REMOVE: "remove"
  };

  const THEMES = {
    AUTO: "auto",
    LIGHT: "light",
    DARK: "dark"
  };

  const WIDGET_POSITIONS = {
    BOTTOM_RIGHT: "bottom-right",
    BOTTOM_LEFT: "bottom-left"
  };

  const DEFAULT_SETTINGS = {
    enabled: true,
    autoRun: true,
    widgetEnabled: true,
    widgetCompact: false,
    widgetPosition: WIDGET_POSITIONS.BOTTOM_RIGHT,
    trimMode: MODES.GROUPED,
    keepLastN: 20,
    trimThreshold: 40,
    debug: false,
    theme: THEMES.AUTO
  };

  const MESSAGE_TYPES = {
    TRIM_NOW: "CHATTRIM_TRIM_NOW",
    RESTORE_ALL: "CHATTRIM_RESTORE_ALL",
    TOGGLE_PAUSE: "CHATTRIM_TOGGLE_PAUSE",
    GET_STATUS: "CHATTRIM_GET_STATUS",
    SETTINGS_UPDATED: "CHATTRIM_SETTINGS_UPDATED"
  };

  const Constants = {
    EXTENSION_NAME: "ChatGPT DOM Trimmer",
    STORAGE_AREA: "sync",
    MODES,
    THEMES,
    WIDGET_POSITIONS,
    DEFAULT_SETTINGS,
    STORAGE_KEYS: Object.keys(DEFAULT_SETTINGS),
    MESSAGE_TYPES,
    CHAT_HOSTS: ["chat.openai.com", "chatgpt.com"],
    MIN_KEEP_LAST_N: 1,
    MAX_KEEP_LAST_N: 500,
    MIN_TRIM_THRESHOLD: 5,
    MAX_TRIM_THRESHOLD: 2000,
    KEEP_LAST_PRESETS: [10, 20, 30, 50],
    TRIM_DEBOUNCE_MS: 700,
    STREAMING_SETTLE_DELAY_MS: 1600,
    CHAT_ROOT_WAIT_TIMEOUT_MS: 30000,
    CHAT_ROOT_WAIT_INTERVAL_MS: 200,
    URL_POLL_MS: 1000,
    ATTR_STATE: "data-chattrim-state",
    ATTR_NODE_ID: "data-chattrim-id",
    ATTR_WIDGET_ROOT: "data-chattrim-widget",
    ATTR_GROUP_BLOCK: "data-chattrim-group-block",
    STATE_GROUPED: "grouped-hidden",
    STATE_HIDDEN: "hidden",
    CLASS_HIDDEN: "ct-hidden-message",
    CLASS_GROUPED_HIDDEN: "ct-grouped-hidden-message",
    CLASS_GROUP_BLOCK: "ct-group-block",
    CLASS_GROUP_BLOCK_TITLE: "ct-group-block__title",
    CLASS_GROUP_BLOCK_SUBTITLE: "ct-group-block__subtitle",
    CLASS_GROUP_BLOCK_META: "ct-group-block__meta",
    CLASS_GROUP_BLOCK_ACTIONS: "ct-group-block__actions",
    CLASS_WIDGET: "ct-widget",
    CLASS_WIDGET_COMPACT: "ct-widget--compact",
    CLASS_WIDGET_POS_LEFT: "ct-widget--left",
    CLASS_WIDGET_POS_RIGHT: "ct-widget--right",
    CLASS_WIDGET_BADGE: "ct-widget__badge",
    CLASS_THEME_DARK: "ct-theme-dark",
    CLASS_THEME_LIGHT: "ct-theme-light",
    CHAT_MESSAGE_SELECTORS: [
      'article[data-testid^="conversation-turn-"]',
      'main [data-testid^="conversation-turn-"]',
      "main [data-message-author-role]"
    ],
    STREAMING_STOP_SELECTORS: [
      'button[data-testid="stop-button"]',
      'button[aria-label*="Stop"]',
      'button[title*="Stop"]'
    ],
    STREAMING_MARKER_SELECTORS: [
      ".result-streaming",
      '[data-testid="message-streaming"]',
      '[aria-live="polite"] .animate-pulse'
    ]
  };

  function clampKeepLastN(value) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) {
      return DEFAULT_SETTINGS.keepLastN;
    }
    return Math.min(Constants.MAX_KEEP_LAST_N, Math.max(Constants.MIN_KEEP_LAST_N, parsed));
  }

  function clampTrimThreshold(value) {
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed)) {
      return DEFAULT_SETTINGS.trimThreshold;
    }
    return Math.min(
      Constants.MAX_TRIM_THRESHOLD,
      Math.max(Constants.MIN_TRIM_THRESHOLD, parsed)
    );
  }

  root.ChatTrim.Constants = Constants;
  root.ChatTrim.clampKeepLastN = clampKeepLastN;
  root.ChatTrim.clampTrimThreshold = clampTrimThreshold;
})();
