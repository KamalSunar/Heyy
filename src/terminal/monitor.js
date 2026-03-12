"use strict";

const { appendOutputChunk } = require("./outputBuffer");

const READ_FLUSH_TIMEOUT_MS = 300;

function createTerminalMonitor({
  vscode,
  config,
  logger,
  ruleEngine,
  audioPlayer,
}) {
  if (!config.enabled) {
    logger.info("Extension disabled by configuration.");
    return new vscode.Disposable(() => {});
  }

  if (typeof vscode.window.onDidEndTerminalShellExecution !== "function") {
    logger.error(
      "This VS Code version does not support terminal shell execution events. Update VS Code to use terminal sound triggers."
    );
    return new vscode.Disposable(() => {});
  }

  let lastPlayedAt = 0;
  const warnedTerminalNames = new Set();
  const warnedReadErrors = new Set();
  const shellAvailabilityTimers = new Set();
  const executionState = new WeakMap();

  const maybeWarnMissingShellIntegration = (terminal) => {
    if (!config.warnOnMissingShellIntegration) {
      return;
    }

    const name = terminal.name || "terminal";
    if (warnedTerminalNames.has(name)) {
      return;
    }

    if (terminal.shellIntegration) {
      return;
    }

    const timer = setTimeout(() => {
      shellAvailabilityTimers.delete(timer);
      if (terminal.shellIntegration || warnedTerminalNames.has(name)) {
        return;
      }

      warnedTerminalNames.add(name);
      logger.warn(
        `Shell integration is unavailable for terminal "${name}". Command events may not be detected.`
      );
    }, 2500);

    shellAvailabilityTimers.add(timer);
  };

  const openTerminalDisposable = vscode.window.onDidOpenTerminal((terminal) => {
    maybeWarnMissingShellIntegration(terminal);
  });

  for (const terminal of vscode.window.terminals) {
    maybeWarnMissingShellIntegration(terminal);
  }

  const commandStartDisposable =
    typeof vscode.window.onDidStartTerminalShellExecution === "function"
      ? vscode.window.onDidStartTerminalShellExecution((event) => {
          const commandLine = normalizeCommandLine(event.execution.commandLine);
          const state = createExecutionState(commandLine);
          executionState.set(event.execution, state);
          state.readPromise = startOutputRead({
            execution: event.execution,
            state,
            config,
            logger,
            warnedReadErrors,
          });

          if (config.debugLogEvents) {
            logger.info(
              `Terminal start: terminal="${event.terminal.name}", command="${commandLine || "<unknown>"}"`
            );
          }
        })
      : new vscode.Disposable(() => {});

  const commandEndDisposable = vscode.window.onDidEndTerminalShellExecution(
    async (event) => {
      try {
        const fallbackCommandLine = normalizeCommandLine(
          event.execution.commandLine
        );
        let state = executionState.get(event.execution);
        if (!state) {
          state = createExecutionState(fallbackCommandLine);
          executionState.set(event.execution, state);
          state.readPromise = startOutputRead({
            execution: event.execution,
            state,
            config,
            logger,
            warnedReadErrors,
          });
        }

        await Promise.race([
          state.readPromise,
          delay(READ_FLUSH_TIMEOUT_MS),
        ]);

        const commandLine = fallbackCommandLine || state.commandLine || "";
        const outputText = state.outputText || "";

        if (config.debugLogEvents) {
          logger.info(
            `Terminal end: terminal="${event.terminal.name}", command="${commandLine || "<unknown>"}", exitCode=${String(event.exitCode)}, outputBytes=${Buffer.byteLength(outputText, "utf8")}`
          );
        }

        const decision = ruleEngine.evaluate({
          commandLine,
          exitCode: event.exitCode,
          outputText,
        });

        if (!decision) {
          if (config.debugLogEvents) {
            logger.info("No matching sound rule for this execution.");
          }
          return;
        }

        const elapsed = Date.now() - lastPlayedAt;
        if (config.cooldownMs > 0 && elapsed < config.cooldownMs) {
          logger.info(
            `Matched ${decision.reason} but skipped due to cooldown (${elapsed}ms < ${config.cooldownMs}ms).`
          );
          return;
        }

        const played = await audioPlayer.play(decision.soundPath);
        if (played) {
          lastPlayedAt = Date.now();
          logger.info(
            `Played sound for rule "${decision.ruleId}" (${decision.reason}).`
          );
          return;
        }

        logger.warn(
          `Rule "${decision.ruleId}" matched but sound playback failed for "${decision.soundPath}".`
        );
      } catch (error) {
        logger.error(`Terminal monitoring error: ${error.message}`);
      } finally {
        executionState.delete(event.execution);
      }
    }
  );

  return vscode.Disposable.from(
    openTerminalDisposable,
    commandStartDisposable,
    commandEndDisposable,
    new vscode.Disposable(() => {
      for (const timer of shellAvailabilityTimers) {
        clearTimeout(timer);
      }
      shellAvailabilityTimers.clear();
    })
  );
}

function createExecutionState(commandLine) {
  return {
    commandLine: commandLine || "",
    outputText: "",
    readPromise: Promise.resolve(),
  };
}

async function startOutputRead({
  execution,
  state,
  config,
  logger,
  warnedReadErrors,
}) {
  if (typeof execution.read !== "function") {
    return;
  }

  try {
    for await (const chunk of execution.read()) {
      state.outputText = appendOutputChunk(
        state.outputText,
        chunk,
        config.maxOutputBytes
      );
    }
  } catch (error) {
    const key = `${error.name || "Error"}:${error.message || ""}`;
    if (!warnedReadErrors.has(key)) {
      warnedReadErrors.add(key);
      logger.warn(`Unable to read terminal output stream: ${error.message}`);
    }
  }
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function normalizeCommandLine(commandLine) {
  if (!commandLine) {
    return "";
  }

  if (typeof commandLine === "string") {
    return commandLine.trim();
  }

  if (typeof commandLine.value === "string") {
    return commandLine.value.trim();
  }

  return "";
}

module.exports = {
  createTerminalMonitor,
};
