# KeepBulkCopy

Chrome extension for Google Keep that adds a hover-only selector checkbox next to the Pin button on every note, supports single and Ctrl+Click range selection, and copies the full untruncated content of all selected notes to your clipboard as JSON.

## Features
- **Hover-only selector box**: Appears on the top-right corner of each note card, directly to the left of the Pin button when hovering (and remains visible while selected).
- **1-by-1 & Range Selection**: Click checkboxes individually to toggle notes, or select one note and hold `Ctrl` (or `Cmd`/`Shift`) while clicking another to select everything in between.
- **Full Untruncated JSON Export**: Silently opens each selected note's full editor view to extract the complete text or checklist items (not just the truncated grid preview), along with title, labels, pinned status, and note URL/ID.

## Installation (Load Unpacked)
1. Open Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select this `KeepBulkCopy` folder.
4. Open or refresh `https://keep.google.com/`.

## Usage
1. Hover over any Google Keep note and click the checkbox to the left of the Pin button.
2. Select additional notes individually, or hold `Ctrl` and click another note to select all notes in between.
3. Click **Copy JSON** in the floating bottom bar to copy the full JSON array to your clipboard.