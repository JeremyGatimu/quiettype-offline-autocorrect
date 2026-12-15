(function (root) {
  'use strict';
  const data = root.QuietTypeData;
  const WORD = /[\p{L}]+(?:['’][\p{L}]+)?/u;
  const contractions = new Set(["don't", "doesn't", "didn't", "can't", "won't", "isn't", "aren't", "wasn't", "weren't", "haven't", "hasn't", "hadn't", "wouldn't", "couldn't", "shouldn't", "mustn't", "mightn't", "i'm", "i've", "i'll", "i'd", "you're", "they're", "we've", "they've", "that's", "what's", "who's", "here's", "there's", "let's"]);
  const keyRows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const neighbors = new Map();
  for (let row = 0; row < keyRows.length; row++) for (let col = 0; col < keyRows[row].length; col++) {
    const k = keyRows[row][col], set = new Set();
    for (let r = Math.max(0, row - 1); r <= Math.min(2, row + 1); r++) for (let c = Math.max(0, col - 1); c <= Math.min(keyRows[r].length - 1, col + 1); c++) if (keyRows[r][c] !== k) set.add(keyRows[r][c]);
    neighbors.set(k, set);
  }

  function editDistance(a, b, max = 3) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prevPrev = null, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i]; let min = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(row[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
        if (prevPrev && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prevPrev[j - 2] + 1);
        row[j] = v; min = Math.min(min, v);
      }
      if (min > max) return max + 1;
      prevPrev = prev; prev = row;
    }
    return prev[b.length];
  }

  function casePattern(source, target, sentenceStart) {
    if (source === source.toUpperCase() && /\p{L}/u.test(source)) return target.toLocaleUpperCase('en-US');
    if (source[0] === source[0].toUpperCase() && source.slice(1) === source.slice(1).toLowerCase()) return target[0].toLocaleUpperCase('en-US') + target.slice(1);
    if (sentenceStart) return target[0].toLocaleUpperCase('en-US') + target.slice(1);
    return target;
  }

  function isSentenceStart(context) { return !context.trim() || /[.!?]["')\]]?\s*$/.test(context); }
  function nextWord(context) { const m = context.match(/^\s*([\p{L}]+)(?:\b|$)/u); return m ? m[1].toLowerCase() : ''; }
  function previousWord(context) { const m = context.match(/([\p{L}]+(?:['’][\p{L}]+)?)\s*$/u); return m ? m[1].toLowerCase() : ''; }
  function isVerbLike(word) { return /(?:ing|ed)$/.test(word) || new Set(['go','come','leave','eat','run','walk','work','play','help','call','wait','be','do','have','make','take','see','say','know','feel','look','get','try','want','need','welcome']).has(word); }

  function contextualCorrection(word, context) {
    const lower = word.toLowerCase(), next = nextWord(context), prev = previousWord(context);
    if (lower === 'too' && /^(?:school|home|work|bed|class|church|college|office|hospital|the|a|an|my|our|your|his|her|their|this|that)$/.test(next) && /^(?:go|went|going|want|need|drive|walk|run|come|back|head|return|send|take|bring|came|travel|moved|move|to)$/.test(prev)) return 'to';
    if (lower === 'too' && /^(?:go|come|leave|eat|run|walk|work|play|help|call|wait|be|do|have|make|take|see|say|know|feel|get|try|visit|learn|read|write|study|buy|find|tell|ask|use|make|watch|sleep)$/.test(next) && /^(?:want|need|try|like|love|have|has|had|going|plan|plans|planned|hope|hopes|hopeful|would|could|should|ought|used|able|trying|wanted|loves)$/.test(prev)) return 'to';
    if (lower === 'their' && isVerbLike(next)) return "they're";
    if (lower === 'your' && /^(?:welcome|right|wrong|late|early|here|there|amazing|great|nice|kind|funny|sure|correct|beautiful|ready)$/.test(next)) return "you're";
    return null;
  }

  function contextualPrevious(context, followingWord) {
    const match = context.match(/([\p{L}]+)\s+$/u);
    if (!match) return null;
    const source = match[1], lower = source.toLowerCase(), prefix = context.slice(0, match.index);
    const next = followingWord.toLowerCase(), prior = previousWord(prefix);
    let target = null;
    if (lower === 'their' && isVerbLike(next)) target = "they're";
    else if (lower === 'your' && /^(?:welcome|right|wrong|late|early|here|there|amazing|great|nice|kind|funny|sure|correct|beautiful|ready)$/.test(next)) target = "you're";
    else if (lower === 'id' && /^(?:go|call|like|love|try|rather|better|have|be|come|help|take|make|say|think|know|see|tell|ask|find|use|buy|leave|stay|work|write|read|play|eat|visit|learn|wait|do)$/.test(next)) target = "I'd";
    else if (lower === 'lets' && /^(?:go|call|try|make|take|see|do|begin|start|eat|leave|look|play|talk|work|keep|find|use|help|remember|wait)$/.test(next)) target = "let's";
    else if (lower === 'ill' && /^(?:go|call|try|make|take|see|do|help|come|tell|ask|find|use|write|read|play|eat|visit|learn|wait|be|have|send|bring|check|let|keep|look)$/.test(next)) target = "I'll";
    else if (lower === 'too' && /^(?:school|home|work|bed|class|church|college|office|hospital|the|a|an|my|our|your|his|her|their|this|that)$/.test(next) && /^(?:go|went|going|want|need|drive|walk|run|come|back|head|return|send|take|bring|came|travel|moved|move|to)$/.test(prior)) target = 'to';
    else if (lower === 'too' && /^(?:go|come|leave|eat|run|walk|work|play|help|call|wait|be|do|have|make|take|see|say|know|feel|get|try|visit|learn|read|write|study|buy|find|tell|ask|use|watch|sleep)$/.test(next) && /^(?:want|need|try|like|love|have|has|had|going|plan|plans|planned|hope|would|could|should|ought|used|able|trying|wanted|loves)$/.test(prior)) target = 'to';
    if (!target) return null;
    return { source, replacement: casePattern(source, target, isSentenceStart(prefix)) };
  }

  function generatedCandidates(input, dictionary) {
    const found = new Set();
    if (input.length < 3 || input.length > 18) return found;
    const add = candidate => { if (candidate !== input && dictionary.has(candidate)) found.add(candidate); };
    for (let i = 0; i < input.length; i++) {
      add(input.slice(0, i) + input.slice(i + 1)); // extra character
      if (i + 1 < input.length) add(input.slice(0, i) + input[i + 1] + input[i] + input.slice(i + 2));
      for (const ch of neighbors.get(input[i]) || []) add(input.slice(0, i) + ch + input.slice(i + 1));
      // Missing key: keep the search bounded and prefer candidates with known frequency.
      for (const ch of 'abcdefghijklmnopqrstuvwxyz') add(input.slice(0, i) + ch + input.slice(i));
    }
    for (const ch of 'abcdefghijklmnopqrstuvwxyz') add(input + ch);
    return found;
  }

  function suggest(rawWord, context, dictionary, personal = new Set(), rejected = {}) {
    if (!rawWord || !WORD.test(rawWord) || /[^\p{L}'’]/u.test(rawWord)) return null;
    const lower = rawWord.toLocaleLowerCase('en-US');
    const sentenceStart = isSentenceStart(context);
    const proper = data.properCase[lower];
    if (proper && rawWord === lower) return proper;
    if (lower === 'i' && rawWord === 'i') return 'I';
    const titleCase = rawWord[0] === rawWord[0].toLocaleUpperCase('en-US') && rawWord.slice(1) === rawWord.slice(1).toLocaleLowerCase('en-US');
    if (rawWord !== lower && rawWord !== rawWord.toLocaleUpperCase('en-US') && !titleCase) return null;
    if (personal.has(lower) || rejected[lower]) return null;

    // Some physical keyboards emit an extra d. Try removing one d from each
    // adjacent pair, but only accept a result the lexicon or correction list
    // can support. Running the ordinary engine on each candidate also handles
    // a doubled d inside a word that has another common spelling error.
    if (!dictionary.has(lower) && /dd/.test(lower)) {
      const candidates = new Set();
      for (let i = 0; i < lower.length - 1; i++) {
        if (lower[i] === 'd' && lower[i + 1] === 'd') candidates.add(lower.slice(0, i + 1) + lower.slice(i + 2));
      }
      for (const candidate of candidates) {
        if (data.corrections[candidate] && !rejected[lower]) return casePattern(rawWord, data.corrections[candidate], sentenceStart);
        if (dictionary.has(candidate)) return casePattern(rawWord, candidate, sentenceStart);
        const corrected = suggest(candidate, context, dictionary, personal, rejected);
        if (corrected) return casePattern(rawWord, corrected, sentenceStart);
      }
    }

    const contextual = contextualCorrection(rawWord, context);
    if (contextual) return casePattern(rawWord, contextual, sentenceStart);

    let correction = data.corrections[lower];
    if (!correction && contractions.has(lower)) correction = lower;
    if (!correction && dictionary.has(lower)) {
      if (sentenceStart && rawWord === lower && lower !== 'i') return rawWord[0].toLocaleUpperCase('en-US') + rawWord.slice(1);
      return null;
    }
    if (!correction && rawWord !== lower) return null; // Preserve intentional/mixed capitalization.

    if (!correction && dictionary.size) {
      const candidates = [...generatedCandidates(lower, dictionary)];
      let best = null, bestScore = -Infinity, tied = false;
      for (const candidate of candidates) {
        const distance = editDistance(lower, candidate, 1);
        if (distance !== 1) continue;
        const rank = data.frequencies[candidate] || 0;
        if (rank < 4) continue;
        let keyBonus = 0;
        for (let i = 0; i < Math.min(lower.length, candidate.length); i++) if (lower[i] !== candidate[i] && neighbors.get(candidate[i])?.has(lower[i])) keyBonus = 0.15;
        const score = rank - distance * 2 + keyBonus;
        if (score > bestScore) { best = candidate; bestScore = score; tied = false; }
        else if (score === bestScore) tied = true;
      }
      if (best && !tied) correction = best;
    }
    if (!correction) return sentenceStart && rawWord === lower ? rawWord[0].toLocaleUpperCase('en-US') + rawWord.slice(1) : null;
    if (rejected[lower] === correction) return null;
    return casePattern(rawWord, correction, sentenceStart);
  }

  root.QuietTypeEngine = { editDistance, suggest, contextualCorrection, contextualPrevious, generatedCandidates };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.QuietTypeEngine;
})(globalThis);
