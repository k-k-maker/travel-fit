import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { findDestination, scoreDestination } from "../js/scoring.js";

const destinations = JSON.parse(readFileSync(
  new URL("../data/destinations.json", import.meta.url), "utf8"
));

// Legacy calculatePortugalScore from main at 58be410, with answers passed in.
function legacyPortugalScore(answers) {
  const budgetScores = {
    under15: 40,
    "15to20": 40,
    "20to30": 80,
    "30to40": 100,
    "40to50": 100,
    "50to70": 100,
    over70: 100
  };

  const daysScores = {
    "4": 40,
    "6": 80,
    "8": 100,
    "10": 100,
    "14": 100,
    "15plus": 100
  };
  const climateScores = {
    warm: 100,
    cool: 70,
    cold: 50,
    any: 100
  };

  const budgetScore = budgetScores[answers.budget] ?? 40;
  const daysScore = daysScores[answers.days] ?? 40;
  const climateScore = climateScores[answers.climate] ?? 50;
  return Math.round(
    (budgetScore + daysScore + climateScore) / 3
  );
}

const budgets = ["under15", "15to20", "20to30", "30to40", "40to50", "50to70", "over70"];
const daysOptions = ["4", "6", "8", "10", "14", "15plus"];
const climates = ["warm", "cool", "cold", "any"];
const requiredOptions = { budget: budgets, days: daysOptions, climate: climates };
const portugal = findDestination(destinations, "portugal");

for (const budget of budgets) {
  for (const days of daysOptions) {
    for (const climate of climates) {
      test(`Portugal parity: ${budget} / ${days} / ${climate}`, () => {
        const answers = { budget, days, climate };
        assert.equal(scoreDestination(answers, portugal, requiredOptions).total, legacyPortugalScore(answers));
      });
    }
  }
}

test("Portugal uses the original fallback scores", () => {
  assert.deepEqual(scoreDestination({ budget: "unknown" }, portugal, requiredOptions), {
    scores: { budget: 40, days: 40, climate: 50 },
    total: 43
  });
});

test("Scoring uses the rules of the supplied destination", () => {
  const destination = {
    scope: "domestic",
    type: "region",
    scoring: { purpose: { scores: { nature: 90 }, fallback: 0 } }
  };
  assert.deepEqual(scoreDestination({ purpose: "nature" }, destination, { purpose: ["nature"] }), {
    scores: { purpose: 90 },
    total: 90
  });
});

test("Scoring rejects an empty or invalid rule set", () => {
  assert.throws(() => scoreDestination({}, { scoring: {} }, requiredOptions));
  assert.throws(() => scoreDestination({}, {
    scoring: { budget: { scores: { under15: 40 }, fallback: 101 } }
  }, { budget: ["under15"] }));
});


test("Portugal lookup is independent of its position", () => {
  const unrelated = { id: "fixture" };
  assert.equal(findDestination([unrelated, ...destinations], "portugal"), portugal);
  assert.equal(findDestination([...destinations, unrelated], "portugal"), portugal);
});

test("Missing and duplicate destination IDs are explicit errors", () => {
  assert.throws(() => findDestination([], "portugal"), /portugal/);
  assert.throws(() => findDestination([portugal, portugal], "portugal"), /portugal/);
});

test("Scoring fails when a required criterion is missing", () => {
  const invalid = structuredClone(portugal);
  delete invalid.scoring.climate;
  assert.throws(() => scoreDestination({}, invalid, requiredOptions), /採点項目/);
});

test("Scoring fails when a required option is missing even if it was not selected", () => {
  const invalid = structuredClone(portugal);
  delete invalid.scoring.budget.scores.over70;
  assert.throws(() => scoreDestination({ budget: "under15" }, invalid, requiredOptions), /budget/);
});

test("Scoring fails when an unselected option has an invalid score", () => {
  const invalid = structuredClone(portugal);
  invalid.scoring.days.scores["15plus"] = -1;
  assert.throws(() => scoreDestination({ days: "4" }, invalid, requiredOptions), /days/);
});

test("Scoring fails when a fallback is missing", () => {
  const invalid = structuredClone(portugal);
  delete invalid.scoring.climate.fallback;
  assert.throws(() => scoreDestination({ climate: "warm" }, invalid, requiredOptions), /climate/);
});
