(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants } = root.ChatTrim;
  if (!Constants) {
    throw new Error("ChatTrim constants must be loaded before dom-utils module.");
  }

  function isChatPage(loc = window.location) {
    if (!loc || !loc.hostname) {
      return false;
    }

    return Constants.CHAT_HOSTS.some(
      (host) => loc.hostname === host || loc.hostname.endsWith(`.${host}`)
    );
  }

  function getMainRoot() {
    return document.querySelector("main");
  }

  function getPotentialConversationRoot() {
    const main = getMainRoot();
    if (!main) {
      return null;
    }

    return (
      main.querySelector('[data-testid^="conversation-turn-"]') ||
      main.querySelector("[data-message-author-role]") ||
      main
    );
  }

  async function waitForChatRoot({ timeoutMs, intervalMs } = {}) {
    const timeout = timeoutMs || Constants.CHAT_ROOT_WAIT_TIMEOUT_MS;
    const interval = intervalMs || Constants.CHAT_ROOT_WAIT_INTERVAL_MS;

    const immediateRoot = getPotentialConversationRoot();
    if (immediateRoot) {
      return immediateRoot;
    }

    return new Promise((resolve) => {
      const startTime = Date.now();
      let settled = false;

      const settle = (value) => {
        if (settled) {
          return;
        }
        settled = true;
        observer.disconnect();
        clearInterval(timer);
        resolve(value);
      };

      const observer = new MutationObserver(() => {
        const rootNode = getPotentialConversationRoot();
        if (rootNode) {
          settle(rootNode);
        }
      });

      observer.observe(document.documentElement || document, {
        childList: true,
        subtree: true
      });

      const timer = window.setInterval(() => {
        const rootNode = getPotentialConversationRoot();
        if (rootNode) {
          settle(rootNode);
          return;
        }

        if (Date.now() - startTime >= timeout) {
          settle(null);
        }
      }, interval);
    });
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

  function dedupeNodes(nodes) {
    const seen = new Set();
    const result = [];

    for (const node of nodes) {
      if (!(node instanceof Element)) {
        continue;
      }
      if (seen.has(node)) {
        continue;
      }
      seen.add(node);
      result.push(node);
    }

    return result;
  }

  function normalizeMessageNode(node) {
    if (!(node instanceof Element)) {
      return null;
    }

    const conversationTurn = node.closest('article[data-testid^="conversation-turn-"], [data-testid^="conversation-turn-"]');
    if (conversationTurn instanceof Element) {
      return conversationTurn;
    }

    const roleNode = node.matches("[data-message-author-role]")
      ? node
      : node.closest("[data-message-author-role]");

    if (roleNode instanceof Element) {
      const wrapper = roleNode.closest("article, section, main > div, main > section");
      return wrapper instanceof Element ? wrapper : roleNode;
    }

    return node.closest("main > div, main > section, article, section") || node;
  }

  function isLikelyMessageNode(node) {
    if (!(node instanceof Element)) {
      return false;
    }

    if (!node.closest("main")) {
      return false;
    }

    if (
      node.closest("form") ||
      node.matches("textarea, input, nav, aside, header") ||
      node.closest("nav, aside")
    ) {
      return false;
    }

    if (node.hasAttribute(Constants.ATTR_WIDGET_ROOT) || node.closest(`[${Constants.ATTR_WIDGET_ROOT}]`)) {
      return false;
    }

    if (node.getAttribute(Constants.ATTR_GROUP_BLOCK) === "1") {
      return false;
    }

    const testId = node.getAttribute("data-testid") || "";
    if (testId.startsWith("conversation-turn-")) {
      return true;
    }

    if (node.hasAttribute("data-message-author-role") || node.querySelector("[data-message-author-role]")) {
      return true;
    }

    const hasTextualSignal = !!node.querySelector(".markdown, .prose, p, pre, code, ul, ol, blockquote");
    return hasTextualSignal;
  }

  function removeNestedParents(nodes) {
    return nodes.filter((node, index) => {
      return !nodes.some((candidate, candidateIndex) => {
        if (index === candidateIndex) {
          return false;
        }
        return candidate.contains(node);
      });
    });
  }

  function findMessageNodes() {
    const allCandidates = [];

    for (const selector of Constants.CHAT_MESSAGE_SELECTORS) {
      const matches = Array.from(document.querySelectorAll(selector));
      if (!matches.length) {
        continue;
      }

      for (const match of matches) {
        const normalized = normalizeMessageNode(match);
        if (normalized && isLikelyMessageNode(normalized)) {
          allCandidates.push(normalized);
        }
      }
    }

    const unique = dedupeNodes(allCandidates);
    const flat = removeNestedParents(unique);
    return sortByDomOrder(flat);
  }

  function hasRelevantMutation(mutations) {
    if (!Array.isArray(mutations) || mutations.length === 0) {
      return false;
    }

    const joinedSelector = Constants.CHAT_MESSAGE_SELECTORS.join(",");

    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        const changedNodes = [...mutation.addedNodes, ...mutation.removedNodes];
        for (const node of changedNodes) {
          if (!(node instanceof Element)) {
            continue;
          }

          if (node.hasAttribute(Constants.ATTR_WIDGET_ROOT) || node.closest(`[${Constants.ATTR_WIDGET_ROOT}]`)) {
            continue;
          }

          if (
            node.matches(joinedSelector) ||
            node.querySelector(joinedSelector) ||
            node.closest("main")
          ) {
            return true;
          }
        }
      }

      if (mutation.type === "attributes") {
        const target = mutation.target;
        if (
          target instanceof Element &&
          target.closest("main") &&
          !target.closest(`[${Constants.ATTR_WIDGET_ROOT}]`)
        ) {
          return true;
        }
      }
    }

    return false;
  }

  function resolveThemeClass(themePreference) {
    if (themePreference === Constants.THEMES.DARK) {
      return Constants.CLASS_THEME_DARK;
    }

    if (themePreference === Constants.THEMES.LIGHT) {
      return Constants.CLASS_THEME_LIGHT;
    }

    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    return prefersDark ? Constants.CLASS_THEME_DARK : Constants.CLASS_THEME_LIGHT;
  }

  root.ChatTrim.DomUtils = {
    isChatPage,
    getMainRoot,
    waitForChatRoot,
    findMessageNodes,
    hasRelevantMutation,
    resolveThemeClass
  };
})();
