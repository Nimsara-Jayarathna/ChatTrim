(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants, DomUtils, GroupedBlock } = root.ChatTrim;
  if (!Constants || !DomUtils || !GroupedBlock) {
    throw new Error("ChatTrim constants, dom-utils, and grouped-block modules are required.");
  }

  class DomTrimmer {
    constructor({ logger, getStreamingStatus } = {}) {
      this.logger = logger || { log: () => {}, warn: () => {} };
      this.getStreamingStatus =
        typeof getStreamingStatus === "function"
          ? getStreamingStatus
          : () => ({ active: false, reason: "idle" });

      this.settings = { ...Constants.DEFAULT_SETTINGS };
      this.nodeIdCounter = 1;
      this.expandedExtraCount = 0;
      this.manualExpandedAll = false;

      this.removedRecords = [];
      this.lastStats = this._emptyStats();
      this.lastResult = {
        reason: "never-ran",
        trimmed: 0,
        skipped: true,
        details: "not-initialized",
        timestamp: null
      };

      this.groupedBlock = new GroupedBlock({
        logger: this.logger,
        onExpandAll: () => this.expandAllGrouped(),
        onExpandMore: () => this.expandMore(10),
        onRestoreAll: () => this.restoreOriginalView()
      });
    }

    updateSettings(nextSettings = {}) {
      const previous = this.settings;
      this.settings = { ...this.settings, ...nextSettings };

      const requiresReset =
        previous.trimMode !== this.settings.trimMode ||
        previous.keepLastN !== this.settings.keepLastN ||
        previous.trimThreshold !== this.settings.trimThreshold;

      const themeClass = DomUtils.resolveThemeClass(this.settings.theme);
      this.groupedBlock.setTheme(themeClass);

      if (requiresReset) {
        this.resetExpansion();
        this.restoreAll({ includeRemoved: true, silent: true });
      }
    }

    resetExpansion() {
      this.expandedExtraCount = 0;
      this.manualExpandedAll = false;
    }

    expandMore(step = 10) {
      if (this.settings.trimMode === Constants.MODES.REMOVE) {
        const restored = this.restoreRecentRemoved(step);
        this.lastStats = this._computeStats();
        if (this.removedRecords.length > 0) {
          this._refreshGroupedBlockForRemove();
        } else {
          this.groupedBlock.unmount();
        }
        return restored;
      }

      this.expandedExtraCount += Math.max(1, step);
      this.manualExpandedAll = false;
      return this.trimNow({ reason: "expand-more", force: true });
    }

    expandAllGrouped() {
      this.manualExpandedAll = true;
      this.expandedExtraCount = 0;
      return this.restoreAll({ includeRemoved: false });
    }

    restoreOriginalView() {
      this.manualExpandedAll = true;
      this.expandedExtraCount = 0;
      return this.restoreAll({ includeRemoved: true });
    }

    trimNow({
      reason = "auto",
      force = false,
      resetManualExpand = false,
      allowDuringStreaming = false
    } = {}) {
      if (resetManualExpand) {
        this.resetExpansion();
      }

      const streaming = this.getStreamingStatus();
      // Streaming detection is heuristic; safest behavior is to skip trimming until output settles.
      if (streaming.active && !allowDuringStreaming) {
        return this._finalizeResult({
          reason,
          trimmed: 0,
          skipped: true,
          details: `streaming:${streaming.reason}`
        });
      }

      if (this.manualExpandedAll && !force) {
        return this._finalizeResult({
          reason,
          trimmed: 0,
          skipped: true,
          details: "manually-expanded"
        });
      }

      const messageNodes = DomUtils.findMessageNodes();
      const totalMessages = messageNodes.length + this.removedRecords.length;

      if (totalMessages === 0) {
        this.groupedBlock.unmount();
        this.lastStats = this._computeStats();
        return this._finalizeResult({
          reason,
          trimmed: 0,
          skipped: true,
          details: "no-messages"
        });
      }

      const keepLastN = root.ChatTrim.clampKeepLastN(this.settings.keepLastN);
      const threshold = Math.max(keepLastN, root.ChatTrim.clampTrimThreshold(this.settings.trimThreshold));

      if (totalMessages <= threshold) {
        this.restoreAll({ includeRemoved: true, silent: true });
        this.lastStats = this._computeStats();
        return this._finalizeResult({
          reason,
          trimmed: 0,
          skipped: true,
          details: "below-threshold"
        });
      }

      let trimBudget = messageNodes.length - keepLastN;
      if (this.settings.trimMode === Constants.MODES.GROUPED) {
        trimBudget -= this.expandedExtraCount;
      }

      trimBudget = Math.max(0, trimBudget);
      if (trimBudget === 0) {
        this._cleanupModeArtifacts(this.settings.trimMode);
        this.lastStats = this._computeStats();
        return this._finalizeResult({
          reason,
          trimmed: 0,
          skipped: true,
          details: "nothing-to-trim"
        });
      }

      const candidates = messageNodes
        .slice(0, trimBudget)
        .filter((node) => this._canTrimNode(node));

      let trimmed = 0;
      if (this.settings.trimMode === Constants.MODES.GROUPED) {
        trimmed = this._applyGroupedMode(candidates, totalMessages, keepLastN);
      } else if (this.settings.trimMode === Constants.MODES.HIDE) {
        trimmed = this._applyHideMode(candidates);
      } else {
        trimmed = this._applyRemoveMode(candidates, totalMessages, keepLastN);
      }

      this.lastStats = this._computeStats();
      return this._finalizeResult({
        reason,
        trimmed,
        skipped: false,
        details: "ok"
      });
    }

    restoreRecentRemoved(count = 10) {
      const amount = Math.max(1, Number.parseInt(count, 10) || 1);
      if (this.removedRecords.length === 0) {
        return 0;
      }

      const start = Math.max(0, this.removedRecords.length - amount);
      const subset = this.removedRecords.splice(start, amount);
      this._reinsertRemovedSubset(subset);
      return subset.length;
    }

    restoreAll({ includeRemoved = true, silent = false } = {}) {
      const groupedNodes = Array.from(
        document.querySelectorAll(`[${Constants.ATTR_STATE}="${Constants.STATE_GROUPED}"]`)
      );
      const hiddenNodes = Array.from(
        document.querySelectorAll(`[${Constants.ATTR_STATE}="${Constants.STATE_HIDDEN}"]`)
      );

      for (const node of [...groupedNodes, ...hiddenNodes]) {
        this._clearNodeState(node);
      }

      let removedRestored = 0;
      if (includeRemoved && this.removedRecords.length > 0) {
        removedRestored = this.removedRecords.length;
        this._reinsertRemovedSubset(this.removedRecords);
        this.removedRecords = [];
      }

      this.groupedBlock.unmount();
      this.lastStats = this._computeStats();

      if (!silent) {
        this.logger.log("restored", {
          grouped: groupedNodes.length,
          hidden: hiddenNodes.length,
          removed: removedRestored
        });
      }

      return {
        restored: groupedNodes.length + hiddenNodes.length + removedRestored,
        removedRestored
      };
    }

    clearRemovedCache() {
      this.removedRecords = [];
      this.groupedBlock.unmount();
      this.lastStats = this._computeStats();
    }

    getStats() {
      return { ...this.lastStats };
    }

    getStatus() {
      return {
        stats: this.getStats(),
        lastResult: { ...this.lastResult },
        manualExpandedAll: this.manualExpandedAll,
        expandedExtraCount: this.expandedExtraCount,
        removedCacheSize: this.removedRecords.length
      };
    }

    _applyGroupedMode(candidates, totalMessages, keepLastN) {
      const candidateSet = new Set(candidates);
      const groupedNodes = Array.from(
        document.querySelectorAll(`[${Constants.ATTR_STATE}="${Constants.STATE_GROUPED}"]`)
      );

      for (const node of groupedNodes) {
        if (!candidateSet.has(node)) {
          this._clearNodeState(node);
        }
      }

      this._restoreAllHiddenModeNodes();

      for (const node of candidates) {
        this._setNodeState(node, Constants.STATE_GROUPED, Constants.CLASS_GROUPED_HIDDEN);
      }

      if (candidates.length > 0) {
        const firstHidden = candidates[0];
        this.groupedBlock.mount(firstHidden, {
          hiddenCount: candidates.length,
          keepLastN,
          totalMessages,
          mode: Constants.MODES.GROUPED
        });
      } else {
        this.groupedBlock.unmount();
      }

      return candidates.length;
    }

    _applyHideMode(candidates) {
      this.groupedBlock.unmount();
      this._restoreAllGroupedModeNodes();

      const candidateSet = new Set(candidates);
      const hiddenNodes = Array.from(
        document.querySelectorAll(`[${Constants.ATTR_STATE}="${Constants.STATE_HIDDEN}"]`)
      );

      for (const node of hiddenNodes) {
        if (!candidateSet.has(node)) {
          this._clearNodeState(node);
        }
      }

      for (const node of candidates) {
        this._setNodeState(node, Constants.STATE_HIDDEN, Constants.CLASS_HIDDEN);
      }

      return candidates.length;
    }

    _applyRemoveMode(candidates, totalMessages, keepLastN) {
      this._restoreAllGroupedModeNodes();
      this._restoreAllHiddenModeNodes();

      const removedIds = new Set(this.removedRecords.map((record) => record.id));
      let trimmed = 0;

      if (candidates.length > 0 && !this.groupedBlock.element?.isConnected) {
        this.groupedBlock.mount(candidates[0], {
          hiddenCount: this.removedRecords.length + candidates.length,
          keepLastN,
          totalMessages,
          mode: Constants.MODES.REMOVE
        });
      }

      for (const node of candidates) {
        const id = this._ensureNodeId(node);
        if (removedIds.has(id)) {
          continue;
        }

        const parent = node.parentNode;
        if (!(parent instanceof Element)) {
          continue;
        }

        const nextSibling = node.nextSibling;
        parent.removeChild(node);
        this.removedRecords.push({ id, node, parent, nextSibling });
        removedIds.add(id);
        trimmed += 1;
      }

      if (this.removedRecords.length === 0) {
        this.groupedBlock.unmount();
      } else {
        this._refreshGroupedBlockForRemove(totalMessages, keepLastN);
      }

      return trimmed;
    }

    _refreshGroupedBlockForRemove(totalMessages, keepLastN) {
      const currentMessages = DomUtils.findMessageNodes();
      const anchor = currentMessages[0] || DomUtils.getMainRoot()?.firstElementChild;
      if (!anchor) {
        return;
      }

      this.groupedBlock.mount(anchor, {
        hiddenCount: this.removedRecords.length,
        keepLastN: keepLastN || this.settings.keepLastN,
        totalMessages: totalMessages || currentMessages.length + this.removedRecords.length,
        mode: Constants.MODES.REMOVE
      });
    }

    _reinsertRemovedSubset(records) {
      if (!Array.isArray(records) || records.length === 0) {
        return;
      }

      const blockEl = this.groupedBlock.element && this.groupedBlock.element.isConnected
        ? this.groupedBlock.element
        : null;

      const groupedByParent = new Map();
      for (const record of records) {
        if (!record || !(record.parent instanceof Element)) {
          continue;
        }

        if (!groupedByParent.has(record.parent)) {
          groupedByParent.set(record.parent, []);
        }
        groupedByParent.get(record.parent).push(record);
      }

      for (const [parent, parentRecords] of groupedByParent.entries()) {
        let fallbackRef = blockEl && blockEl.parentNode === parent ? blockEl.nextSibling : null;

        for (const record of parentRecords) {
          if (!(record.node instanceof Element) || !parent.isConnected) {
            continue;
          }

          const preferredRef =
            record.nextSibling && record.nextSibling.parentNode === parent
              ? record.nextSibling
              : null;
          const refNode = preferredRef || fallbackRef;
          parent.insertBefore(record.node, refNode);

          if (!preferredRef) {
            fallbackRef = record.node.nextSibling;
          }
        }
      }
    }

    _setNodeState(node, state, className) {
      if (!(node instanceof Element)) {
        return;
      }

      node.setAttribute(Constants.ATTR_STATE, state);
      if (state !== Constants.STATE_GROUPED) {
        node.classList.remove(Constants.CLASS_GROUPED_HIDDEN);
      }
      if (state !== Constants.STATE_HIDDEN) {
        node.classList.remove(Constants.CLASS_HIDDEN);
      }
      node.classList.add(className);
      this._ensureNodeId(node);
    }

    _clearNodeState(node) {
      if (!(node instanceof Element)) {
        return;
      }

      node.removeAttribute(Constants.ATTR_STATE);
      node.classList.remove(Constants.CLASS_GROUPED_HIDDEN, Constants.CLASS_HIDDEN);
    }

    _restoreAllGroupedModeNodes() {
      const nodes = Array.from(
        document.querySelectorAll(`[${Constants.ATTR_STATE}="${Constants.STATE_GROUPED}"]`)
      );
      for (const node of nodes) {
        this._clearNodeState(node);
      }
    }

    _restoreAllHiddenModeNodes() {
      const nodes = Array.from(
        document.querySelectorAll(`[${Constants.ATTR_STATE}="${Constants.STATE_HIDDEN}"]`)
      );
      for (const node of nodes) {
        this._clearNodeState(node);
      }
    }

    _cleanupModeArtifacts(activeMode) {
      if (activeMode !== Constants.MODES.GROUPED && activeMode !== Constants.MODES.REMOVE) {
        this.groupedBlock.unmount();
      }

      if (activeMode !== Constants.MODES.GROUPED) {
        this._restoreAllGroupedModeNodes();
      }

      if (activeMode !== Constants.MODES.HIDE) {
        this._restoreAllHiddenModeNodes();
      }
    }

    _canTrimNode(node) {
      if (!(node instanceof Element)) {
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

    _ensureNodeId(node) {
      let id = node.getAttribute(Constants.ATTR_NODE_ID);
      if (!id) {
        id = `ct-node-${this.nodeIdCounter++}`;
        node.setAttribute(Constants.ATTR_NODE_ID, id);
      }
      return id;
    }

    _computeStats() {
      const currentMessages = DomUtils.findMessageNodes();
      const groupedCount = document.querySelectorAll(
        `[${Constants.ATTR_STATE}="${Constants.STATE_GROUPED}"]`
      ).length;
      const hiddenCount = document.querySelectorAll(
        `[${Constants.ATTR_STATE}="${Constants.STATE_HIDDEN}"]`
      ).length;

      const removedCount = this.removedRecords.length;
      const total = currentMessages.length + removedCount;
      const hidden = groupedCount + hiddenCount + removedCount;
      const visible = Math.max(0, total - hidden);

      return {
        totalMessages: total,
        visibleMessages: visible,
        hiddenMessages: hidden,
        keepLastN: this.settings.keepLastN,
        trimThreshold: this.settings.trimThreshold,
        mode: this.settings.trimMode
      };
    }

    _emptyStats() {
      return {
        totalMessages: 0,
        visibleMessages: 0,
        hiddenMessages: 0,
        keepLastN: this.settings.keepLastN,
        trimThreshold: this.settings.trimThreshold,
        mode: this.settings.trimMode
      };
    }

    _finalizeResult({ reason, trimmed, skipped, details }) {
      this.lastResult = {
        reason,
        trimmed,
        skipped,
        details,
        timestamp: Date.now()
      };

      this.logger.log("trim result", this.lastResult);
      return { ...this.lastResult };
    }
  }

  root.ChatTrim.DomTrimmer = DomTrimmer;
})();
