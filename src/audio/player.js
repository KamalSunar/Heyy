"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const PROCESS_TIMEOUT_MS = 15000;
const STDERR_PREVIEW_BYTES = 240;

function createAudioPlayer({ vscode, context, logger }) {
  const linuxPlayers = detectLinuxPlayers(logger);
  let missingPlayerWarningShown = false;

  return {
    async play(soundPathSetting) {
      const soundPath = resolveSoundPath(vscode, context, soundPathSetting);
      if (!soundPath) {
        logger.warn(`Skipping sound, invalid path "${soundPathSetting}".`);
        return false;
      }

      if (!fs.existsSync(soundPath)) {
        logger.warn(`Sound file does not exist: ${soundPath}`);
        return false;
      }

      if (process.platform === "darwin") {
        const result = await runProcess("afplay", [soundPath], {
          timeoutMs: PROCESS_TIMEOUT_MS,
          captureStderr: true,
        });
        if (result.status !== "ok" && result.stderrPreview) {
          logger.warn(`afplay failed: ${result.stderrPreview}`);
        }
        return result.status === "ok";
      }

      if (process.platform === "win32") {
        return playOnWindows(soundPath, logger);
      }

      if (process.platform === "linux") {
        return playOnLinux(soundPath, linuxPlayers, logger, () => {
          if (missingPlayerWarningShown) {
            return;
          }
          missingPlayerWarningShown = true;
          logger.warn(
            "No supported Linux audio player was detected for this file type. Use .wav or install one of: ffplay, mpv, mpg123, play, pw-play."
          );
        });
      }

      return false;
    },
  };
}

async function playOnLinux(
  soundPath,
  linuxPlayers,
  logger,
  showMissingPlayerWarning
) {
  const extension = path.extname(soundPath).toLocaleLowerCase();
  const candidates = pickLinuxCandidates(linuxPlayers, extension);

  if (candidates.length === 0) {
    showMissingPlayerWarning();
    return false;
  }

  const failures = [];
  for (const player of candidates) {
    const result = await runProcess(player.command, player.args(soundPath), {
      timeoutMs: PROCESS_TIMEOUT_MS,
      captureStderr: true,
    });

    if (result.status === "ok") {
      return true;
    }

    failures.push({
      id: player.id,
      status: result.status,
      stderrPreview: result.stderrPreview,
    });
  }

  const failureSummary = failures
    .map((item) => {
      if (item.stderrPreview) {
        return `${item.id}:${item.status} (${item.stderrPreview})`;
      }
      return `${item.id}:${item.status}`;
    })
    .join("; ");
  logger.warn(`Audio playback failed for "${soundPath}". Backends: ${failureSummary}`);

  if (extension === ".mp3" && !hasMp3CapableBackend(candidates)) {
    logger.warn(
      "Only wav-oriented Linux players are available. Use .wav or install an mp3-capable backend (ffplay/mpv/mpg123/play)."
    );
  }

  return false;
}

function hasMp3CapableBackend(candidates) {
  const ids = new Set(candidates.map((item) => item.id));
  return (
    ids.has("ffplay") || ids.has("mpv") || ids.has("mpg123") || ids.has("play")
  );
}

function detectLinuxPlayers(logger) {
  if (process.platform !== "linux") {
    return [];
  }

  const players = [
    {
      id: "ffplay",
      command: "ffplay",
      extensions: ["*"],
      args: (soundPath) => [
        "-nodisp",
        "-autoexit",
        "-loglevel",
        "quiet",
        soundPath,
      ],
    },
    {
      id: "mpv",
      command: "mpv",
      extensions: ["*"],
      args: (soundPath) => ["--no-video", "--really-quiet", soundPath],
    },
    {
      id: "play",
      command: "play",
      extensions: ["*"],
      args: (soundPath) => ["-q", soundPath],
    },
    {
      id: "mpg123",
      command: "mpg123",
      extensions: [".mp3"],
      args: (soundPath) => ["-q", soundPath],
    },
    {
      id: "pw-play",
      command: "pw-play",
      extensions: [".wav", ".ogg", ".flac", ".mp3", ".au", ".aiff"],
      args: (soundPath) => [soundPath],
    },
    {
      id: "paplay",
      command: "paplay",
      extensions: [".wav", ".ogg", ".flac", ".aiff", ".au"],
      args: (soundPath) => [soundPath],
    },
    {
      id: "aplay",
      command: "aplay",
      extensions: [".wav", ".au", ".voc"],
      args: (soundPath) => [soundPath],
    },
    {
      id: "canberra-gtk-play",
      command: "canberra-gtk-play",
      extensions: [".wav", ".ogg"],
      args: (soundPath) => ["-f", soundPath],
    },
    {
      id: "gst-play-1.0",
      command: "gst-play-1.0",
      extensions: ["*"],
      args: (soundPath) => ["--no-interactive", "-q", soundPath],
    },
  ];

  const available = players.filter((player) => commandExists(player.command));
  logger.info(
    `Detected Linux audio backends: ${
      available.length > 0
        ? available.map((player) => player.id).join(", ")
        : "none"
    }`
  );

  return available;
}

function pickLinuxCandidates(players, extension) {
  if (!Array.isArray(players) || players.length === 0) {
    return [];
  }

  const exactMatch = players.filter((player) =>
    player.extensions.includes(extension)
  );
  const wildcard = players.filter((player) => player.extensions.includes("*"));

  const output = [];
  const seen = new Set();
  for (const player of [...exactMatch, ...wildcard]) {
    if (seen.has(player.id)) {
      continue;
    }
    seen.add(player.id);
    output.push(player);
  }

  return output;
}

function commandExists(command) {
  const result = spawnSync("which", [command], {
    stdio: "ignore",
  });

  return result.status === 0;
}

function resolveSoundPath(vscode, context, soundPathSetting) {
  if (typeof soundPathSetting !== "string" || soundPathSetting.trim() === "") {
    return "";
  }

  const normalized = soundPathSetting.trim();
  if (path.isAbsolute(normalized)) {
    return normalized;
  }

  if (normalized.startsWith("~/")) {
    return path.join(os.homedir(), normalized.slice(2));
  }

  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (workspaceFolder) {
    return path.resolve(workspaceFolder.uri.fsPath, normalized);
  }

  return path.resolve(context.extensionPath, normalized);
}

function playOnWindows(soundPath, logger) {
  const escaped = soundPath.replace(/'/g, "''");
  const script = [
    "$player = New-Object System.Media.SoundPlayer",
    `$player.SoundLocation = '${escaped}'`,
    "$player.Load()",
    "$player.PlaySync()",
  ].join("; ");

  return runProcess(
    "powershell",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      timeoutMs: PROCESS_TIMEOUT_MS,
      captureStderr: true,
    }
  ).then((result) => {
    if (result.status !== "ok" && result.stderrPreview) {
      logger.warn(`PowerShell audio playback failed: ${result.stderrPreview}`);
    }
    return result.status === "ok";
  });
}

function runProcess(command, args, options = {}) {
  const timeoutMs = options.timeoutMs || PROCESS_TIMEOUT_MS;
  const captureStderr = Boolean(options.captureStderr);

  return new Promise((resolve) => {
    let settled = false;
    const spawnOptions = captureStderr
      ? { stdio: ["ignore", "ignore", "pipe"] }
      : { stdio: "ignore" };
    const child = spawn(command, args, spawnOptions);
    let stderr = "";

    if (captureStderr && child.stderr) {
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
        if (Buffer.byteLength(stderr, "utf8") > STDERR_PREVIEW_BYTES) {
          stderr = Buffer.from(stderr, "utf8")
            .slice(0, STDERR_PREVIEW_BYTES)
            .toString("utf8");
        }
      });
    }

    const finish = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      resolve({
        ...result,
        stderrPreview: sanitizeStderr(stderr),
      });
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch (error) {
        // Ignore kill errors when process has already exited.
      }
      finish({ status: "timeout" });
    }, timeoutMs);

    child.on("error", () => {
      clearTimeout(timer);
      finish({ status: "error" });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      finish({ status: code === 0 ? "ok" : "error" });
    });
  });
}

function sanitizeStderr(stderr) {
  if (typeof stderr !== "string" || stderr.trim() === "") {
    return "";
  }

  return stderr.replace(/\s+/g, " ").trim();
}

module.exports = {
  createAudioPlayer,
};
