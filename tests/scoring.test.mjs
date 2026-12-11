import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { scoreDestination } from "../js/scoring.js";

const [portugal] = JSON.parse(readFileSync(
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

for (const budget of budgets) {
  for (const days of daysOptions) {
    for (const climate of climates) {
      test(`Portugal parity: ${budget} / ${days} / ${climate}`, () => {
        const answers = { budget, days, climate };
        assert.equal(scoreDestination(answers, portugal).total, legacyPortugalScore(answers));
      });
    }
  }
}

test("Portugal uses the original fallback scores", () => {
  assert.deepEqual(scoreDestination({ budget: "unknown" }, portugal), {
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
  assert.deepEqual(scoreDestination({ purpose: "nature" }, destination), {
    scores: { purpose: 90 },
    total: 90
  });
});

test("Scoring rejects an empty or invalid rule set", () => {
  assert.throws(() => scoreDestination({}, { scoring: {} }));
  assert.throws(() => scoreDestination({}, {
    scoring: { budget: { scores: {}, fallback: 101 } }
  }));
});
