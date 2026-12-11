function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isScore(value) {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

export function findDestination(destinations, id) {
  if (!Array.isArray(destinations)) {
    throw new Error("旅行先データの形式が正しくありません。");
  }

  const matches = destinations.filter(destination => destination && destination.id === id);
  if (matches.length !== 1) {
    throw new Error(`旅行先ID ${id} はデータに1件必要です。`);
  }
  return matches[0];
}

export function scoreDestination(answers, destination, requiredOptions) {
  const { scoring } = destination;
  const criteria = Object.entries(requiredOptions);
  if (!isRecord(scoring) || criteria.length === 0 ||
      Object.keys(scoring).length !== criteria.length) {
    throw new Error("採点項目が不足しているか、定義と一致しません。");
  }

  const scores = Object.fromEntries(criteria.map(([key, options]) => {
    const rule = scoring[key];
    if (!hasOwn(scoring, key) || !isRecord(rule) || !isRecord(rule.scores) ||
        !hasOwn(rule, "fallback") || !isScore(rule.fallback) ||
        Object.keys(rule.scores).length !== options.length ||
        !options.every(value => hasOwn(rule.scores, value) && isScore(rule.scores[value]))) {
      throw new Error(`採点項目 ${key} の点数表または既定点が正しくありません。`);
    }

    const value = answers[key];
    return [key, hasOwn(rule.scores, value) ? rule.scores[value] : rule.fallback];
  }));

  const sum = Object.values(scores).reduce((total, score) => total + score, 0);
  return { scores, total: Math.round(sum / criteria.length) };
}
