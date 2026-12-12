const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.RELAY_ALLOWED_ORIGINS = "https://school.example";
const { clientIp, normaliseIp, rateLimited } = require("./server.js");

test("relay does not trust a client supplied forwarded IP", () => {
  const ip = clientIp({
    socket: { remoteAddress: "203.0.113.10" },
    headers: { "x-forwarded-for": "198.51.100.77" },
  });
  assert.equal(ip, "203.0.113.10");
});

test("relay selects the rightmost valid client IP from a trusted proxy chain", () => {
  const ip = clientIp({
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "x-forwarded-for": "198.51.100.77, 192.0.2.8" },
  });
  assert.equal(ip, "192.0.2.8");
  assert.equal(normaliseIp("::ffff:127.0.0.1"), "127.0.0.1");
});

test("relay rate limiter retains the count and blocks after its threshold", () => {
  const key = `test-${process.pid}-${Date.now()}`;
  for (let i = 0; i < 60; i += 1) assert.equal(rateLimited(key), false);
  assert.equal(rateLimited(key), true);
});
