# ChatGPT DOM Trimmer (V2)

ChatGPT DOM Trimmer is a Manifest V3 Chrome extension that improves browser performance in very long ChatGPT conversations.

It is a **client-side rendering helper only**.
It only changes what is visible in your browser DOM and does **not** modify:
- OpenAI backend memory
- server-side conversation history
- network requests or payloads
- model memory/state

## Problem Solved

Long chats can become slow because too many historical messages stay mounted in the page DOM.
V2 solves this with a cleaner UX: instead of repeating one placeholder row per hidden message, it compresses older messages into a **single grouped summary block**.

## Core Features

- Auto-runs on `chat.openai.com` and `chatgpt.com`
- Early initialization (`document_start`) with safe wait-for-chat-root logic
- Message detection with selector fallback strategy
- Live streaming detection and safe trim deferral during generation
- Live stats:
  - total messages
  - visible messages
  - hidden/compressed messages
  - mode and keep-last settings
  - active/paused/streaming state
- Settings persisted in `chrome.storage.sync`

## Modes

### 1) Grouped Compress (Default, Safest)
- Hides older messages beyond keep-last
- Shows one polished grouped block with summary and actions:
  - Expand all
  - Expand 10 more
  - Restore original view
- Prevents visual clutter from repetitive placeholders

### 2) Hide
- Old messages are visually hidden
- Can be restored

### 3) Remove (Experimental)
- Old messages are removed from DOM
- Restoration works only if references remain available in the same page session

## Settings

Popup controls include:
- Enable extension
- Auto-run on page load
- Floating widget enabled/disabled
- Widget compact mode
- Widget position (bottom-right / bottom-left)
- Trim mode (grouped / hide / remove experimental)
- Keep last N visible
- Keep-last presets (10 / 20 / 30 / 50)
- Minimum trim threshold (trim only when total exceeds threshold)
- Debug mode
- Theme preference (auto / dark / light)

## Floating Widget

Optional in-page widget provides:
- Status badge: Active / Paused / Streaming
- Stats: total, visible, hidden
- Actions: Trim now, Restore, Pause/Resume

## Project Structure

- `manifest.json`
- `src/background/service-worker.js`
- `src/shared/constants.js`
- `src/shared/storage.js`
- `src/shared/logger.js`
- `src/content/content.js`
- `src/content/dom-utils.js`
- `src/content/streaming.js`
- `src/content/trimmer.js`
- `src/content/grouped-block.js`
- `src/content/overlay.js`
- `src/content/styles.css`
- `src/popup/popup.html`
- `src/popup/popup.js`
- `src/popup/popup.css`

## Install (Load Unpacked)

1. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this project folder.

## Usage

1. Open a ChatGPT conversation.
2. Open extension popup and set desired keep-last + mode.
3. Keep default grouped mode for safest UX.
4. Use **Trim now** for manual action.
5. Use **Restore** to bring hidden/removed messages back (when possible).

## Limitations

- ChatGPT DOM structure may change over time; selector updates may be required.
- Streaming detection is heuristic and best-effort.
- Remove mode is experimental and less robust than grouped mode.
- Restore for remove mode is session-bound and not guaranteed after major rerenders/navigation.

## Warning: Remove Mode

`remove` mode can be less stable and should be used only if grouped/hide are not enough.

## Future Improvements

- Per-conversation profiles (different keep-last/threshold per chat)
- Keyboard shortcuts for trim/restore/pause
- Optional chunk grouping (e.g., 1-50, 51-100) with collapsible stacks
- More advanced streaming heuristics tied to per-turn state
