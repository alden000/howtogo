// QA-95: smoke:deploy accepts the fixture stop index in fixture mode (preview), strict proxy checks for --expect-live.
import { test } from "node:test";
import assert from "node:assert/strict";
import { stopsInfo, stopsOk } from "../smoke-stops.mjs";

const FIXTURE = { source: "fixture", age: null, asOf: "2026-11-18T00:00:00.000Z", sourceLastUpdated: null, count: 4, building: false };
const PROXY = { source: "proxy", age: 3600, asOf: "2026-11-28T00:00:00.000Z", sourceLastUpdated: "2026-11-27T19:01:12.000Z", count: 5100, building: false };
const NONE = { source: "none", age: null, asOf: null, sourceLastUpdated: null, count: 0, building: true };

test("fixture mode (preview): the fixture index passes (the QA-95 preview answer)", () => {
  assert.equal(stopsOk(FIXTURE, { fixtureMode: true }), true);
  assert.equal(stopsInfo(FIXTURE), "fixture 4@2026-11-18");
});

test("fixture source outside fixture mode, or with --expect-live, fails", () => {
  assert.equal(stopsOk(FIXTURE, { fixtureMode: false }), false);
  assert.equal(stopsOk(FIXTURE, { fixtureMode: true, expectLive: true }), false);
  assert.equal(stopsOk({ ...FIXTURE, age: 5 }, { fixtureMode: true }), false);
  assert.equal(stopsOk({ ...FIXTURE, asOf: null }, { fixtureMode: true }), false);
});

test("proxy and none keep the strict checks (also with --expect-live)", () => {
  for (const o of [{}, { expectLive: true }]) {
    assert.equal(stopsOk(PROXY, o), true);
    assert.equal(stopsOk(NONE, o), true);
    assert.equal(stopsOk({ ...PROXY, age: null }, o), false);
    assert.equal(stopsOk({ ...PROXY, asOf: null }, o), false);
    assert.equal(stopsOk({ ...PROXY, age: -1 }, o), false);
    assert.equal(stopsOk({ ...NONE, asOf: "2026-11-28" }, o), false);
    assert.equal(stopsOk({ ...PROXY, source: "lta" }, o), false);
    assert.equal(stopsOk({ ...PROXY, count: 1.5 }, o), false);
    assert.equal(stopsOk(null, o), false);
  }
  assert.equal(stopsInfo(PROXY), "proxy 5100@2026-11-28 age 1 h");
  assert.equal(stopsInfo(NONE), "none none (building)");
});
