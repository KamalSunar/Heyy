"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  appendOutputChunk,
  normalizeOutputChunk,
  trimToMaxBytes,
} = require("../../src/terminal/outputBuffer");

test("rolling output keeps last N bytes", () => {
  let current = "";
  current = appendOutputChunk(current, "123456", 8);
  current = appendOutputChunk(current, "7890", 8);

  assert.equal(current, "34567890");
  assert.equal(Buffer.byteLength(current, "utf8"), 8);
});

test("appendOutputChunk supports object chunks from terminal stream", () => {
  let current = "";
  current = appendOutputChunk(current, { value: "abc" }, 10);
  current = appendOutputChunk(current, { data: "def" }, 10);

  assert.equal(current, "abcdef");
});

test("normalizeOutputChunk handles Uint8Array and unknown input", () => {
  const bytes = new Uint8Array([101, 114, 114, 111, 114]);
  assert.equal(normalizeOutputChunk(bytes), "error");
  assert.equal(normalizeOutputChunk(null), "");
  assert.equal(normalizeOutputChunk({}), "");
});

test("trimToMaxBytes returns tail of oversized text", () => {
  const trimmed = trimToMaxBytes("abcdefghij", 4);
  assert.equal(trimmed, "ghij");
});
