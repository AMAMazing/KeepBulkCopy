(() => {
  'use strict';

  const NOTE_CARD_SELECTOR = '.IZ65Hb-n0tgWb';
  const MODAL_CONTAINER_SELECTOR = '.VIpgJd-TUo6Hb';
  const COMPOSER_SELECTOR = '.h1U9Be-xhiy4';
  const PIN_BTN_SELECTORS = [
    '.IZ65Hb-ma6Yeb-INgbqf [aria-label="Pin"]',
    '.IZ65Hb-ma6Yeb-INgbqf [aria-label="Unpin"]',
    '.IZ65Hb-ma6Yeb-INgbqf [data-tooltip-text="Pin"]',
    '.IZ65Hb-ma6Yeb-INgbqf [data-tooltip-text="Unpin"]',
    '.IZ65Hb-ma6Yeb-qwU8Me-INgbqf [role="button"]'
  ].join(', ');

  const selectedCards = new Set();
  let anchorCard = null;
  let isExtracting = false;
  let lastExtractedJson = null;
  let statusTimer = null;
  let scanScheduled = false;

  let floatingBar = null;
  let countEl = null;
  let statusEl = null;
  let copyBtn = null;
  let manualCopyBtn = null;
  let selectAllBtn = null;
  let clearBtn = null;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isGridNoteCard(el) {
    if (!el || !el.matches || !el.matches(NOTE_CARD_SELECTOR)) return false;
    if (el.closest(MODAL_CONTAINER_SELECTOR)) return false;
    if (el.closest(COMPOSER_SELECTOR)) return false;
    if (!el.querySelector('.IZ65Hb-TBnied')) return false;
    return true;
  }

  function getVisibleNoteCards() {
    const container = document.querySelector('.notes-container') || document.body;
    const all = container.querySelectorAll(NOTE_CARD_SELECTOR);
    const result = [];
    for (const el of all) {
      if (isGridNoteCard(el) && isElementVisible(el)) {
        result.push(el);
      }
    }
    return result;
  }

  function createSelectorButton(card) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kbc-selector-btn';
    btn.setAttribute('aria-label', 'Select note for JSON copy');
    btn.setAttribute('aria-pressed', 'false');
    btn.title = 'Select note for JSON copy (Ctrl+Click to select range)';

    const box = document.createElement('span');
    box.className = 'kbc-checkbox-box';
    box.innerHTML =
      '<svg class="kbc-checkbox-icon" viewBox="0 0 16 16" aria-hidden="true">' +
      '<polyline points="3.2 8.4 6.5 11.7 12.8 4.8"></polyline>' +
      '</svg>';
    btn.appendChild(box);

    const stopOnly = (e) => {
      e.stopPropagation();
    };
    btn.addEventListener('pointerdown', stopOnly);
    btn.addEventListener('pointerup', stopOnly);
    btn.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        e.preventDefault();
      }
    });
    btn.addEventListener('mouseup', stopOnly);
    btn.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isExtracting) return;
      handleNoteToggle(card, e.ctrlKey || e.metaKey || e.shiftKey);
    });

    return btn;
  }

  function injectSelectorIntoCard(card) {
    if (!isGridNoteCard(card)) return;
    if (card.querySelector(':scope > .kbc-selector-btn, .kbc-selector-btn')) return;

    const btn = createSelectorButton(card);
    const pinBtn = card.querySelector(PIN_BTN_SELECTORS);

    if (pinBtn && pinBtn.parentElement) {
      pinBtn.parentElement.classList.add('kbc-pin-group');
      pinBtn.parentElement.insertBefore(btn, pinBtn);
    } else {
      const toolbarRight = card.querySelector('.IZ65Hb-ma6Yeb-qwU8Me-INgbqf');
      if (toolbarRight) {
        toolbarRight.classList.add('kbc-pin-group');
        toolbarRight.insertBefore(btn, toolbarRight.firstChild);
      } else {
        const inner = card.querySelector('.IZ65Hb-TBnied') || card;
        btn.classList.add('kbc-fallback-pos');
        inner.appendChild(btn);
      }
    }

    syncCardVisualState(card);
  }

  function syncCardVisualState(card) {
    const selected = selectedCards.has(card);
    card.classList.toggle('kbc-note-selected', selected);
    const btn = card.querySelector('.kbc-selector-btn');
    if (btn) {
      btn.classList.toggle('kbc-checked', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    }
  }

  function handleNoteToggle(card, isRangeModifier) {
    const visibleCards = getVisibleNoteCards();

    if (isRangeModifier && anchorCard && visibleCards.includes(anchorCard)) {
      const startIdx = visibleCards.indexOf(anchorCard);
      const endIdx = visibleCards.indexOf(card);
      if (startIdx !== -1 && endIdx !== -1) {
        const min = Math.min(startIdx, endIdx);
        const max = Math.max(startIdx, endIdx);
        for (let i = min; i <= max; i++) {
          selectedCards.add(visibleCards[i]);
          syncCardVisualState(visibleCards[i]);
        }
        anchorCard = card;
        updateFloatingBar();
        return;
      }
    }

    if (selectedCards.has(card)) {
      selectedCards.delete(card);
      anchorCard = selectedCards.size > 0 ? card : null;
    } else {
      selectedCards.add(card);
      anchorCard = card;
    }
    syncCardVisualState(card);
    updateFloatingBar();
  }

  function ensureFloatingBar() {
    if (floatingBar && floatingBar.isConnected) return;

    floatingBar = document.createElement('div');
    floatingBar.id = 'kbc-floating-bar';
    floatingBar.setAttribute('role', 'region');
    floatingBar.setAttribute('aria-label', 'KeepBulkCopy Actions');

    countEl = document.createElement('span');
    countEl.className = 'kbc-bar-count';

    const hintEl = document.createElement('span');
    hintEl.className = 'kbc-bar-hint';
    hintEl.textContent = 'Ctrl+Click for range';

    copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'kbc-bar-btn kbc-btn-primary';
    copyBtn.textContent = 'Copy JSON';
    copyBtn.addEventListener('click', handleCopyJsonClick);

    manualCopyBtn = document.createElement('button');
    manualCopyBtn.type = 'button';
    manualCopyBtn.className = 'kbc-bar-btn kbc-btn-primary';
    manualCopyBtn.textContent = 'Click to Copy';
    manualCopyBtn.style.display = 'none';
    manualCopyBtn.addEventListener('click', async () => {
      if (!lastExtractedJson) return;
      const ok = await copyTextToClipboard(lastExtractedJson);
      if (ok) {
        manualCopyBtn.style.display = 'none';
        showStatus('Copied to clipboard!', false);
      } else {
        showStatus('Clipboard blocked', true);
      }
    });

    selectAllBtn = document.createElement('button');
    selectAllBtn.type = 'button';
    selectAllBtn.className = 'kbc-bar-btn kbc-btn-secondary';
    selectAllBtn.textContent = 'Select All';
    selectAllBtn.addEventListener('click', () => {
      if (isExtracting) return;
      const visible = getVisibleNoteCards();
      for (const c of visible) {
        selectedCards.add(c);
        syncCardVisualState(c);
      }
      if (visible.length > 0) anchorCard = visible[visible.length - 1];
      updateFloatingBar();
    });

    clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'kbc-bar-btn kbc-btn-secondary';
    clearBtn.textContent = 'Clear';
    clearBtn.addEventListener('click', () => {
      if (isExtracting) return;
      for (const c of Array.from(selectedCards)) {
        selectedCards.delete(c);
        if (c.isConnected) syncCardVisualState(c);
      }
      anchorCard = null;
      manualCopyBtn.style.display = 'none';
      updateFloatingBar();
    });

    statusEl = document.createElement('span');
    statusEl.className = 'kbc-bar-status';
    statusEl.style.display = 'none';

    floatingBar.append(
      countEl,
      hintEl,
      copyBtn,
      manualCopyBtn,
      selectAllBtn,
      clearBtn,
      statusEl
    );
    document.body.appendChild(floatingBar);
  }

  function showStatus(message, isError = false, duration = 3000) {
    ensureFloatingBar();
    if (statusTimer) clearTimeout(statusTimer);
    statusEl.textContent = message;
    statusEl.classList.toggle('kbc-error', isError);
    statusEl.style.display = 'inline';
    if (duration > 0) {
      statusTimer = setTimeout(() => {
        if (statusEl) statusEl.style.display = 'none';
      }, duration);
    }
  }

  function updateFloatingBar() {
    ensureFloatingBar();
    for (const c of Array.from(selectedCards)) {
      if (!c.isConnected) selectedCards.delete(c);
    }
    if (anchorCard && !anchorCard.isConnected) anchorCard = null;

    const count = selectedCards.size;
    countEl.textContent = count === 1 ? '1 note selected' : `${count} notes selected`;
    floatingBar.classList.toggle('kbc-visible', count > 0 || isExtracting);
  }

  function normalizeText(text) {
    return (text || '').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
  }

  function extractDomText(el) {
    if (!el) return '';
    if (isElementVisible(el)) {
      const rendered = el.innerText;
      if (rendered && rendered.length > 0) {
        return normalizeText(rendered);
      }
    }
    const parts = [];
    const blockTags = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.nodeValue || '');
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName;
        if (tag === 'BR') {
          parts.push('\n');
          return;
        }
        const isBlock = blockTags.has(tag) && parts.length > 0 && !parts[parts.length - 1].endsWith('\n');
        if (isBlock) parts.push('\n');
        for (const child of node.childNodes) {
          walk(child);
        }
        if (blockTags.has(tag) && parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
          parts.push('\n');
        }
      }
    }
    walk(el);
    return normalizeText(parts.join(''));
  }

  function extractLabelsFromRoot(root) {
    const labelContainer = root.querySelector('.IZ65Hb-jfdpUb');
    if (!labelContainer) return [];
    const labels = [];
    const seen = new Set();

    const textNodes = labelContainer.querySelectorAll('.XPtOyb-fmcmS, [role="button"] span');
    for (const span of textNodes) {
      if (span.closest('[aria-label*="Remove"], [data-tooltip-text*="Remove"]')) continue;
      const text = (span.textContent || '').trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      labels.push(text);
    }
    return labels;
  }

  function isPinnedInRoot(root) {
    const pinBtn = root.querySelector(PIN_BTN_SELECTORS);
    if (!pinBtn) return false;
    if (pinBtn.getAttribute('aria-pressed') === 'true') return true;
    const label = (pinBtn.getAttribute('aria-label') || pinBtn.getAttribute('data-tooltip-text') || '').toLowerCase();
    return label.includes('unpin');
  }

  function findOpenNoteModal() {
    const modalContainers = document.querySelectorAll(MODAL_CONTAINER_SELECTOR);
    for (const container of modalContainers) {
      if (container.getAttribute('aria-hidden') === 'true') continue;
      if (!isElementVisible(container)) continue;
      const noteRoot = container.querySelector('.IZ65Hb-TBnied');
      if (noteRoot && noteRoot.querySelector('[contenteditable="true"]')) {
        return { container, noteRoot };
      }
    }

    // Structural fallback if Keep renames modal wrapper class
    const allNotes = document.querySelectorAll('.IZ65Hb-TBnied');
    for (const noteRoot of allNotes) {
      if (noteRoot.closest('.gkA7Yd-sKfxWe') || noteRoot.closest(COMPOSER_SELECTOR)) continue;
      if (noteRoot.closest('[aria-hidden="true"]')) continue;
      if (!isElementVisible(noteRoot)) continue;
      if (noteRoot.querySelector('[contenteditable="true"]')) {
        return { container: noteRoot.parentElement || noteRoot, noteRoot };
      }
    }
    return null;
  }

  function extractNoteFromModal(noteRoot, fallbackCard) {
    const titleContainer = noteRoot.querySelector('.IZ65Hb-r4nke-haAclf');
    const titleEditable = titleContainer
      ? titleContainer.querySelector('[contenteditable="true"]')
      : noteRoot.querySelector('[aria-label="Title"][contenteditable="true"]');
    const title = extractDomText(titleEditable);

    const bodyContainer = noteRoot.querySelector('.IZ65Hb-qJTHM-haAclf') || noteRoot;
    const checkboxes = Array.from(bodyContainer.querySelectorAll('[role="checkbox"]'));

    let type = 'text';
    let content = '';
    let items = null;

    if (checkboxes.length > 0) {
      type = 'list';
      items = [];
      for (const cb of checkboxes) {
        const row = cb.closest('[role="listitem"]') || cb.parentElement;
        if (!row) continue;
        const textBox =
          row.querySelector('[contenteditable="true"]') ||
          row.querySelector('[role="textbox"]');
        const text = extractDomText(textBox);
        const checked = cb.getAttribute('aria-checked') === 'true';
        if (text.length === 0 && !checked) continue;
        items.push({ text, checked });
      }
      content = items.map((it) => `${it.checked ? '[x]' : '[ ]'} ${it.text}`).join('\n');
    } else {
      const editables = Array.from(bodyContainer.querySelectorAll('[contenteditable="true"]')).filter(
        (el) => el !== titleEditable
      );
      const visibleEditables = editables.filter((el) => isElementVisible(el));
      const candidates = visibleEditables.length > 0 ? visibleEditables : editables;
      let bestText = '';
      for (const ed of candidates) {
        const txt = extractDomText(ed);
        if (txt.length > bestText.length) bestText = txt;
      }
      content = bestText;
    }

    const labels = extractLabelsFromRoot(noteRoot);
    const pinned = isPinnedInRoot(noteRoot) || (fallbackCard ? isPinnedInRoot(fallbackCard) : false);

    const noteObj = {
      title,
      content,
      type,
      labels,
      pinned
    };

    if (items) {
      noteObj.items = items;
    }

    const hashMatch = window.location.hash.match(/#NOTE\/([^/?&#]+)/i);
    if (hashMatch) {
      noteObj.id = decodeURIComponent(hashMatch[1]);
      noteObj.url = window.location.href;
    }

    return noteObj;
  }

  function extractFallbackFromCard(card) {
    const titleEl = card.querySelector('.IZ65Hb-r4nke-haAclf');
    const bodyEl = card.querySelector('.IZ65Hb-vIzZGf-bVEB4e-qJTHM') || card.querySelector('.IZ65Hb-qJTHM-haAclf');
    return {
      title: extractDomText(titleEl),
      content: extractDomText(bodyEl),
      type: 'text',
      labels: extractLabelsFromRoot(card),
      pinned: isPinnedInRoot(card)
    };
  }

  function dispatchRealClick(target) {
    const opts = { bubbles: true, cancelable: true, view: window, button: 0 };
    target.dispatchEvent(new MouseEvent('mousedown', opts));
    target.dispatchEvent(new MouseEvent('mouseup', opts));
    target.dispatchEvent(new MouseEvent('click', opts));
  }

  function clickNoteCardToOpen(card) {
    const candidates = [
      card.querySelector('.IZ65Hb-qJTHM-haAclf'),
      card.querySelector('.IZ65Hb-r4nke-haAclf'),
      card.querySelector('.IZ65Hb-s2gQvd'),
      card.querySelector('.IZ65Hb-TBnied'),
      card
    ];
    const clickTarget = candidates.find((el) => isElementVisible(el)) || card;
    dispatchRealClick(clickTarget);
  }

  function closeOpenModal(modal) {
    if (!modal || !modal.noteRoot) return;
    const buttons = modal.noteRoot.querySelectorAll('[role="button"], button');
    for (const btn of buttons) {
      const txt = (btn.textContent || '').trim().toLowerCase();
      const aria = (btn.getAttribute('aria-label') || '').trim().toLowerCase();
      if (txt === 'close' || aria === 'close') {
        dispatchRealClick(btn);
        return;
      }
    }
    const esc = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      keyCode: 27,
      which: 27,
      bubbles: true,
      cancelable: true
    });
    (document.activeElement || modal.noteRoot).dispatchEvent(esc);
  }

  async function waitForModalOpen(timeoutMs = 2000) {
    const start = performance.now();
    while (performance.now() - start < timeoutMs) {
      const modal = findOpenNoteModal();
      if (modal) return modal;
      await sleep(20);
    }
    return null;
  }

  async function waitForModalClose(timeoutMs = 2000) {
    const start = performance.now();
    while (performance.now() - start < timeoutMs) {
      if (!findOpenNoteModal()) return true;
      await sleep(20);
    }
    return false;
  }

  async function waitForModalPopulated(modal, hadPreviewText, timeoutMs = 450) {
    const start = performance.now();
    while (performance.now() - start < timeoutMs) {
      const editables = modal.noteRoot.querySelectorAll('[contenteditable="true"]');
      let hasText = false;
      for (const ed of editables) {
        if ((ed.textContent || '').trim().length > 0) {
          hasText = true;
          break;
        }
      }
      if (hasText || !hadPreviewText) {
        await sleep(35);
        return;
      }
      await sleep(20);
    }
  }

  async function extractFullNote(card) {
    const existing = findOpenNoteModal();
    if (existing) {
      closeOpenModal(existing);
      await waitForModalClose(1500);
    }

    const previewText = (card.querySelector('.IZ65Hb-s2gQvd')?.textContent || '').trim();
    clickNoteCardToOpen(card);

    const modal = await waitForModalOpen(2000);
    if (!modal) {
      return extractFallbackFromCard(card);
    }

    await waitForModalPopulated(modal, previewText.length > 0);
    const data = extractNoteFromModal(modal.noteRoot, card);

    closeOpenModal(modal);
    const closed = await waitForModalClose(1500);
    if (!closed) {
      const backdrop = document.querySelector('.VIpgJd-TUo6Hb-x0s8sc, .XKSfm-L9AdLc-bN97Pc');
      if (backdrop) dispatchRealClick(backdrop);
      await waitForModalClose(1000);
    }
    await sleep(35);
    return data;
  }

  async function copyTextToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch (_) {
        return false;
      }
    }
  }

  async function handleCopyJsonClick() {
    if (isExtracting) return;
    const orderedCards = getVisibleNoteCards().filter((c) => selectedCards.has(c));
    if (orderedCards.length === 0) return;

    const savedScrollY = window.scrollY;
    isExtracting = true;
    manualCopyBtn.style.display = 'none';
    copyBtn.disabled = true;
    selectAllBtn.disabled = true;
    clearBtn.disabled = true;
    document.body.classList.add('kbc-extracting');

    const results = [];
    try {
      for (let i = 0; i < orderedCards.length; i++) {
        copyBtn.textContent = `Copying ${i + 1}/${orderedCards.length}...`;
        const noteData = await extractFullNote(orderedCards[i]);
        results.push(noteData);
      }

      const json = JSON.stringify(results, null, 2);
      lastExtractedJson = json;
      const copied = await copyTextToClipboard(json);

      if (copied) {
        const label = results.length === 1 ? '1 note' : `${results.length} notes`;
        showStatus(`Copied ${label} as JSON!`, false, 3500);
      } else {
        manualCopyBtn.style.display = 'inline-flex';
        showStatus('Ready — click "Click to Copy"', true, 0);
      }
    } catch (err) {
      console.error('[KeepBulkCopy] Extraction failed:', err);
      showStatus('Failed to copy notes', true, 4000);
    } finally {
      document.body.classList.remove('kbc-extracting');
      isExtracting = false;
      copyBtn.disabled = false;
      copyBtn.textContent = 'Copy JSON';
      selectAllBtn.disabled = false;
      clearBtn.disabled = false;
      window.scrollTo({ top: savedScrollY, behavior: 'instant' });
      updateFloatingBar();
    }
  }

  function scanNotes() {
    scanScheduled = false;
    const cards = document.querySelectorAll(NOTE_CARD_SELECTOR);
    for (const card of cards) {
      injectSelectorIntoCard(card);
    }
    updateFloatingBar();
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    requestAnimationFrame(scanNotes);
  }

  function init() {
    ensureFloatingBar();
    scanNotes();

    const observer = new MutationObserver(() => {
      scheduleScan();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    window.addEventListener('hashchange', scheduleScan);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();