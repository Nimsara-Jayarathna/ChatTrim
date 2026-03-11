(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  function createLogger(namespace, getDebugFlag) {
    const prefix = `[ChatTrim:${namespace}]`;

    return {
      log: (...args) => {
        if (!getDebugFlag || !getDebugFlag()) {
          return;
        }
        console.log(prefix, ...args);
      },
      warn: (...args) => {
        if (!getDebugFlag || !getDebugFlag()) {
          return;
        }
        console.warn(prefix, ...args);
      },
      error: (...args) => {
        if (!getDebugFlag || !getDebugFlag()) {
          return;
        }
        console.error(prefix, ...args);
      }
    };
  }

  root.ChatTrim.Logger = { createLogger };
})();
