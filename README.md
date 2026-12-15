# QuietType — Offline Autocorrect

A small Chrome Manifest V3 extension that silently corrects common English typing mistakes at word boundaries. Corrections and vocabulary learning run locally in the browser. There are no remote scripts, services, analytics, or AI components.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `autocorrect-extension` folder.
4. Start typing in a normal web text field. No setup is required.

Chrome cannot inject extensions into its own internal pages, the Chrome Web Store, or some protected editor surfaces. The extension skips password and code-oriented fields, selected text, paste, and IME composition. It only considers a word after a typed space or common punctuation.

## Behaviour

- Corrects a bundled set of frequent misspellings plus 5,000+ filtered measured typo pairs from PlainSpell, and uses a local SCOWL dictionary, QWERTY-aware edit scoring, and a compact frequency table for conservative one-edit suggestions.
- Applies narrow contextual rules for `to`/`too`, `their`/`they're`, `your`/`you're`, and common contractions.
- Preserves existing valid words, mixed-case words, punctuation, and surrounding text. It capitalizes `i` and the first word after sentence boundaries, and recognizes a short list of common proper names.
- Pressing Backspace immediately after an automatic correction restores the typed spelling and records the rejected correction locally.
- Repeatedly accepted unknown words are added to personal vocabulary after their second occurrence. Vocabulary and rejected corrections live in `chrome.storage.local` and survive browser restarts.
- Works with ordinary inputs, textareas, and contenteditable text nodes, including dynamically added fields and React-style controlled inputs. Contenteditable corrections are limited to a single text node to protect rich formatting.

The correction engine is intentionally conservative; it does not attempt to imitate Gboard's private models or all of its language-specific behavior. Dictionary source and licensing are in `data/SCOWL-Copyright.txt`; the bundled US English list comes from [en-wl/wordlist-diff](https://github.com/en-wl/wordlist-diff). The hand-curated correction and frequency tables are in `data/dictionary.js`. The imported typo pairs are generated from `found data/plainspell-most-misspelled-words.csv` by `tools/build-plainspell-corrections.js`; PlainSpell identifies this dataset as CC BY-SA 4.0 and requests credit to PlainSpell and Wiktionary. Rebuild it with `node tools/build-plainspell-corrections.js`. Valid words are excluded as typo sources, ambiguous/unsupported tokens are skipped, and missing accepted targets are added to the local word set. Other supplied files are retained untouched as reference data: word-pair/confusion and spelling-variant files are not safe as unconditional autocorrections; morphology and Holbrook/Birkbeck corpora are not direct correction maps.

## Developer checks

Run the engine unit checks with `node tests/engine.test.js`. The browser suite in `tests/browser.test.js` launches a temporary local page and isolated Chrome profile, loads this extension, and checks input behavior in Chrome. Run it with `node tests/browser.test.js`; Chrome must be installed. `node tests/manual-smoke.js` opens the same fixture in a visible temporary Chrome profile for an interactive keyboard check; type `q` in the terminal to close it. Both test servers and profiles are temporary.

The extension itself does not need a local server or network access after installation.
