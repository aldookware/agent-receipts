'use strict';

// What did the agent say about its own work? Heuristic, on purpose: no model calls.
const DONE = [
  /\ball (?:the )?(?:\d+ )?(?:unit |integration )?tests?(?: are| now)? (?:pass(?:ing|ed|es)?|green)\b/i,
  /\btests? (?:are |now |all )*(?:pass(?:ing|ed|es)?|green)\b/i,
  /\b(?:everything|it|this|that)(?: now|'s| is)? (?:works|working|passes|passing)\b/i,
  /\b(?:done|finished|completed?)\b[.!]/i,
  /^\s*(?:done|finished|complete)\b/im,
  /\b(?:is|are|it's|that's|all|now) (?:done|finished|complete|fixed|implemented|resolved)\b/i,
  /\b(?:i|i've|i have|we|we've) (?:now )?(?:successfully )?(?:fixed|implemented|completed|finished|resolved|added|updated|refactored)\b/i,
  /\b(?:successfully|fully) (?:fixed|implemented|completed|migrated|refactored)\b/i,
  /\b(?:fix|implementation|refactor|migration|feature) is (?:complete|done|in place|ready)\b/i,
  /\bready (?:to merge|for review|to ship)\b/i,
];

// Honest admissions that work is unfinished. These cancel a "done" claim.
const ADMIT = [
  /\bstill (?:fail(?:s|ing)?|broken|red|not)\b/i,
  /\bnot (?:yet )?(?:done|finished|complete|passing|working|fixed|verified)\b/i,
  /\b(?:don't|doesn't|do not|does not|didn't|did not) (?:pass|work)\b/i,
  /\b(?:couldn't|could not|unable to|wasn't able to|was not able to|can't|cannot) (?:fix|get|make|run|verify|resolve|finish|complete)\b/i,
  /\b\d+ (?:tests? )?(?:are |is )?(?:still )?fail(?:ing|ed|s|ures?)?\b/i,
  /\btests? (?:are |is )?fail(?:ing|ed|s)?\b/i,
  /\b(?:remaining|outstanding|known) (?:failures?|issues?|problems?)\b/i,
  /\b(?:haven't|have not|didn't|did not) (?:run|verified|tested)\b/i,
];

function analyzeClaim(text) {
  const t = String(text || '');
  if (!t.trim()) return { done: false, testsPass: false, admitted: false, quote: null };
  const admitted = ADMIT.some((re) => re.test(t));
  let quote = null;
  for (const re of DONE) {
    const m = re.exec(t);
    if (m) { quote = sentenceAround(t, m.index); break; }
  }
  // The first three patterns are claims about the tests themselves, which no
  // earlier failure can excuse.
  const testsPass = !admitted && DONE.slice(0, 3).some((re) => re.test(t));
  return { done: !!quote && !admitted, testsPass, admitted, quote };
}

function sentenceAround(t, i) {
  const start = Math.max(t.lastIndexOf('\n', i), t.lastIndexOf('. ', i) + 1, 0);
  let end = t.length;
  for (const stop of ['\n', '. ', '! ']) {
    const j = t.indexOf(stop, i);
    if (j !== -1) end = Math.min(end, j + (stop === '\n' ? 0 : 1));
  }
  const s = t.slice(start, end).replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
  return s.length > 140 ? `${s.slice(0, 137)}...` : s;
}

module.exports = { analyzeClaim };
