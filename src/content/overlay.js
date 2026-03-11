(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants } = root.ChatTrim;
  if (!Constants) {
    throw new Error("ChatTrim constants must be loaded before overlay module.");
  }

  class WidgetOverlay {
    constructor({ onTrim, onRestore, onTogglePause, logger } = {}) {
      this.onTrim = typeof onTrim === "function" ? onTrim : () => {};
      this.onRestore = typeof onRestore === "function" ? onRestore : () => {};
      this.onTogglePause = typeof onTogglePause === "function" ? onTogglePause : () => {};
      this.logger = logger || { log: () => {} };

      this.root = null;
      this.badge = null;
      this.stats = null;
      this.pauseButton = null;

      this.state = {
        enabled: true,
        paused: false,
        streaming: false,
        mode: Constants.MODES.GROUPED,
        widgetCompact: false,
        widgetPosition: Constants.WIDGET_POSITIONS.BOTTOM_RIGHT,
        themeClass: Constants.CLASS_THEME_LIGHT,
        stats: {
          totalMessages: 0,
          visibleMessages: 0,
          hiddenMessages: 0
        }
      };
    }

    mount() {
      if (this.root && this.root.isConnected) {
        return;
      }

      const existing = document.querySelector(`[${Constants.ATTR_WIDGET_ROOT}="1"]`);
      if (existing) {
        existing.remove();
      }

      const rootEl = document.createElement("section");
      rootEl.className = Constants.CLASS_WIDGET;
      rootEl.setAttribute(Constants.ATTR_WIDGET_ROOT, "1");

      rootEl.innerHTML = [
        '<div class="ct-widget__top">',
        '<div class="ct-widget__label">DOM Trimmer</div>',
        `<span class="${Constants.CLASS_WIDGET_BADGE}">Active</span>`,
        "</div>",
        '<div class="ct-widget__stats">',
        '<div><span>Total</span><strong data-stat="total">0</strong></div>',
        '<div><span>Visible</span><strong data-stat="visible">0</strong></div>',
        '<div><span>Hidden</span><strong data-stat="hidden">0</strong></div>',
        "</div>",
        '<div class="ct-widget__meta" data-role="meta"></div>',
        '<div class="ct-widget__actions">',
        '<button type="button" data-action="trim">Trim now</button>',
        '<button type="button" data-action="restore">Restore</button>',
        '<button type="button" data-action="pause">Pause</button>',
        "</div>"
      ].join("");

      rootEl.querySelector('[data-action="trim"]').addEventListener("click", () => this.onTrim());
      rootEl.querySelector('[data-action="restore"]').addEventListener("click", () => this.onRestore());
      rootEl.querySelector('[data-action="pause"]').addEventListener("click", () => this.onTogglePause());

      document.body.appendChild(rootEl);

      this.root = rootEl;
      this.badge = rootEl.querySelector(`.${Constants.CLASS_WIDGET_BADGE}`);
      this.pauseButton = rootEl.querySelector('[data-action="pause"]');
      this.stats = {
        total: rootEl.querySelector('[data-stat="total"]'),
        visible: rootEl.querySelector('[data-stat="visible"]'),
        hidden: rootEl.querySelector('[data-stat="hidden"]')
      };

      this.update(this.state);
      this.logger.log("widget mounted");
    }

    unmount() {
      if (!this.root) {
        return;
      }
      this.root.remove();
      this.root = null;
      this.badge = null;
      this.pauseButton = null;
      this.stats = null;
      this.logger.log("widget unmounted");
    }

    update(nextState = {}) {
      this.state = {
        ...this.state,
        ...nextState,
        stats: {
          ...this.state.stats,
          ...(nextState.stats || {})
        }
      };

      if (!this.root) {
        return;
      }

      this._applyTheme();
      this._applyPosition();
      this._applyCompact();

      const statusLabel = this.state.streaming
        ? "Streaming"
        : this.state.paused
          ? "Paused"
          : this.state.enabled
            ? "Active"
            : "Disabled";

      this.badge.textContent = statusLabel;
      this.badge.setAttribute("data-state", statusLabel.toLowerCase());

      this.stats.total.textContent = String(this.state.stats.totalMessages || 0);
      this.stats.visible.textContent = String(this.state.stats.visibleMessages || 0);
      this.stats.hidden.textContent = String(this.state.stats.hiddenMessages || 0);

      this.pauseButton.textContent = this.state.paused ? "Resume" : "Pause";

      const shouldDisableActions = !this.state.enabled;
      this.root.querySelector('[data-action="trim"]').disabled = shouldDisableActions;
      this.root.querySelector('[data-action="restore"]').disabled = shouldDisableActions;
      this.pauseButton.disabled = shouldDisableActions;

      const meta = this.root.querySelector('[data-role="meta"]');
      meta.textContent = `${this.state.mode} | keep ${this.state.stats.keepLastN || 0}`;
    }

    _applyTheme() {
      this.root.classList.remove(Constants.CLASS_THEME_DARK, Constants.CLASS_THEME_LIGHT);
      this.root.classList.add(this.state.themeClass || Constants.CLASS_THEME_LIGHT);
    }

    _applyPosition() {
      this.root.classList.remove(Constants.CLASS_WIDGET_POS_LEFT, Constants.CLASS_WIDGET_POS_RIGHT);
      if (this.state.widgetPosition === Constants.WIDGET_POSITIONS.BOTTOM_LEFT) {
        this.root.classList.add(Constants.CLASS_WIDGET_POS_LEFT);
      } else {
        this.root.classList.add(Constants.CLASS_WIDGET_POS_RIGHT);
      }
    }

    _applyCompact() {
      if (this.state.widgetCompact) {
        this.root.classList.add(Constants.CLASS_WIDGET_COMPACT);
      } else {
        this.root.classList.remove(Constants.CLASS_WIDGET_COMPACT);
      }
    }
  }

  root.ChatTrim.WidgetOverlay = WidgetOverlay;
})();
