(() => {
  const root = typeof globalThis !== "undefined" ? globalThis : window;
  root.ChatTrim = root.ChatTrim || {};

  const { Constants } = root.ChatTrim;
  if (!Constants) {
    throw new Error("ChatTrim constants must be loaded before overlay module.");
  }

  class OverlayControl {
    constructor({ onTrim, onRestore, onTogglePause, logger } = {}) {
      this.onTrim = typeof onTrim === "function" ? onTrim : () => {};
      this.onRestore = typeof onRestore === "function" ? onRestore : () => {};
      this.onTogglePause = typeof onTogglePause === "function" ? onTogglePause : () => {};
      this.logger = typeof logger === "function" ? logger : () => {};

      this.root = null;
      this.statusNode = null;
      this.pauseButton = null;
      this.state = {
        enabled: true,
        paused: false,
        mode: Constants.MODES.COLLAPSE,
        keepLastN: Constants.DEFAULT_SETTINGS.keepLastN
      };

      this.dragState = null;
      this._boundDragMove = this._onDragMove.bind(this);
      this._boundDragEnd = this._onDragEnd.bind(this);
    }

    mount() {
      if (this.root || document.getElementById(Constants.OVERLAY_ID)) {
        this.root = document.getElementById(Constants.OVERLAY_ID);
        return;
      }

      const panel = document.createElement("div");
      panel.id = Constants.OVERLAY_ID;
      panel.className = "ct-overlay";
      panel.style.zIndex = String(Constants.OVERLAY_Z_INDEX);

      panel.innerHTML = [
        '<div class="ct-overlay__header" data-drag-handle="1">DOM Trimmer</div>',
        '<div class="ct-overlay__status"></div>',
        '<div class="ct-overlay__actions">',
        '<button type="button" data-action="trim">Trim now</button>',
        '<button type="button" data-action="restore">Restore</button>',
        '<button type="button" data-action="pause">Pause</button>',
        "</div>"
      ].join("");

      this.root = panel;
      this.statusNode = panel.querySelector(".ct-overlay__status");
      this.pauseButton = panel.querySelector('[data-action="pause"]');

      panel.querySelector('[data-action="trim"]').addEventListener("click", () => {
        this.onTrim();
      });

      panel.querySelector('[data-action="restore"]').addEventListener("click", () => {
        this.onRestore();
      });

      this.pauseButton.addEventListener("click", () => {
        this.onTogglePause();
      });

      const handle = panel.querySelector('[data-drag-handle="1"]');
      handle.addEventListener("pointerdown", (event) => this._onDragStart(event));

      document.body.appendChild(panel);
      this.setState(this.state);
      this.logger("overlay mounted");
    }

    unmount() {
      if (!this.root) {
        return;
      }

      this.root.remove();
      this.root = null;
      this.statusNode = null;
      this.pauseButton = null;
      this._onDragEnd();
      this.logger("overlay unmounted");
    }

    setState(partialState = {}) {
      this.state = { ...this.state, ...partialState };

      if (!this.root || !this.statusNode || !this.pauseButton) {
        return;
      }

      const enabledText = this.state.enabled ? "Enabled" : "Disabled";
      const pauseText = this.state.paused ? "Paused" : "Active";
      this.statusNode.textContent = `${enabledText} | ${pauseText} | ${this.state.mode} | keep ${this.state.keepLastN}`;

      this.pauseButton.textContent = this.state.paused ? "Resume" : "Pause";

      const shouldDisableActions = !this.state.enabled;
      const trimButton = this.root.querySelector('[data-action="trim"]');
      const restoreButton = this.root.querySelector('[data-action="restore"]');
      trimButton.disabled = shouldDisableActions;
      restoreButton.disabled = shouldDisableActions;
      this.pauseButton.disabled = shouldDisableActions;
    }

    _onDragStart(event) {
      if (!this.root) {
        return;
      }

      event.preventDefault();

      const rect = this.root.getBoundingClientRect();
      this.dragState = {
        pointerId: event.pointerId,
        offsetX: event.clientX - rect.left,
        offsetY: event.clientY - rect.top
      };

      this.root.style.right = "auto";
      this.root.style.bottom = "auto";
      this.root.style.left = `${rect.left}px`;
      this.root.style.top = `${rect.top}px`;

      window.addEventListener("pointermove", this._boundDragMove);
      window.addEventListener("pointerup", this._boundDragEnd);
      window.addEventListener("pointercancel", this._boundDragEnd);
    }

    _onDragMove(event) {
      if (!this.root || !this.dragState) {
        return;
      }

      const maxX = Math.max(8, window.innerWidth - this.root.offsetWidth - 8);
      const maxY = Math.max(8, window.innerHeight - this.root.offsetHeight - 8);

      const x = Math.min(maxX, Math.max(8, event.clientX - this.dragState.offsetX));
      const y = Math.min(maxY, Math.max(8, event.clientY - this.dragState.offsetY));

      this.root.style.left = `${x}px`;
      this.root.style.top = `${y}px`;
    }

    _onDragEnd() {
      this.dragState = null;
      window.removeEventListener("pointermove", this._boundDragMove);
      window.removeEventListener("pointerup", this._boundDragEnd);
      window.removeEventListener("pointercancel", this._boundDragEnd);
    }
  }

  root.ChatTrim.OverlayControl = OverlayControl;
})();
