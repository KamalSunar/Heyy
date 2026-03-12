"use strict";

const fs = require("fs");
const path = require("path");

const DEFAULT_SELECTION_MODE = "random";
const DEFAULT_MAX_OUTPUT_BYTES = 8192;

const DEFAULT_PRESET_RULES = [
  {
    id: "preset-js-ts-error",
    enabled: true,
    priority: 300,
    sounds: [],
    when: {
      output: {
        matchType: "regex",
        pattern:
          "(TS\\d{3,5}|error TS\\d+|SyntaxError|TypeError|ReferenceError|Cannot find module|Module not found|UnhandledPromiseRejection|ERR_MODULE_NOT_FOUND|Compilation error)",
        caseSensitive: false,
      },
      exit: {
        mode: "any",
      },
    },
  },
  {
    id: "preset-build-fail",
    enabled: true,
    priority: 250,
    sounds: [],
    when: {
      command: {
        matchType: "regex",
        pattern:
          "\\b(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?(?:build|compile)\\b|\\btsc\\b|\\bvite\\s+build\\b|\\bnext\\s+build\\b|\\bwebpack\\b",
        caseSensitive: false,
      },
      exit: {
        mode: "failure",
      },
    },
  },
];

function loadConfig(workspace) {
  const scopeUri =
    Array.isArray(workspace.workspaceFolders) &&
    workspace.workspaceFolders.length > 0
      ? workspace.workspaceFolders[0].uri
      : undefined;
  const scopedCfg = workspace.getConfiguration("terminalSoundAlerts", scopeUri);
  const unscopedCfg = workspace.getConfiguration("terminalSoundAlerts");
  const fileOverrides = loadWorkspaceSettingsFileOverrides(workspace);
  const read = (key, fallback) =>
    readConfigValue(scopedCfg, unscopedCfg, key, fallback);
  const readFinal = (key, fallback) => {
    if (Object.prototype.hasOwnProperty.call(fileOverrides, key)) {
      return fileOverrides[key];
    }
    return read(key, fallback);
  };

  const selectionMode = normalizeSelectionMode(
    readFinal("selectionMode", DEFAULT_SELECTION_MODE)
  );

  return {
    enabled: Boolean(readFinal("enabled", true)),
    selectionMode,
    cooldownMs: normalizeNumber(readFinal("cooldownMs", 800), 0, 60000, 800),
    maxOutputBytes: normalizeNumber(
      readFinal("maxOutputBytes", DEFAULT_MAX_OUTPUT_BYTES),
      1024,
      65536,
      DEFAULT_MAX_OUTPUT_BYTES
    ),
    debugLogEvents: Boolean(readFinal("debugLogEvents", false)),
    warnOnMissingShellIntegration: Boolean(
      readFinal("warnOnMissingShellIntegration", true)
    ),
    failureRules: normalizeFailureRules(readFinal("failureRules", [])),
    keywordRules: normalizeKeywordRules(readFinal("keywordRules", [])),
    advancedRules: normalizeConditionalRules(readFinal("advancedRules", []), {
      fallbackIdPrefix: "advanced",
      fallbackPriority: 100,
      sourceType: "advanced",
    }),
    presetRules: normalizeConditionalRules(
      readFinal("presetRules", DEFAULT_PRESET_RULES),
      {
        fallbackIdPrefix: "preset",
        fallbackPriority: 100,
        sourceType: "preset",
      }
    ),
  };
}

function loadWorkspaceSettingsFileOverrides(workspace) {
  try {
    const folderPath =
      Array.isArray(workspace.workspaceFolders) &&
      workspace.workspaceFolders.length > 0
        ? workspace.workspaceFolders[0].uri.fsPath
        : "";
    if (!folderPath) {
      return {};
    }

    const settingsPath = path.join(folderPath, ".vscode", "settings.json");
    if (!fs.existsSync(settingsPath)) {
      return {};
    }

    const content = fs.readFileSync(settingsPath, "utf8");
    const parsed = parseJsonWithComments(content);
    if (!parsed || typeof parsed !== "object") {
      return {};
    }

    return {
      enabled: parsed["terminalSoundAlerts.enabled"],
      selectionMode: parsed["terminalSoundAlerts.selectionMode"],
      cooldownMs: parsed["terminalSoundAlerts.cooldownMs"],
      maxOutputBytes: parsed["terminalSoundAlerts.maxOutputBytes"],
      debugLogEvents: parsed["terminalSoundAlerts.debugLogEvents"],
      warnOnMissingShellIntegration:
        parsed["terminalSoundAlerts.warnOnMissingShellIntegration"],
      failureRules: parsed["terminalSoundAlerts.failureRules"],
      keywordRules: parsed["terminalSoundAlerts.keywordRules"],
      advancedRules: parsed["terminalSoundAlerts.advancedRules"],
      presetRules: parsed["terminalSoundAlerts.presetRules"],
    };
  } catch (error) {
    return {};
  }
}

function parseJsonWithComments(content) {
  if (typeof content !== "string") {
    return null;
  }

  const withoutBlockComments = content.replace(/\/\*[\s\S]*?\*\//g, "");
  const withoutLineComments = withoutBlockComments.replace(
    /(^|\s)\/\/.*$/gm,
    "$1"
  );
  const normalized = withoutLineComments.replace(/,\s*([}\]])/g, "$1");

  try {
    return JSON.parse(normalized);
  } catch (error) {
    return null;
  }
}

function readConfigValue(scopedCfg, unscopedCfg, key, fallback) {
  const inspected = inspectValue(scopedCfg, key) || inspectValue(unscopedCfg, key);
  if (inspected) {
    if (inspected.workspaceFolderValue !== undefined) {
      return inspected.workspaceFolderValue;
    }
    if (inspected.workspaceValue !== undefined) {
      return inspected.workspaceValue;
    }
    if (inspected.globalValue !== undefined) {
      return inspected.globalValue;
    }
    if (inspected.defaultValue !== undefined) {
      return inspected.defaultValue;
    }
  }

  const scopedValue = scopedCfg.get(key);
  if (scopedValue !== undefined) {
    return scopedValue;
  }

  const unscopedValue = unscopedCfg.get(key);
  if (unscopedValue !== undefined) {
    return unscopedValue;
  }

  return fallback;
}

function inspectValue(cfg, key) {
  if (!cfg || typeof cfg.inspect !== "function") {
    return undefined;
  }

  try {
    return cfg.inspect(key);
  } catch (error) {
    return undefined;
  }
}

function normalizeFailureRules(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  const output = [];
  for (let index = 0; index < input.length; index += 1) {
    const rule = input[index];
    if (!rule || typeof rule !== "object") {
      continue;
    }

    const sounds = normalizeStringArray(rule.sounds);
    if (sounds.length === 0) {
      continue;
    }

    output.push({
      type: "failure",
      id: normalizeId(rule.id, `failure-${index + 1}`),
      enabled: normalizeBoolean(rule.enabled, true),
      priority: normalizeNumber(rule.priority, -10000, 10000, 10),
      exitCodes: normalizeExitCodes(rule.exitCodes),
      matchUnknownExitCode: normalizeBoolean(rule.matchUnknownExitCode, true),
      selectionMode: normalizeSelectionMode(rule.selectionMode),
      sounds,
    });
  }

  return output;
}

function normalizeKeywordRules(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  const output = [];
  for (let index = 0; index < input.length; index += 1) {
    const rule = input[index];
    if (!rule || typeof rule !== "object") {
      continue;
    }

    const pattern = normalizeString(rule.pattern);
    const sounds = normalizeStringArray(rule.sounds);
    if (!pattern || sounds.length === 0) {
      continue;
    }

    const matchType = normalizeMatchType(rule.matchType);
    output.push({
      type: "keyword",
      id: normalizeId(rule.id, `keyword-${index + 1}`),
      enabled: normalizeBoolean(rule.enabled, true),
      priority: normalizeNumber(rule.priority, -10000, 10000, 100),
      matchType,
      pattern,
      caseSensitive: normalizeBoolean(rule.caseSensitive, false),
      triggerOn: normalizeTriggerOn(rule.triggerOn),
      selectionMode: normalizeSelectionMode(rule.selectionMode),
      sounds,
    });
  }

  return output;
}

function normalizeConditionalRules(input, options) {
  if (!Array.isArray(input)) {
    return [];
  }

  const output = [];
  for (let index = 0; index < input.length; index += 1) {
    const rule = input[index];
    if (!rule || typeof rule !== "object") {
      continue;
    }

    const when = normalizeWhen(rule.when);
    if (!when) {
      continue;
    }

    output.push({
      type: options.sourceType,
      id: normalizeId(rule.id, `${options.fallbackIdPrefix}-${index + 1}`),
      enabled: normalizeBoolean(rule.enabled, true),
      priority: normalizeNumber(
        rule.priority,
        -10000,
        10000,
        options.fallbackPriority
      ),
      selectionMode: normalizeSelectionMode(rule.selectionMode),
      sounds: normalizeStringArray(rule.sounds),
      when,
    });
  }

  return output;
}

function normalizeWhen(input) {
  if (!input || typeof input !== "object") {
    return null;
  }

  const command = normalizeTextMatcher(input.command);
  const output = normalizeTextMatcher(input.output);
  const exit = normalizeExitCondition(input.exit);

  if (!command && !output && !exit) {
    return null;
  }

  return {
    command,
    output,
    exit,
  };
}

function normalizeTextMatcher(input) {
  if (!input || typeof input !== "object") {
    return null;
  }

  const pattern = normalizeString(input.pattern);
  if (!pattern) {
    return null;
  }

  return {
    matchType: normalizeMatchType(input.matchType),
    pattern,
    caseSensitive: normalizeBoolean(input.caseSensitive, false),
  };
}

function normalizeExitCondition(input) {
  if (!input || typeof input !== "object") {
    return null;
  }

  const mode = normalizeExitMode(input.mode);
  const codes = mode === "codes" ? normalizeCodeList(input.codes) : [];

  return {
    mode,
    codes,
  };
}

function normalizeExitCodes(input) {
  if (!Array.isArray(input) || input.length === 0) {
    return ["*"];
  }

  const output = [];
  for (const item of input) {
    if (typeof item === "number" && Number.isInteger(item)) {
      output.push(String(item));
      continue;
    }

    if (typeof item === "string" && item.trim().length > 0) {
      output.push(item.trim());
    }
  }

  return output.length > 0 ? output : ["*"];
}

function normalizeCodeList(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  const output = [];
  for (const item of input) {
    if (typeof item === "number" && Number.isInteger(item)) {
      output.push(String(item));
      continue;
    }

    if (typeof item === "string" && item.trim().length > 0) {
      output.push(item.trim());
    }
  }

  return output;
}

function normalizeTriggerOn(value) {
  if (value === "success" || value === "failure") {
    return value;
  }

  return "always";
}

function normalizeSelectionMode(value) {
  if (value === "roundRobin") {
    return "roundRobin";
  }

  return DEFAULT_SELECTION_MODE;
}

function normalizeMatchType(value) {
  if (value === "regex") {
    return "regex";
  }

  return "contains";
}

function normalizeExitMode(value) {
  if (
    value === "success" ||
    value === "failure" ||
    value === "codes" ||
    value === "any"
  ) {
    return value;
  }

  return "any";
}

function normalizeId(value, fallback) {
  const normalized = normalizeString(value);
  return normalized || fallback;
}

function normalizeStringArray(input) {
  if (!Array.isArray(input)) {
    return [];
  }

  const output = [];
  for (const item of input) {
    const normalized = normalizeString(item);
    if (normalized) {
      output.push(normalized);
    }
  }
  return output;
}

function normalizeString(value) {
  if (typeof value !== "string") {
    return "";
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : "";
}

function normalizeBoolean(value, fallback) {
  if (typeof value === "boolean") {
    return value;
  }
  return fallback;
}

function normalizeNumber(value, min, max, fallback) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return fallback;
  }
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

module.exports = {
  loadConfig,
};
