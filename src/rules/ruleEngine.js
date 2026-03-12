"use strict";

const {
  matchesAdvancedRule,
  matchesKeywordRule,
  matchesFailureRule,
} = require("./matcher");

const SOURCE_ORDER = {
  advanced: 0,
  preset: 1,
  keyword: 2,
  failure: 3,
};

function createRuleEngine({ config, logger, roundRobinStore }) {
  const warnedMissingSoundRuleIds = new Set();

  return {
    evaluate({ commandLine, exitCode, outputText }) {
      const input = {
        commandLine: commandLine || "",
        exitCode,
        outputText: outputText || "",
      };

      const candidates = [];

      collectConditionalRules(candidates, config.advancedRules, input, logger, {
        source: "advanced",
        reasonPrefix: "advanced",
      });

      collectConditionalRules(candidates, config.presetRules, input, logger, {
        source: "preset",
        reasonPrefix: "preset",
      });

      collectKeywordRules(candidates, config.keywordRules, input, logger);
      collectFailureRules(candidates, config.failureRules, input);

      if (candidates.length === 0) {
        return null;
      }

      candidates.sort(compareCandidates);

      const winner = candidates[0];
      if (!Array.isArray(winner.rule.sounds) || winner.rule.sounds.length === 0) {
        if (!warnedMissingSoundRuleIds.has(winner.rule.id)) {
          warnedMissingSoundRuleIds.add(winner.rule.id);
          logger.warn(
            `Rule "${winner.rule.id}" matched but has no sounds configured. Configure sounds to enable playback.`
          );
        }
        return null;
      }

      const selectionMode = winner.rule.selectionMode || config.selectionMode;
      const soundPath = selectSound(
        winner.rule.id,
        winner.rule.sounds,
        selectionMode,
        roundRobinStore
      );

      if (!soundPath) {
        return null;
      }

      return {
        reason: winner.reason,
        ruleId: winner.rule.id,
        soundPath,
        source: winner.source,
      };
    },
  };
}

function collectConditionalRules(candidates, rules, input, logger, options) {
  if (!Array.isArray(rules)) {
    return;
  }

  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index];
    if (!matchesAdvancedRule(rule, input, logger)) {
      continue;
    }

    candidates.push({
      rule,
      source: options.source,
      sourceIndex: index,
      reason: `${options.reasonPrefix}:${rule.id}`,
    });
  }
}

function collectKeywordRules(candidates, rules, input, logger) {
  if (!Array.isArray(rules)) {
    return;
  }

  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index];
    if (!matchesKeywordRule(rule, input.commandLine, input.exitCode, logger)) {
      continue;
    }

    candidates.push({
      rule,
      source: "keyword",
      sourceIndex: index,
      reason: `keyword:${rule.id}`,
    });
  }
}

function collectFailureRules(candidates, rules, input) {
  if (!Array.isArray(rules)) {
    return;
  }

  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index];
    if (!matchesFailureRule(rule, input.exitCode)) {
      continue;
    }

    candidates.push({
      rule,
      source: "failure",
      sourceIndex: index,
      reason: `failure:${rule.id}`,
    });
  }
}

function compareCandidates(a, b) {
  if (a.rule.priority !== b.rule.priority) {
    return b.rule.priority - a.rule.priority;
  }

  const orderA = SOURCE_ORDER[a.source] ?? Number.MAX_SAFE_INTEGER;
  const orderB = SOURCE_ORDER[b.source] ?? Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) {
    return orderA - orderB;
  }

  return a.sourceIndex - b.sourceIndex;
}

function selectSound(ruleId, sounds, selectionMode, roundRobinStore) {
  if (!Array.isArray(sounds) || sounds.length === 0) {
    return "";
  }

  if (selectionMode === "roundRobin") {
    const nextIndex = roundRobinStore.next(ruleId, sounds.length);
    return sounds[nextIndex];
  }

  const index = Math.floor(Math.random() * sounds.length);
  return sounds[index];
}

module.exports = {
  createRuleEngine,
};
