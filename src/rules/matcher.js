"use strict";

function matchesKeywordRule(rule, commandLine, exitCode, logger) {
  if (!rule.enabled) {
    return false;
  }

  if (!commandLine) {
    return false;
  }

  const failed = isFailureExit(exitCode);
  if (rule.triggerOn === "success" && failed) {
    return false;
  }
  if (rule.triggerOn === "failure" && !failed) {
    return false;
  }

  return matchesTextCondition(
    {
      matchType: rule.matchType,
      pattern: rule.pattern,
      caseSensitive: rule.caseSensitive,
    },
    commandLine,
    logger,
    `keyword rule "${rule.id}"`
  );
}

function matchesFailureRule(rule, exitCode) {
  if (!rule.enabled) {
    return false;
  }

  if (exitCode === 0) {
    return false;
  }

  if (exitCode === undefined || exitCode === null) {
    if (!rule.matchUnknownExitCode) {
      return false;
    }
    return rule.exitCodes.includes("*") || rule.exitCodes.includes("unknown");
  }

  const code = String(exitCode);
  return rule.exitCodes.includes("*") || rule.exitCodes.includes(code);
}

function matchesAdvancedRule(rule, input, logger) {
  if (!rule.enabled || !rule.when) {
    return false;
  }

  if (
    rule.when.command &&
    !matchesTextCondition(
      rule.when.command,
      input.commandLine || "",
      logger,
      `${rule.type} rule "${rule.id}" command condition`
    )
  ) {
    return false;
  }

  if (
    rule.when.output &&
    !matchesTextCondition(
      rule.when.output,
      input.outputText || "",
      logger,
      `${rule.type} rule "${rule.id}" output condition`
    )
  ) {
    return false;
  }

  if (rule.when.exit && !matchesExitCondition(rule.when.exit, input.exitCode)) {
    return false;
  }

  return true;
}

function matchesTextCondition(condition, text, logger, contextLabel) {
  if (!condition || !condition.pattern) {
    return false;
  }

  const inputText = typeof text === "string" ? text : "";
  if (condition.matchType === "regex") {
    try {
      const flags = condition.caseSensitive ? "" : "i";
      const re = new RegExp(condition.pattern, flags);
      return re.test(inputText);
    } catch (error) {
      logger.warn(
        `Ignoring ${contextLabel}: invalid regex "${condition.pattern}" (${error.message}).`
      );
      return false;
    }
  }

  const source = condition.caseSensitive
    ? inputText
    : inputText.toLocaleLowerCase();
  const pattern = condition.caseSensitive
    ? condition.pattern
    : condition.pattern.toLocaleLowerCase();

  return source.includes(pattern);
}

function matchesExitCondition(condition, exitCode) {
  if (!condition || !condition.mode) {
    return false;
  }

  if (condition.mode === "any") {
    return true;
  }
  if (condition.mode === "success") {
    return exitCode === 0;
  }
  if (condition.mode === "failure") {
    return isFailureExit(exitCode);
  }

  if (condition.mode === "codes") {
    const codes = Array.isArray(condition.codes) ? condition.codes : [];
    if (codes.length === 0) {
      return false;
    }

    if (exitCode === undefined || exitCode === null) {
      return codes.includes("unknown") || codes.includes("*");
    }

    const code = String(exitCode);
    return codes.includes("*") || codes.includes(code);
  }

  return false;
}

function isFailureExit(exitCode) {
  return exitCode !== 0;
}

module.exports = {
  isFailureExit,
  matchesAdvancedRule,
  matchesExitCondition,
  matchesFailureRule,
  matchesKeywordRule,
  matchesTextCondition,
};
