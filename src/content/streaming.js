(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants, DomUtils } = root.ChatTrim;
  if (!Constants || !DomUtils) {
    throw new Error("ChatTrim constants and dom-utils must be loaded before streaming module.");
  }

  function isElementVisible(element) {
    if (!(element instanceof Element)) {
      return false;
    }

    const style = window.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }

    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function hasStopButton() {
    for (const selector of Constants.STREAMING_STOP_SELECTORS) {
      const button = document.querySelector(selector);
      if (button && isElementVisible(button)) {
        return true;
      }
    }

    const allButtons = Array.from(document.querySelectorAll("button"));
    return allButtons.some((button) => {
      const label = `${button.getAttribute("aria-label") || ""} ${button.textContent || ""}`
        .trim()
        .toLowerCase();
      if (!label) {
        return false;
      }
      if (!label.includes("stop")) {
        return false;
      }
      return isElementVisible(button);
    });
  }

  function hasStreamingMarker() {
    for (const selector of Constants.STREAMING_MARKER_SELECTORS) {
      const marker = document.querySelector(selector);
      if (marker && marker.closest("main")) {
        return true;
      }
    }

    const messages = DomUtils.findMessageNodes();
    if (!messages.length) {
      return false;
    }

    const lastMessage = messages[messages.length - 1];
    if (!lastMessage) {
      return false;
    }

    const text = (lastMessage.textContent || "").trim();
    return text.endsWith("▍");
  }

  function getStreamingStatus() {
    if (hasStopButton()) {
      return { active: true, reason: "stop-button" };
    }

    if (hasStreamingMarker()) {
      return { active: true, reason: "streaming-marker" };
    }

    return { active: false, reason: "idle" };
  }

  root.ChatTrim.Streaming = {
    getStreamingStatus
  };
})();
