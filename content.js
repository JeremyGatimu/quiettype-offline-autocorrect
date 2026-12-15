(function () {
  'use strict';
  const STORE_KEY = 'quietType.personalData.v1';
  const dictionary = globalThis.QuietTypeWordSet || new Set();
  const engine = globalThis.QuietTypeEngine;
  const learned = new Set();
  const rejected = Object.create(null);
  const unknownCounts = Object.create(null);
  const undoRecords = new WeakMap();
  const generatedInput = new WeakSet();
  const composing = new WeakSet();
  const selectionAtBoundary = new WeakSet();
  let ready = false, pendingSave = false, saveTimer = 0;

  function devError(message, error) {
    // Development diagnostics contain no field contents or personal vocabulary.
    console.debug('[QuietType]', message, error && error.name ? error.name : '');
  }
  function storageGet() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(STORE_KEY, result => {
          if (chrome.runtime.lastError) devError('Vocabulary could not be read', chrome.runtime.lastError);
          resolve(result && result[STORE_KEY] || {});
        });
      } catch (error) { devError('Vocabulary could not be read', error); resolve({}); }
    });
  }
  function flushStorage() {
    pendingSave = false;
    console.debug('[QuietType] saving local vocabulary');
    try {
      chrome.storage.local.set({ [STORE_KEY]: { learned: [...learned], rejected: { ...rejected }, counts: { ...unknownCounts } } }, () => {
        if (chrome.runtime.lastError) devError('Vocabulary could not be saved', chrome.runtime.lastError);
        else console.debug('[QuietType] local vocabulary saved');
      });
    } catch (error) { devError('Vocabulary could not be saved', error); }
  }
  function saveSoon() {
    pendingSave = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushStorage, 250);
  }
  const loaded = storageGet().then(saved => {
    for (const word of saved.learned || []) if (typeof word === 'string') learned.add(word);
    if (saved.rejected && typeof saved.rejected === 'object') Object.assign(rejected, saved.rejected);
    if (saved.counts && typeof saved.counts === 'object') Object.assign(unknownCounts, saved.counts);
    ready = true;
  });
  if (chrome.storage?.onChanged) chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[STORE_KEY] || pendingSave) return;
    const value = changes[STORE_KEY].newValue || {};
    learned.clear(); for (const word of value.learned || []) learned.add(word);
    for (const key of Object.keys(rejected)) delete rejected[key];
    Object.assign(rejected, value.rejected || {});
  });

  function closestEditor(node) {
    if (!(node instanceof Element)) return null;
    if (node.matches('input,textarea,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]')) return node;
    return node.closest('input,textarea,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]');
  }
  function isEditor(el) {
    if (!el || !el.isConnected || el.disabled || el.readOnly || el.getAttribute('aria-disabled') === 'true') return false;
    if (el instanceof HTMLInputElement && !['text', 'search'].includes(el.type)) return false;
    if (el instanceof HTMLTextAreaElement && el.closest('[data-code-editor],.monaco-editor,.CodeMirror,.ace_editor,.terminal,.xterm')) return false;
    if (el.isContentEditable === false && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return false;
    if (el.closest('[role="code"],[data-code-editor],.monaco-editor,.CodeMirror,.ace_editor,.terminal,.xterm,[class*="code-editor" i]')) return false;
    if (el.getAttribute('spellcheck') === 'false' || el.getAttribute('data-autocorrect') === 'off') return false;
    return true;
  }
  function makeInputEvent(target) {
    const event = new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: null });
    generatedInput.add(target);
    target.dispatchEvent(event);
    queueMicrotask(() => generatedInput.delete(target));
  }
  function getBoundary(inputEvent, text, caret) {
    if (inputEvent.inputType === 'insertLineBreak' && text[caret - 1] === '\n') return '\n';
    if (inputEvent.inputType !== 'insertText' || typeof inputEvent.data !== 'string' || inputEvent.data.length !== 1) return '';
    const char = inputEvent.data, actual = text[caret - 1];
    if (!' .,!?;:)\u000a\u000d\u00a0'.includes(char)) return '';
    if (caret < 1 || actual !== char && !(char === ' ' && actual === '\u00a0')) return '';
    return actual;
  }
  function acceptUnknown(word) {
    const lower = word.toLocaleLowerCase('en-US');
    if (lower.length < 3 || dictionary.has(lower) || learned.has(lower) || rejected[lower] || !/^[\p{L}]+(?:['’][\p{L}]+)?$/u.test(lower)) return;
    unknownCounts[lower] = (unknownCounts[lower] || 0) + 1;
    if (unknownCounts[lower] >= 2) {
      learned.add(lower);
      delete unknownCounts[lower];
      console.debug('[QuietType] added a repeated unfamiliar word to local vocabulary');
    }
    saveSoon();
  }
  function assess(word, context) {
    const lower = word.toLocaleLowerCase('en-US');
    return engine.suggest(word, context, dictionary, learned, rejected);
  }
  function replaceValue(el, start, end, replacement, typed, boundary) {
    return replaceValueMany(el, [{ start, source:typed, replacement }], boundary);
  }
  function replaceValueMany(el, changes, boundary) {
    const applied = [];
    for (const change of [...changes].sort((a, b) => b.start - a.start)) {
      if (el.value.slice(change.start, change.start + change.source.length) !== change.source) return false;
      try { el.setRangeText(change.replacement, change.start, change.start + change.source.length, 'preserve'); }
      catch (_) { return false; }
      const delta = change.replacement.length - change.source.length;
      for (const prior of applied) if (prior.start > change.start) prior.start += delta;
      applied.push({ start:change.start, original:change.source, corrected:change.replacement });
    }
    makeInputEvent(el);
    undoRecords.set(el, { kind:'value', changes:applied, boundary, end:el.selectionStart, at:Date.now() });
    return true;
  }
  function processValueInput(el, event) {
    if (!ready || composing.has(el) || el.selectionStart == null || el.selectionStart !== el.selectionEnd) return;
    const value = el.value, caret = el.selectionStart, boundary = getBoundary(event, value, caret);
    if (!boundary) { if (!generatedInput.has(el)) undoRecords.delete(el); return; }
    const before = value.slice(0, caret - boundary.length);
    const match = before.match(/([\p{L}]+(?:['’][\p{L}]+)?)$/u);
    if (!match) return;
    const word = match[1], start = before.length - word.length;
    const context = before.slice(Math.max(0, start - 120), start);
    const prior = engine.contextualPrevious(before.slice(0, start), word);
    const changes = [];
    if (prior) {
      const priorMatch = before.slice(0, start).match(/([\p{L}]+)\s+$/u);
      if (priorMatch) {
        const priorStart = start - priorMatch[0].length;
        changes.push({ start:priorStart, source:prior.source, replacement:prior.replacement });
      }
    }
    const suggestion = assess(word, context);
    const countedUnknown = !!suggestion && suggestion.toLocaleLowerCase('en-US') === word.toLocaleLowerCase('en-US');
    if (countedUnknown) acceptUnknown(word);
    if (suggestion && suggestion !== word) changes.push({ start, source:word, replacement:suggestion });
    if (changes.length) replaceValueMany(el, changes, boundary);
    else if (!countedUnknown) acceptUnknown(word);
  }
  function textBeforeCaret(node, offset) {
    if (!node || node.nodeType !== Node.TEXT_NODE || offset < 0 || offset > node.data.length) return null;
    return node.data.slice(0, offset);
  }
  function processEditableInput(el, event) {
    if (!ready || composing.has(el)) return;
    const selection = getSelection();
    if (!selection || !selection.isCollapsed || !el.contains(selection.anchorNode)) return;
    const node = selection.anchorNode, offset = selection.anchorOffset;
    const prefix = textBeforeCaret(node, offset);
    if (prefix == null) return;
    // Do not split or normalize formatted nodes: a word crossing a markup boundary is left alone.
    const boundary = getBoundary(event, node.data, offset);
    if (!boundary) { if (!generatedInput.has(el)) undoRecords.delete(el); return; }
    const before = node.data.slice(0, offset - boundary.length);
    const match = before.match(/([\p{L}]+(?:['’][\p{L}]+)?)$/u);
    if (!match) return;
    const word = match[1], start = before.length - word.length;
    const context = node.data.slice(Math.max(0, start - 120), start);
    const prior = engine.contextualPrevious(before.slice(0, start), word);
    const changes = [];
    if (prior) {
      const priorMatch = before.slice(0, start).match(/([\p{L}]+)\s+$/u);
      if (priorMatch) {
        const priorStart = start - priorMatch[0].length;
        changes.push({ start:priorStart, source:prior.source, replacement:prior.replacement });
      }
    }
    const suggestion = assess(word, context);
    const countedUnknown = !!suggestion && suggestion.toLocaleLowerCase('en-US') === word.toLocaleLowerCase('en-US');
    if (countedUnknown) acceptUnknown(word);
    if (suggestion && suggestion !== word) changes.push({ start, source:word, replacement:suggestion });
    if (!changes.length) { if (!countedUnknown) acceptUnknown(word); return; }
    const applied = [];
    for (const change of [...changes].sort((a, b) => b.start - a.start)) {
      if (node.data.slice(change.start, change.start + change.source.length) !== change.source) return;
      node.replaceData(change.start, change.source.length, change.replacement);
      const delta = change.replacement.length - change.source.length;
      for (const priorChange of applied) if (priorChange.start > change.start) priorChange.start += delta;
      applied.push({ start:change.start, original:change.source, corrected:change.replacement });
    }
    makeInputEvent(el);
    undoRecords.set(el, { kind:'editable', node, changes:applied, boundary, end:selection.anchorOffset, at:Date.now() });
  }
  function handleInput(event) {
    const el = closestEditor(event.target);
    if (!isEditor(el)) return;
    if (selectionAtBoundary.has(el)) { selectionAtBoundary.delete(el); undoRecords.delete(el); return; }
    if (generatedInput.has(el)) return;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) processValueInput(el, event);
    else processEditableInput(el, event);
  }
  function applyUndo(el, record) {
    if (Date.now() - record.at > 5000) return false;
    if (record.kind === 'value') {
      if (el.selectionStart !== record.end || el.selectionEnd !== record.end || el.value[record.end - 1] !== record.boundary) return false;
      for (const change of record.changes) if (el.value.slice(change.start, change.start + change.corrected.length) !== change.corrected) return false;
      el.setRangeText('', record.end - 1, record.end, 'preserve');
      let totalDelta = -1;
      for (const change of record.changes.slice().sort((a,b) => b.start - a.start)) {
        const delta = change.original.length - change.corrected.length;
        el.setRangeText(change.original, change.start, change.start + change.corrected.length, 'preserve');
        for (const prior of record.changes) if (prior.start > change.start) prior.start += delta;
        totalDelta += delta;
      }
      const caret = record.end + totalDelta;
      el.setSelectionRange(caret, caret);
    } else {
      const selection = getSelection();
      if (!record.node.isConnected || !selection?.isCollapsed || selection.anchorNode !== record.node || selection.anchorOffset !== record.end) return false;
      if (record.node.data[record.end - 1] !== record.boundary) return false;
      for (const change of record.changes) if (record.node.data.slice(change.start, change.start + change.corrected.length) !== change.corrected) return false;
      record.node.deleteData(record.end - 1, 1);
      let totalDelta = -1;
      for (const change of record.changes.slice().sort((a,b) => b.start - a.start)) {
        const delta = change.original.length - change.corrected.length;
        record.node.replaceData(change.start, change.corrected.length, change.original);
        for (const prior of record.changes) if (prior.start > change.start) prior.start += delta;
        totalDelta += delta;
      }
      selection.setPosition(record.node, record.end + totalDelta);
    }
    makeInputEvent(el);
    for (const change of record.changes) rejected[change.original.toLocaleLowerCase('en-US')] = change.corrected.toLocaleLowerCase('en-US');
    undoRecords.delete(el);
    saveSoon();
    return true;
  }
  document.addEventListener('compositionstart', event => { const el = closestEditor(event.target); if (el) composing.add(el); }, true);
  document.addEventListener('compositionend', event => { const el = closestEditor(event.target); if (el) composing.delete(el); }, true);
  document.addEventListener('input', handleInput, true);
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey) return;
    const el = closestEditor(event.target);
    if (!isEditor(el)) return;
    if (event.key.length === 1 && ' .,!?;:)'.includes(event.key)) {
      const hasSelection = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        ? el.selectionStart !== el.selectionEnd
        : !getSelection()?.isCollapsed;
      if (hasSelection) selectionAtBoundary.add(el);
    }
    if (event.key === 'Backspace') {
      const record = undoRecords.get(el);
      if (record && applyUndo(el, record)) event.preventDefault();
    } else if (event.key.length === 1 || ['Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
      // Cursor movement / further editing ends the immediate-reversal window.
      if (event.key.length === 1 || event.key !== 'Backspace') undoRecords.delete(el);
    }
  }, true);
  document.addEventListener('selectionchange', () => {
    // Keep records weakly attached; applyUndo validates the exact current range before changing text.
  }, true);
})();
