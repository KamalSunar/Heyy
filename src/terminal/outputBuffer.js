"use strict";

const { TextDecoder } = require("util");

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

function appendOutputChunk(existing, chunk, maxBytes) {
  const normalizedChunk = normalizeOutputChunk(chunk);
  if (!normalizedChunk) {
    return trimToMaxBytes(existing || "", maxBytes);
  }

  const previous = typeof existing === "string" ? existing : "";
  return trimToMaxBytes(previous + normalizedChunk, maxBytes);
}

function normalizeOutputChunk(chunk) {
  if (typeof chunk === "string") {
    return chunk;
  }
  if (!chunk) {
    return "";
  }

  if (Buffer.isBuffer(chunk)) {
    return chunk.toString("utf8");
  }

  if (chunk instanceof Uint8Array) {
    return utf8Decoder.decode(chunk);
  }

  if (typeof chunk === "object") {
    if (typeof chunk.value === "string") {
      return chunk.value;
    }

    if (typeof chunk.data === "string") {
      return chunk.data;
    }

    if (Buffer.isBuffer(chunk.data)) {
      return chunk.data.toString("utf8");
    }

    if (chunk.data instanceof Uint8Array) {
      return utf8Decoder.decode(chunk.data);
    }
  }

  return "";
}

function trimToMaxBytes(input, maxBytes) {
  const safeInput = typeof input === "string" ? input : "";
  const safeMax = Number.isFinite(maxBytes) ? Math.max(0, maxBytes) : 0;
  if (safeMax <= 0) {
    return "";
  }

  const buffer = Buffer.from(safeInput, "utf8");
  if (buffer.length <= safeMax) {
    return safeInput;
  }

  return buffer.slice(buffer.length - safeMax).toString("utf8");
}

module.exports = {
  appendOutputChunk,
  normalizeOutputChunk,
  trimToMaxBytes,
};
