# ChatGPT DOM Trimmer

ChatGPT DOM Trimmer is a Chrome extension (Manifest V3) that improves browser-side performance on very long ChatGPT conversations.

It works only on the rendered page DOM and does **not** modify OpenAI backend memory, server-side conversation history, or network requests.

## Features

- Auto-runs on `chat.openai.com` and `chatgpt.com` conversation pages.
- Detects chat message nodes with fallback selector strategies.
- Keeps only the latest **N** messages visible/rendered (`N` configurable).
- Trimming modes:
  - `collapse` (default, safest): collapses older message content into lightweight placeholders.
  - `hide`: hides older messages visually.
  - `remove` (**experimental**): removes older message nodes from DOM with in-session restoration cache.
- Popup controls:
  - Enable/disable behavior
  - Trim mode selector
  - Keep last N
  - Trim now
  - Restore hidden messages
  - Debug mode toggle
  - Live status text
- Floating in-page control:
  - Trim now
  - Restore
  - Pause/Resume
  - Draggable panel
- Uses `chrome.storage.sync` for persistent settings.
- MutationObserver-based auto-retrim with debouncing.
- Best-effort streaming detection to avoid trimming during active assistant generation.

## Default Settings

- `enabled`: `true`
- `trimMode`: `collapse`
- `keepLastN`: `20`
- `debug`: `false`
- `overlayEnabled`: `true`

## Project Structure

- `manifest.json`
- `src/background/service-worker.js`
- `src/shared/constants.js`
- `src/shared/storage.js`
- `src/content/dom-utils.js`
- `src/content/trimmer.js`
- `src/content/overlay.js`
- `src/content/content.js`
- `src/content/styles.css`
- `src/popup/popup.html`
- `src/popup/popup.css`
- `src/popup/popup.js`

## Install (Load Unpacked)

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this project folder.

## How It Works

1. Content script detects message elements inside ChatGPT page `<main>`.
2. Extension computes the oldest messages beyond `keepLastN`.
3. Depending on selected mode, old messages are collapsed/hidden/removed.
4. MutationObserver watches for incoming new messages and retrims with debounce.
5. If streaming is active (for example, Stop button visible), trimming is deferred.

## Warnings

- `remove` mode is experimental and may be less stable across ChatGPT UI updates.
- Restoration for remove mode is guaranteed only within the same live page session while cached references still exist.
- ChatGPT DOM can change; selector updates may be required in future.

## Known Limitations

- Streaming detection is best-effort and depends on ChatGPT UI markers.
- Message selectors are defensive but not guaranteed against major UI redesigns.
- Some ChatGPT interactions can re-render message trees, reducing remove-mode restoration reliability.

## Manual Test Checklist

1. Load a long conversation and verify old messages are collapsed by default.
2. Change mode in popup to `hide` and `remove` and confirm behavior.
3. Adjust keep-last-N and verify trimming threshold updates.
4. Click **Trim now** from popup and overlay.
5. Click **Restore hidden messages** and verify restoration.
6. Generate a new assistant response and verify trimming is delayed until streaming settles.
7. Toggle extension disabled and verify full conversation restoration.
8. Switch chats and verify extension re-evaluates correctly.

## Future Improvements

- Per-conversation custom settings.
- Better visual summary for removed groups (range of trimmed messages).
- Optional keyboard shortcuts for trim/restore/pause.
- More granular streaming-state heuristics tied to last assistant turn.
