(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants, DomUtils } = root.ChatTrim;
  if (!Constants || !DomUtils) {
    throw new Error("ChatTrim constants and DOM utils must be loaded before trimmer module.");
  }

  class DomTrimmer {
    constructor({ logger } = {}) {
      this.logger = typeof logger === "function" ? logger : () => {};
      this.settings = { ...Constants.DEFAULT_SETTINGS };
      this.removedCache = new Map();
      this.nodeIdCounter = 1;
      this.lastTrimResult = {
        reason: "never-ran",
        trimmed: 0,
        mode: this.settings.trimMode,
        timestamp: null,
        skipped: false
      };
    }

    updateSettings(nextSettings = {}) {
      const previousMode = this.settings.trimMode;
      this.settings = { ...this.settings, ...nextSettings };

      if (previousMode !== this.settings.trimMode) {
        this.restoreAll({ includeRemoved: true, silent: true });
      }
    }

    isStreamingActive() {
      return DomUtils.isStreamingActive();
    }

    trimNow({ reason = "manual", allowDuringStreaming = false } = {}) {
      if (!this.settings.enabled) {
        return this._setTrimResult({ reason, trimmed: 0, skipped: true, details: "disabled" });
      }

      if (this.isStreamingActive() && !allowDuringStreaming) {
        return this._setTrimResult({ reason, trimmed: 0, skipped: true, details: "streaming" });
      }

      const messageNodes = DomUtils.findMessageNodes();
      if (!messageNodes.length) {
        return this._setTrimResult({ reason, trimmed: 0, skipped: true, details: "no-messages" });
      }

      const keepLastN = root.ChatTrim.clampKeepLastN(this.settings.keepLastN);
      const cutoff = Math.max(0, messageNodes.length - keepLastN);

      if (cutoff <= 0) {
        return this._setTrimResult({ reason, trimmed: 0, skipped: true, details: "below-threshold" });
      }

      const candidates = messageNodes.slice(0, cutoff).filter((node) => this._shouldTrimNode(node));
      let trimmed = 0;

      for (const node of candidates) {
        if (this.settings.trimMode === Constants.MODES.COLLAPSE) {
          trimmed += this._collapseNode(node) ? 1 : 0;
          continue;
        }

        if (this.settings.trimMode === Constants.MODES.HIDE) {
          trimmed += this._hideNode(node) ? 1 : 0;
          continue;
        }

        if (this.settings.trimMode === Constants.MODES.REMOVE) {
          trimmed += this._removeNode(node) ? 1 : 0;
        }
      }

      return this._setTrimResult({ reason, trimmed, skipped: false, details: "ok" });
    }

    restoreNode(node) {
      if (!(node instanceof Element)) {
        return false;
      }

      const state = node.getAttribute(Constants.ATTR_STATE);
      if (state === Constants.STATE_COLLAPSED) {
        node.classList.remove(Constants.CLASS_COLLAPSED);
        node.removeAttribute(Constants.ATTR_STATE);

        const placeholders = node.querySelectorAll(`[${Constants.ATTR_PLACEHOLDER}="1"]`);
        placeholders.forEach((el) => el.remove());
        return true;
      }

      if (state === Constants.STATE_HIDDEN) {
        node.classList.remove(Constants.CLASS_HIDDEN);
        node.removeAttribute(Constants.ATTR_STATE);
        return true;
      }

      return false;
    }

    restoreAll({ includeRemoved = true, silent = false } = {}) {
      const trimmedNodes = Array.from(document.querySelectorAll(`[${Constants.ATTR_STATE}]`));
      let restored = 0;

      for (const node of trimmedNodes) {
        restored += this.restoreNode(node) ? 1 : 0;
      }

      let removedRestored = 0;
      let removedMissing = 0;

      if (includeRemoved) {
        for (const [id, entry] of this.removedCache.entries()) {
          const { node, placeholder, parent } = entry;

          if (placeholder && placeholder.parentNode) {
            placeholder.parentNode.replaceChild(node, placeholder);
            removedRestored += 1;
          } else if (parent && parent.isConnected) {
            parent.appendChild(node);
            removedRestored += 1;
          } else {
            removedMissing += 1;
          }

          this.removedCache.delete(id);
        }
      }

      const result = {
        restored: restored + removedRestored,
        removedRestored,
        removedMissing
      };

      if (!silent) {
        this.logger("restoreAll", result);
      }

      return result;
    }

    clearRemovedCache() {
      this.removedCache.clear();
    }

    getStatus() {
      return {
        lastTrimResult: { ...this.lastTrimResult },
        removedCacheSize: this.removedCache.size
      };
    }

    _setTrimResult({ reason, trimmed, skipped, details }) {
      this.lastTrimResult = {
        reason,
        trimmed,
        mode: this.settings.trimMode,
        skipped,
        details,
        timestamp: Date.now()
      };

      this.logger("trimNow", this.lastTrimResult);
      return { ...this.lastTrimResult };
    }

    _shouldTrimNode(node) {
      if (!DomUtils.isSafeToTrimNode(node)) {
        return false;
      }

      const state = node.getAttribute(Constants.ATTR_STATE);
      if (state === Constants.STATE_COLLAPSED && this.settings.trimMode === Constants.MODES.COLLAPSE) {
        return false;
      }

      if (state === Constants.STATE_HIDDEN && this.settings.trimMode === Constants.MODES.HIDE) {
        return false;
      }

      if (state && this.settings.trimMode !== Constants.MODES.REMOVE) {
        this.restoreNode(node);
      }

      return true;
    }

    _ensureNodeId(node) {
      let nodeId = node.getAttribute(Constants.ATTR_NODE_ID);
      if (!nodeId) {
        nodeId = `node-${this.nodeIdCounter++}`;
        node.setAttribute(Constants.ATTR_NODE_ID, nodeId);
      }
      return nodeId;
    }

    _collapseNode(node) {
      if (!(node instanceof Element)) {
        return false;
      }

      const state = node.getAttribute(Constants.ATTR_STATE);
      if (state === Constants.STATE_COLLAPSED) {
        return false;
      }

      if (state === Constants.STATE_HIDDEN) {
        this.restoreNode(node);
      }

      node.classList.add(Constants.CLASS_COLLAPSED);
      node.setAttribute(Constants.ATTR_STATE, Constants.STATE_COLLAPSED);
      this._ensureNodeId(node);

      const existingPlaceholder = node.querySelector(
        `:scope > [${Constants.ATTR_PLACEHOLDER}="1"], [${Constants.ATTR_PLACEHOLDER}="1"]`
      );
      if (existingPlaceholder) {
        return true;
      }

      const placeholder = document.createElement("div");
      placeholder.className = Constants.CLASS_PLACEHOLDER;
      placeholder.setAttribute(Constants.ATTR_PLACEHOLDER, "1");
      placeholder.innerHTML = [
        '<span class="ct-placeholder-text">Older message hidden by ChatGPT DOM Trimmer</span>',
        `<button type="button" class="${Constants.CLASS_INLINE_EXPAND}">Expand</button>`
      ].join("");

      const expandButton = placeholder.querySelector(`.${Constants.CLASS_INLINE_EXPAND}`);
      if (expandButton) {
        expandButton.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.restoreNode(node);
        });
      }

      node.appendChild(placeholder);
      return true;
    }

    _hideNode(node) {
      if (!(node instanceof Element)) {
        return false;
      }

      const state = node.getAttribute(Constants.ATTR_STATE);
      if (state === Constants.STATE_HIDDEN) {
        return false;
      }

      if (state === Constants.STATE_COLLAPSED) {
        this.restoreNode(node);
      }

      node.classList.add(Constants.CLASS_HIDDEN);
      node.setAttribute(Constants.ATTR_STATE, Constants.STATE_HIDDEN);
      this._ensureNodeId(node);
      return true;
    }

    _removeNode(node) {
      if (!(node instanceof Element)) {
        return false;
      }

      const nodeId = this._ensureNodeId(node);
      if (this.removedCache.has(nodeId)) {
        return false;
      }

      const parent = node.parentNode;
      if (!(parent instanceof Element || parent instanceof DocumentFragment)) {
        return false;
      }

      const placeholder = document.createElement("div");
      placeholder.className = Constants.CLASS_REMOVED_PLACEHOLDER;
      placeholder.setAttribute(Constants.ATTR_REMOVED_PLACEHOLDER, "1");
      placeholder.setAttribute(Constants.ATTR_NODE_ID, nodeId);
      placeholder.textContent = "Older message removed by ChatGPT DOM Trimmer";

      parent.insertBefore(placeholder, node);
      parent.removeChild(node);

      this.removedCache.set(nodeId, {
        node,
        placeholder,
        parent
      });

      return true;
    }
  }

  root.ChatTrim.DomTrimmer = DomTrimmer;
})();
