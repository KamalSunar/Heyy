"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { createRuleEngine } = require("../../src/rules/ruleEngine");
const {
  matchesAdvancedRule,
  matchesExitCondition,
  matchesTextCondition,
} = require("../../src/rules/matcher");
const { createRoundRobinStore } = require("../../src/state/roundRobinStore");

function createLogger() {
  const messages = {
    info: [],
    warn: [],
    error: [],
  };

  return {
    info(message) {
      messages.info.push(message);
    },
    warn(message) {
      messages.warn.push(message);
    },
    error(message) {
      messages.error.push(message);
    },
    messages,
  };
}

function createBaseConfig() {
  return {
    selectionMode: "random",
    advancedRules: [],
    presetRules: [],
    keywordRules: [],
    failureRules: [],
  };
}

test("advanced rule uses AND semantics across command, output, and exit", () => {
  const logger = createLogger();
  const rule = {
    type: "advanced",
    id: "combo",
    enabled: true,
    when: {
      command: { matchType: "contains", pattern: "npm run build", caseSensitive: false },
      output: { matchType: "regex", pattern: "TypeError", caseSensitive: false },
      exit: { mode: "failure", codes: [] },
    },
  };

  const allMatch = matchesAdvancedRule(
    rule,
    {
      commandLine: "npm run build",
      outputText: "TypeError: x is undefined",
      exitCode: 1,
    },
    logger
  );
  assert.equal(allMatch, true);

  const outputMissing = matchesAdvancedRule(
    rule,
    {
      commandLine: "npm run build",
      outputText: "build finished",
      exitCode: 1,
    },
    logger
  );
  assert.equal(outputMissing, false);

  const exitMismatch = matchesAdvancedRule(
    rule,
    {
      commandLine: "npm run build",
      outputText: "TypeError: x is undefined",
      exitCode: 0,
    },
    logger
  );
  assert.equal(exitMismatch, false);
});

test("text matcher supports regex/contains and case sensitivity", () => {
  const logger = createLogger();

  assert.equal(
    matchesTextCondition(
      { matchType: "regex", pattern: "TypeError", caseSensitive: false },
      "typeerror: fail",
      logger,
      "regex-case-insensitive"
    ),
    true
  );

  assert.equal(
    matchesTextCondition(
      { matchType: "contains", pattern: "Build Failed", caseSensitive: true },
      "build failed",
      logger,
      "contains-case-sensitive"
    ),
    false
  );

  assert.equal(
    matchesTextCondition(
      { matchType: "contains", pattern: "Build Failed", caseSensitive: false },
      "build failed",
      logger,
      "contains-case-insensitive"
    ),
    true
  );
});

test("exit mode behavior supports any/success/failure/codes", () => {
  assert.equal(matchesExitCondition({ mode: "any", codes: [] }, 0), true);
  assert.equal(matchesExitCondition({ mode: "success", codes: [] }, 0), true);
  assert.equal(matchesExitCondition({ mode: "success", codes: [] }, 2), false);
  assert.equal(matchesExitCondition({ mode: "failure", codes: [] }, 2), true);
  assert.equal(matchesExitCondition({ mode: "failure", codes: [] }, 0), false);
  assert.equal(matchesExitCondition({ mode: "codes", codes: ["2"] }, 2), true);
  assert.equal(
    matchesExitCondition({ mode: "codes", codes: ["unknown"] }, undefined),
    true
  );
  assert.equal(matchesExitCondition({ mode: "codes", codes: [] }, 1), false);
});

test("priority ties use source precedence advanced > preset > keyword > failure", () => {
  const logger = createLogger();
  const roundRobinStore = createRoundRobinStore();
  const config = createBaseConfig();
  config.advancedRules = [
    {
      type: "advanced",
      id: "adv",
      enabled: true,
      priority: 100,
      sounds: ["advanced.wav"],
      when: {
        command: { matchType: "contains", pattern: "npm", caseSensitive: false },
      },
    },
  ];
  config.presetRules = [
    {
      type: "preset",
      id: "preset",
      enabled: true,
      priority: 100,
      sounds: ["preset.wav"],
      when: {
        output: { matchType: "contains", pattern: "TypeError", caseSensitive: false },
      },
    },
  ];
  config.keywordRules = [
    {
      type: "keyword",
      id: "kw",
      enabled: true,
      priority: 100,
      matchType: "contains",
      pattern: "npm",
      caseSensitive: false,
      triggerOn: "always",
      sounds: ["keyword.wav"],
    },
  ];
  config.failureRules = [
    {
      type: "failure",
      id: "fail",
      enabled: true,
      priority: 100,
      exitCodes: ["*"],
      matchUnknownExitCode: true,
      sounds: ["failure.wav"],
    },
  ];

  const engine = createRuleEngine({ config, logger, roundRobinStore });
  const decision = engine.evaluate({
    commandLine: "npm run build",
    outputText: "TypeError: x is undefined",
    exitCode: 1,
  });

  assert.ok(decision);
  assert.equal(decision.ruleId, "adv");
  assert.equal(decision.reason, "advanced:adv");
  assert.equal(decision.soundPath, "advanced.wav");
});

test("winner with empty sounds is skipped and warns once", () => {
  const logger = createLogger();
  const roundRobinStore = createRoundRobinStore();
  const config = createBaseConfig();
  config.advancedRules = [
    {
      type: "advanced",
      id: "missing-sound",
      enabled: true,
      priority: 500,
      sounds: [],
      when: {
        command: { matchType: "contains", pattern: "npm", caseSensitive: false },
      },
    },
  ];
  config.keywordRules = [
    {
      type: "keyword",
      id: "fallback",
      enabled: true,
      priority: 100,
      matchType: "contains",
      pattern: "npm",
      caseSensitive: false,
      triggerOn: "always",
      sounds: ["fallback.wav"],
    },
  ];

  const engine = createRuleEngine({ config, logger, roundRobinStore });
  const first = engine.evaluate({
    commandLine: "npm run build",
    outputText: "",
    exitCode: 0,
  });
  const second = engine.evaluate({
    commandLine: "npm run build",
    outputText: "",
    exitCode: 0,
  });

  assert.equal(first, null);
  assert.equal(second, null);
  assert.equal(logger.messages.warn.length, 1);
  assert.match(logger.messages.warn[0], /no sounds configured/i);
});

test("round-robin selection cycles through sounds", () => {
  const logger = createLogger();
  const roundRobinStore = createRoundRobinStore();
  const config = createBaseConfig();
  config.selectionMode = "roundRobin";
  config.advancedRules = [
    {
      type: "advanced",
      id: "rr-rule",
      enabled: true,
      priority: 120,
      sounds: ["a.wav", "b.wav"],
      selectionMode: "roundRobin",
      when: {
        command: { matchType: "contains", pattern: "npm", caseSensitive: false },
      },
    },
  ];

  const engine = createRuleEngine({ config, logger, roundRobinStore });
  const first = engine.evaluate({
    commandLine: "npm run build",
    outputText: "",
    exitCode: 0,
  });
  const second = engine.evaluate({
    commandLine: "npm run build",
    outputText: "",
    exitCode: 0,
  });

  assert.ok(first);
  assert.ok(second);
  assert.equal(first.soundPath, "a.wav");
  assert.equal(second.soundPath, "b.wav");
});
