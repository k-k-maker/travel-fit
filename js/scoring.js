export function scoreDestination(answers, destination) {
  const criteria = Object.entries(destination.scoring);
  if (criteria.length === 0) {
    throw new Error("採点項目がありません。");
  }

  const scores = Object.fromEntries(criteria.map(([key, rule]) => {
    const value = answers[key];
    const score = Object.hasOwn(rule.scores, value) ? rule.scores[value] : rule.fallback;
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      throw new Error("採点データが正しくありません。");
    }
    return [key, score];
  }));

  const sum = Object.values(scores).reduce((total, score) => total + score, 0);
  return { scores, total: Math.round(sum / criteria.length) };
}
