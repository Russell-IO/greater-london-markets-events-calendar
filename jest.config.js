export default {
  testEnvironment: "jsdom",
  collectCoverage: true,
  collectCoverageFrom: [
    "js/core/**/*.js",
    "!js/core/**/*.test.js",
    "scripts/ci/cutover*.js"
  ],
  coverageThreshold: {
    "./scripts/ci/cutoverLedger.js": {branches: 100, functions: 100, lines: 100, statements: 100},
    "./scripts/ci/cutoverLedgerIntegrity.js": {branches: 100, functions: 100, lines: 100, statements: 100},
    "./scripts/ci/cutoverStore.js": {branches: 100, functions: 100, lines: 100, statements: 100},
    "./scripts/ci/cutoverController.js": {branches: 100, functions: 100, lines: 100, statements: 100}
  },
  coverageDirectory: "coverage",
  coverageReporters: ["text", "lcov", "json-summary"]
};
