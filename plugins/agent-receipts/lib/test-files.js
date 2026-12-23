'use strict';

const TEST_FILE = [
  /(^|\/)(tests?|__tests__|specs?|e2e)\//i,
  /\.(test|spec)\.[cm]?[jt]sx?$/i,
  /(^|\/)test_[^/]+\.py$/, /_test\.(py|go|rb|exs?)$/, /_spec\.rb$/,
  /Tests?\.(java|kt|cs|swift)$/, /(^|\/)tests?\.rs$/,
];
const isTestFile = (f) => TEST_FILE.some((re) => re.test(f));

const SOURCE = /\.(?:[cm]?[jt]sx?|py|go|rs|rb|exs?|java|kt|kts|cs|swift|php|scala|dart|c|cpp|cc|h|hpp|m|mm|sh|lua|pl|r|fs|groovy|vue|svelte)$/i;
const isTestSource = (f) => isTestFile(f) && SOURCE.test(f);

module.exports = { isTestFile, isTestSource };
