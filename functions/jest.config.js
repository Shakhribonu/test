module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  rootDir: ".",
  testMatch: ["<rootDir>/test/**/*.test.ts"],
  // All test files share one Firestore emulator instance and un-namespaced
  // top-level collections (users, transactions, ...), so running suites in
  // parallel races their setup/teardown against each other. Run serially.
  maxWorkers: 1,
};
