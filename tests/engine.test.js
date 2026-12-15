'use strict';
const assert = require('node:assert/strict');
require('../data/dictionary.js');
require('../data/wordlist.js');
require('../data/plainspell-corrections.js');
const engine = require('../engine.js');
const words = globalThis.QuietTypeWordSet;
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('✓', name); }
function corrected(input, context = 'I said ') { return engine.suggest(input, context, words); }

test('bundled local dictionary loads', () => assert.ok(words.size > 100000));
test('common misspellings and contractions are corrected', () => {
  const expected = { teh:'the', recieve:'receive', definately:'definitely', seperate:'separate', becuase:'because', adress:'address', thier:'their', writting:'writing', occured:'occurred', tommorow:'tomorrow', dont:"don't", cant:"can't", doesnt:"doesn't", luv:'love', cookis:'cookies' };
  for (const [from, to] of Object.entries(expected)) assert.equal(corrected(from), to, from);
});
test('imported measured typo pairs correct errors and recognize uncommon targets', () => {
  assert.equal(corrected('solitare'), 'solitaire');
  assert.equal(corrected('calculater'), 'calculator');
  assert.equal(corrected('tumeric'), 'turmeric');
  assert.equal(corrected('pruritis'), 'pruritus');
  assert.equal(corrected('alot'), 'a lot');
  assert.equal(words.has('pruritus'), true);
  assert.equal(corrected('weill'), null); // valid word: never force the listed typo pair
});
test('extra repeated d from a keyboard is removed only when the result is supported', () => {
  assert.equal(corrected('andd'), 'and');
  assert.equal(corrected('goodd'), 'good');
  assert.equal(corrected('adddres'), 'address');
  assert.equal(corrected('address'), null);
  assert.equal(corrected('add'), null);
});
test('single missing, extra, transposed and adjacent-key errors use dictionary scoring', () => {
  assert.equal(corrected('wrold'), 'world'); // transposition
  assert.equal(corrected('helllo'), 'hello'); // extra repeated letter
  assert.equal(corrected('gopd'), 'good'); // adjacent keyboard key
  assert.equal(corrected('speling'), 'spelling'); // missing letter
  assert.equal(engine.editDistance('wrold', 'world'), 1);
  assert.equal(engine.editDistance('speling', 'spelling'), 1);
});
test('context resolves contractions and homophones from the following word', () => {
  assert.deepEqual(engine.contextualPrevious('I went too ', 'school'), { source:'too', replacement:'to' });
  assert.deepEqual(engine.contextualPrevious('I want too ', 'go'), { source:'too', replacement:'to' });
  assert.deepEqual(engine.contextualPrevious('Their ', 'going'), { source:'Their', replacement:"They're" });
  assert.deepEqual(engine.contextualPrevious('Your ', 'welcome'), { source:'Your', replacement:"You're" });
  assert.deepEqual(engine.contextualPrevious('id ', 'like'), { source:'id', replacement:"I'd" });
  assert.equal(engine.suggest('id', 'I found an ', words), null);
});
test('valid words and valid homophone contexts are left unchanged', () => {
  assert.equal(corrected('ate', 'I '), null);
  assert.equal(corrected('food', 'I ate the '), null);
  assert.equal(corrected('their', 'This is '), null);
  assert.equal(corrected('too', 'I want to go '), null);
});
test('capitalization and punctuation casing are preserved', () => {
  assert.equal(corrected('i', ''), 'I');
  assert.equal(corrected('hello', ''), 'Hello');
  assert.equal(corrected('TEH', 'I said '), 'THE');
  assert.equal(corrected('tEh', 'I said '), null);
  assert.equal(corrected('london', 'I moved to '), 'London');
});
test('uncertain words are kept and learned/rejected words are respected', () => {
  assert.equal(corrected('qzxyzplm'), null);
  assert.equal(engine.suggest('teh', 'I said ', words, new Set(['teh']), {}), null);
  assert.equal(engine.suggest('teh', 'I said ', words, new Set(), { teh:'the' }), null);
});
console.log(`\n${passed} engine checks passed.`);
