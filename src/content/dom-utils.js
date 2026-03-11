(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants } = root.ChatTrim;
  if (!Constants) {
    throw new Error("ChatTrim constants must be loaded before DOM utils.");
  }

  function isChatPage(loc = window.location) {
    if (!loc || !loc.hostname) {
      return false;
    }
    return Constants.CHAT_HOSTS.some(
      (host) => loc.hostname === host || loc.hostname.endsWith(`.${host}`)
    );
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

  function sortByDomOrder(nodes) {
    return nodes.sort((a, b) => {
      if (a === b) {
        return 0;
      }
      const position = a.compareDocumentPosition(b);
      return position & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
  }

  function normalizeMessageNode(node) {
    if (!(node instanceof Element)) {
      return null;
    }

    if (node.matches('article[data-testid^="conversation-turn-"]')) {
      return node;
    }

    const turnWrapper = node.closest('article[data-testid^="conversation-turn-"], [data-testid^="conversation-turn-"]');
    if (turnWrapper instanceof Element) {
      return turnWrapper;
    }

    const roleNode = node.matches("[data-message-author-role]")
      ? node
      : node.closest("[data-message-author-role]");

    if (roleNode instanceof Element) {
      const wrapper = roleNode.closest("article, section, main > div, main > section");
      return wrapper instanceof Element ? wrapper : roleNode;
    }

    return node;
  }

  function isLikelyMessageNode(node) {
    if (!(node instanceof Element)) {
      return false;
    }

    if (!node.closest("main")) {
      return false;
    }

    if (node.id === Constants.OVERLAY_ID || node.closest(`#${Constants.OVERLAY_ID}`)) {
      return false;
    }

    if (node.closest("form, textarea, input, aside, nav, [role='navigation']")) {
      return false;
    }

    const dataTestId = node.getAttribute("data-testid") || "";
    const hasTurnId = dataTestId.startsWith("conversation-turn-");
    const hasRoleNode =
      node.hasAttribute("data-message-author-role") ||
      !!node.querySelector("[data-message-author-role]");
    const hasContentSignals = !!node.querySelector(
      ".markdown, .prose, p, pre, code, ul, ol, blockquote"
    );

    return hasTurnId || hasRoleNode || hasContentSignals;
  }

  function dedupeNodes(nodes) {
    const seen = new Set();
    const unique = [];

    for (const node of nodes) {
      if (!(node instanceof Element)) {
        continue;
      }
      if (seen.has(node)) {
        continue;
      }
      seen.add(node);
      unique.push(node);
    }

    return unique;
  }

  function findMessageNodes() {
    const selectorResults = [];

    for (const selector of Constants.MESSAGE_SELECTORS) {
      const raw = Array.from(document.querySelectorAll(selector));
      if (!raw.length) {
        continue;
      }

      const normalized = dedupeNodes(raw.map(normalizeMessageNode).filter(Boolean))
        .filter(isLikelyMessageNode);

      if (normalized.length >= 2) {
        return sortByDomOrder(normalized);
      }

      if (normalized.length) {
        selectorResults.push(...normalized);
      }
    }

    const fallbackNodes = dedupeNodes(selectorResults)
      .filter(isLikelyMessageNode);

    return sortByDomOrder(fallbackNodes);
  }

  function hasRelevantMutation(mutations) {
    if (!Array.isArray(mutations) || mutations.length === 0) {
      return false;
    }

    const selector = Constants.MESSAGE_SELECTORS.join(",");

    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        const changedNodes = [...mutation.addedNodes, ...mutation.removedNodes];

        for (const node of changedNodes) {
          if (!(node instanceof Element)) {
            continue;
          }
          if (node.id === Constants.OVERLAY_ID || node.closest(`#${Constants.OVERLAY_ID}`)) {
            continue;
          }
          if (node.matches(selector) || node.querySelector(selector) || node.closest("main")) {
            return true;
          }
        }
      }

      if (mutation.type === "attributes") {
        const target = mutation.target;
        if (
          target instanceof Element &&
          target.closest("main") &&
          !target.closest(`#${Constants.OVERLAY_ID}`)
        ) {
          return true;
        }
      }
    }

    return false;
  }

  function hasStopButtonVisible() {
    for (const selector of Constants.STOP_BUTTON_SELECTORS) {
      const button = document.querySelector(selector);
      if (button && isElementVisible(button)) {
        return true;
      }
    }

    const buttons = Array.from(document.querySelectorAll("button"));
    for (const button of buttons) {
      const text = (button.textContent || "").trim().toLowerCase();
      if (!text) {
        continue;
      }
      if ((text.includes("stop generating") || text.includes("stop response")) && isElementVisible(button)) {
        return true;
      }
    }

    return false;
  }

  function hasStreamingMarker() {
    for (const selector of Constants.STREAMING_MARKER_SELECTORS) {
      const marker = document.querySelector(selector);
      if (marker && marker.closest("main")) {
        return true;
      }
    }

    const messages = findMessageNodes();
    if (!messages.length) {
      return false;
    }

    const lastMessage = messages[messages.length - 1];
    if (!lastMessage) {
      return false;
    }

    const text = (lastMessage.textContent || "").trim();
    if (text.endsWith("▍")) {
      return true;
    }

    return false;
  }

  function isStreamingActive() {
    return hasStopButtonVisible() || hasStreamingMarker();
  }

  function isSafeToTrimNode(node) {
    if (!isLikelyMessageNode(node)) {
      return false;
    }

    if (node.contains(document.activeElement)) {
      return false;
    }

    if (node.querySelector("textarea, input, [contenteditable='true']")) {
      return false;
    }

    return true;
  }

  root.ChatTrim.DomUtils = {
    isChatPage,
    isElementVisible,
    findMessageNodes,
    hasRelevantMutation,
    isStreamingActive,
    isSafeToTrimNode
  };
})();
