import test from "node:test";
import assert from "node:assert/strict";
import { priorityLabel, priorityScore } from "../sonarqube-client.js";

test("current Medium impact overrides legacy Major severity", () => {
  const score = priorityScore({
    severity: "MAJOR",
    impacts: [
      { softwareQuality: "RELIABILITY", severity: "MEDIUM" }
    ]
  });

  assert.equal(score, 3);
  assert.equal(priorityLabel(score), "Medium");
});

test("highest current impact determines the score", () => {
  const score = priorityScore({
    severity: "MAJOR",
    impacts: [
      { softwareQuality: "RELIABILITY", severity: "MEDIUM" },
      { softwareQuality: "SECURITY", severity: "HIGH" }
    ]
  });

  assert.equal(score, 4);
});

test("legacy severity is used when current impact data is absent", () => {
  assert.equal(priorityScore({ severity: "MAJOR" }), 4);
});

test("unknown severity produces a zero score", () => {
  assert.equal(priorityScore({ severity: "UNKNOWN" }), 0);
  assert.equal(priorityLabel(0), "Informational");
});

test("priority labels match the documented score scale", () => {
  assert.equal(priorityLabel(5), "Critical");
  assert.equal(priorityLabel(4), "High");
  assert.equal(priorityLabel(3), "Medium");
  assert.equal(priorityLabel(2), "Low");
  assert.equal(priorityLabel(1), "Informational");
});

test("legacy severity is used when impact entries are invalid", () => {
  assert.equal(
    priorityScore({
      severity: "MAJOR",
      impacts: [null, "invalid", 42]
    }),
    4
  );
});
