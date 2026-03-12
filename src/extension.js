"use strict";

const vscode = require("vscode");
const { loadConfig } = require("./config");
const { createLogger } = require("./util/logger");
const { createRuleEngine } = require("./rules/ruleEngine");
const { createAudioPlayer } = require("./audio/player");
const { createTerminalMonitor } = require("./terminal/monitor");
const { createRoundRobinStore } = require("./state/roundRobinStore");

function activate(context) {
  const logger = createLogger(vscode, "Terminal Sound Alerts");
  const roundRobinStore = createRoundRobinStore();
  const audioPlayer = createAudioPlayer({ vscode, context, logger });

  let activeMonitor = undefined;
  let activeConfig = loadConfig(vscode.workspace);

  const rebuildMonitor = () => {
    const config = loadConfig(vscode.workspace);
    activeConfig = config;
    const ruleEngine = createRuleEngine({
      config,
      logger,
      roundRobinStore,
    });

    if (activeMonitor) {
      activeMonitor.dispose();
      activeMonitor = undefined;
    }

    activeMonitor = createTerminalMonitor({
      vscode,
      config,
      logger,
      ruleEngine,
      audioPlayer,
    });

    const workspaceSummary =
      Array.isArray(vscode.workspace.workspaceFolders) &&
      vscode.workspace.workspaceFolders.length > 0
        ? vscode.workspace.workspaceFolders
            .map((folder) => folder.name)
            .join(",")
        : "none";
    logger.info(
      `Config loaded: enabled=${config.enabled}, advancedRules=${config.advancedRules.length}, presetRules=${config.presetRules.length}, keywordRules=${config.keywordRules.length}, failureRules=${config.failureRules.length}, maxOutputBytes=${config.maxOutputBytes}, debugLogEvents=${config.debugLogEvents}, workspaceFolders=${workspaceSummary}`
    );
  };

  rebuildMonitor();
  const startupRefreshTimer = setTimeout(() => {
    logger.info("Startup refresh: rebuilding monitor after initial activation.");
    rebuildMonitor();
  }, 1200);

  context.subscriptions.push(
    logger,
    vscode.commands.registerCommand(
      "terminalSoundAlerts.playTestSound",
      async () => {
        logger.info("Play Test Sound requested. Refreshing config.");
        rebuildMonitor();

        const soundPath = getFirstConfiguredSound(activeConfig);
        if (!soundPath) {
          logger.warn("Play Test Sound requested but no configured sounds found.");
          vscode.window.showWarningMessage(
            "Terminal Sound Alerts: no sound configured in advancedRules/presetRules/keywordRules/failureRules."
          );
          return;
        }

        const played = await audioPlayer.play(soundPath);
        if (played) {
          logger.info(`Play Test Sound succeeded for "${soundPath}".`);
          vscode.window.showInformationMessage(
            `Terminal Sound Alerts: test sound played (${soundPath}).`
          );
          return;
        }

        logger.warn(`Play Test Sound failed for "${soundPath}".`);
        vscode.window.showErrorMessage(
          "Terminal Sound Alerts: test sound failed. Check Output -> Terminal Sound Alerts."
        );
      }
    ),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration("terminalSoundAlerts")) {
        return;
      }

      logger.info("Configuration changed. Rebuilding monitor.");
      rebuildMonitor();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      logger.info("Workspace folders changed. Rebuilding monitor.");
      rebuildMonitor();
    }),
    {
      dispose: () => {
        clearTimeout(startupRefreshTimer);
        if (activeMonitor) {
          activeMonitor.dispose();
        }
      },
    }
  );
}

function getFirstConfiguredSound(config) {
  if (!config) {
    return "";
  }

  for (const rule of config.advancedRules) {
    if (Array.isArray(rule.sounds) && rule.sounds.length > 0) {
      return rule.sounds[0];
    }
  }

  for (const rule of config.presetRules) {
    if (Array.isArray(rule.sounds) && rule.sounds.length > 0) {
      return rule.sounds[0];
    }
  }

  for (const rule of config.keywordRules) {
    if (Array.isArray(rule.sounds) && rule.sounds.length > 0) {
      return rule.sounds[0];
    }
  }

  for (const rule of config.failureRules) {
    if (Array.isArray(rule.sounds) && rule.sounds.length > 0) {
      return rule.sounds[0];
    }
  }

  return "";
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
