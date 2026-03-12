"use strict";

function createLogger(vscode, channelName) {
  const channel = vscode.window.createOutputChannel(channelName);

  const write = (level, message) => {
    channel.appendLine(`[${new Date().toISOString()}] [${level}] ${message}`);
  };

  return {
    info(message) {
      write("info", message);
    },
    warn(message) {
      write("warn", message);
    },
    error(message) {
      write("error", message);
    },
    dispose() {
      channel.dispose();
    },
  };
}

module.exports = {
  createLogger,
};
