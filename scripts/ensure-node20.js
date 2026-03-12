"use strict";

const major = Number.parseInt(process.versions.node.split(".")[0], 10);

if (!Number.isFinite(major) || major < 20) {
  console.error(
    `Node.js 20+ is required for publish tooling. Current: ${process.versions.node}`
  );
  console.error(
    "Use Node 20+ and rerun the command (for example via nvm, fnm, or volta)."
  );
  process.exit(1);
}
