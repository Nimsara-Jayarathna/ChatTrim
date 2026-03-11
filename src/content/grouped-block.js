(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants } = root.ChatTrim;
  if (!Constants) {
    throw new Error("ChatTrim constants must be loaded before grouped-block module.");
  }

  class GroupedBlock {
    constructor({ onExpandAll, onExpandMore, onRestoreAll, logger } = {}) {
      this.onExpandAll = typeof onExpandAll === "function" ? onExpandAll : () => {};
      this.onExpandMore = typeof onExpandMore === "function" ? onExpandMore : () => {};
      this.onRestoreAll = typeof onRestoreAll === "function" ? onRestoreAll : () => {};
      this.logger = logger || { log: () => {} };

      this.element = null;
      this.mode = Constants.MODES.GROUPED;
      this.themeClass = Constants.CLASS_THEME_LIGHT;
    }

    mount(anchorNode, summary) {
      if (!(anchorNode instanceof Element)) {
        return;
      }

      this._ensureElement();
      this.update(summary);

      if (!this.element.isConnected) {
        anchorNode.parentNode.insertBefore(this.element, anchorNode);
      }
    }

    update(summary = {}) {
      if (!this.element) {
        return;
      }

      const {
        hiddenCount = 0,
        keepLastN = 20,
        totalMessages = keepLastN,
        mode = Constants.MODES.GROUPED
      } = summary;

      this.mode = mode;

      const titleNode = this.element.querySelector(`.${Constants.CLASS_GROUP_BLOCK_TITLE}`);
      const subtitleNode = this.element.querySelector(`.${Constants.CLASS_GROUP_BLOCK_SUBTITLE}`);
      const metaNode = this.element.querySelector(`.${Constants.CLASS_GROUP_BLOCK_META}`);
      const expandMoreButton = this.element.querySelector('[data-action="expand-more"]');

      if (mode === Constants.MODES.REMOVE) {
        titleNode.textContent = "Older conversation removed";
      } else {
        titleNode.textContent = "Older conversation compressed";
      }

      subtitleNode.textContent = `${hiddenCount} earlier messages hidden`;
      metaNode.textContent = `Showing latest ${keepLastN} of ${totalMessages} messages for better performance`;

      expandMoreButton.disabled = hiddenCount <= 0;
      expandMoreButton.textContent = hiddenCount >= 10 ? "Expand 10 more" : `Expand ${Math.max(hiddenCount, 1)} more`;
    }

    setTheme(themeClass) {
      this.themeClass = themeClass || Constants.CLASS_THEME_LIGHT;
      if (!this.element) {
        return;
      }

      this.element.classList.remove(Constants.CLASS_THEME_DARK, Constants.CLASS_THEME_LIGHT);
      this.element.classList.add(this.themeClass);
    }

    unmount() {
      if (!this.element) {
        return;
      }
      this.element.remove();
    }

    _ensureElement() {
      if (this.element && this.element.isConnected) {
        return;
      }

      const duplicate = document.querySelector(`[${Constants.ATTR_GROUP_BLOCK}="1"]`);
      if (duplicate) {
        duplicate.remove();
      }

      const el = document.createElement("section");
      el.className = `${Constants.CLASS_GROUP_BLOCK} ${this.themeClass}`;
      el.setAttribute(Constants.ATTR_GROUP_BLOCK, "1");

      el.innerHTML = [
        `<div class="${Constants.CLASS_GROUP_BLOCK_TITLE}"></div>`,
        `<div class="${Constants.CLASS_GROUP_BLOCK_SUBTITLE}"></div>`,
        `<p class="${Constants.CLASS_GROUP_BLOCK_META}"></p>`,
        `<div class="${Constants.CLASS_GROUP_BLOCK_ACTIONS}">`,
        '<button type="button" data-action="expand-all">Expand all</button>',
        '<button type="button" data-action="expand-more">Expand 10 more</button>',
        '<button type="button" data-action="restore">Restore original view</button>',
        "</div>"
      ].join("");

      el.querySelector('[data-action="expand-all"]').addEventListener("click", (event) => {
        event.preventDefault();
        this.onExpandAll();
      });

      el.querySelector('[data-action="expand-more"]').addEventListener("click", (event) => {
        event.preventDefault();
        this.onExpandMore();
      });

      el.querySelector('[data-action="restore"]').addEventListener("click", (event) => {
        event.preventDefault();
        this.onRestoreAll();
      });

      this.element = el;
      this.logger.log("group block mounted");
    }
  }

  root.ChatTrim.GroupedBlock = GroupedBlock;
})();
