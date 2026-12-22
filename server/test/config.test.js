import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";

test("uses safe local defaults", () => {
  assert.deepEqual(loadConfig({}), {
    host: "127.0.0.1",
    port: 8080,
    environment: "development",
    cookieSecure: false
  });
});

test("accepts explicit host, port, and environment", () => {
  assert.deepEqual(loadConfig({
    HOST: "0.0.0.0",
    PORT: "9090",
    NODE_ENV: "test"
  }), {
    host: "0.0.0.0",
    port: 9090,
    environment: "test",
    cookieSecure: false
  });
});

test("rejects invalid ports", () => {
  assert.throws(() => loadConfig({ PORT: "70000" }), /PORT must be an integer/);
  assert.throws(() => loadConfig({ PORT: "not-a-port" }), /PORT must be an integer/);
});
