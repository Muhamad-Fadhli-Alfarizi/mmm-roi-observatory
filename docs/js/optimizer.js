/**
 * Pure ES Module — Marketing Mix Modeling (MMM) Response, mROI & Budget Optimizer.
 * Zero DOM dependencies so it runs identically in the browser and Node.js unit tests.
 */

export const DEFAULT_OPTIMIZER_STEPS = 1000;

export function steadyStateAdstock(weeklySpend, theta) {
  const s = Math.max(Number(weeklySpend) || 0, 0);
  const denom = Math.max(1 - (Number(theta) || 0), 1e-6);
  return s / denom;
}

export function hillSaturationRatio(adstock, alpha, gamma) {
  const a = Math.max(Number(adstock) || 0, 0);
  if (a <= 0) return 0;
  const al = Number(alpha);
  const g = Math.max(Number(gamma) || 1e-9, 1e-9);
  const aPow = Math.pow(a, al);
  const gPow = Math.pow(g, al);
  return aPow / (aPow + gPow);
}

export function hillResponse(weeklySpend, params) {
  const s = Math.max(Number(weeklySpend) || 0, 0);
  const beta = Number(params?.beta) || 0;
  if (s <= 0 || beta <= 0) return 0;
  const aStar = steadyStateAdstock(s, params.theta);
  return beta * hillSaturationRatio(aStar, params.alpha, params.gamma);
}

export function saturationPct(weeklySpend, params) {
  const s = Math.max(Number(weeklySpend) || 0, 0);
  if (s <= 0) return 0;
  const aStar = steadyStateAdstock(s, params.theta);
  return hillSaturationRatio(aStar, params.alpha, params.gamma) * 100;
}

/**
 * Exact analytical derivative df(x)/dx at constant weekly spend x.
 */
export function marginalRoi(weeklySpend, params) {
  const s = Math.max(Number(weeklySpend) || 0, 0);
  const beta = Number(params?.beta) || 0;
  if (s <= 0 || beta <= 0) return 0;
  const denomTheta = Math.max(1 - (Number(params.theta) || 0), 1e-6);
  const aStar = s / denomTheta;
  const alpha = Number(params.alpha);
  const gamma = Math.max(Number(params.gamma) || 1e-9, 1e-9);
  const aPow = Math.pow(aStar, alpha);
  const gPow = Math.pow(gamma, alpha);
  const sDenom = aPow + gPow;
  const dAdstock = (beta * alpha * gPow * Math.pow(aStar, alpha - 1)) / (sDenom * sDenom);
  return dAdstock / denomTheta;
}

export function classifyMroi(mroi) {
  if (mroi > 1.3) {
    return {
      status: 'Room to Grow',
      technicalStatus: 'Under-spent',
      tone: 'grow',
    };
  }
  if (mroi >= 0.9) {
    return {
      status: 'Balanced',
      technicalStatus: 'Near Optimal',
      tone: 'balanced',
    };
  }
  return {
    status: 'Maxed Out',
    technicalStatus: 'Saturated',
    tone: 'maxed',
  };
}

/**
 * Evaluate a weekly spend allocation dictionary against fitted channel parameters.
 */
export function evaluateMix(spendMap, channels) {
  let totalSpend = 0;
  let totalRevenue = 0;
  const perChannel = {};

  for (const ch of channels) {
    const spend = Math.max(Number(spendMap[ch.id] ?? ch.avg_weekly_spend) || 0, 0);
    const revenue = hillResponse(spend, ch.params);
    const avgRoi = spend > 0 ? revenue / spend : 0;
    const mroi = marginalRoi(spend, ch.params);
    const satPct = saturationPct(spend, ch.params);
    const cls = classifyMroi(mroi);
    perChannel[ch.id] = {
      id: ch.id,
      label: ch.label,
      spend,
      revenue,
      avgRoi,
      mroi,
      saturationPct: satPct,
      status: cls.status,
      technicalStatus: cls.technicalStatus,
      tone: cls.tone,
    };
    totalSpend += spend;
    totalRevenue += revenue;
  }

  return {
    perChannel,
    totalSpend,
    totalRevenue,
    blendedRoi: totalSpend > 0 ? totalRevenue / totalSpend : 0,
    netProfit: totalRevenue - totalSpend,
  };
}

/**
 * Deterministic greedy marginal-ascent budget optimizer with pairwise polish.
 * Respects locked channels (keeps them fixed at currentValues[id] or avg_weekly_spend)
 * and enforces [bounds.min_weekly, bounds.max_weekly] on all unlocked channels.
 */
export function optimizeBudget(totalBudget, channels, locks = {}, currentValues = null, steps = DEFAULT_OPTIMIZER_STEPS) {
  const lockedSet = new Set(
    Object.entries(locks)
      .filter(([, isLocked]) => Boolean(isLocked))
      .map(([id]) => id)
  );

  let lockedSpend = 0;
  let minUnlocked = 0;
  let maxUnlocked = 0;
  const result = {};
  const unlocked = [];

  for (const ch of channels) {
    const lo = Number(ch.bounds?.min_weekly ?? 0);
    const hi = Number(ch.bounds?.max_weekly ?? Math.max(ch.avg_weekly_spend * 1.8, lo));
    if (lockedSet.has(ch.id)) {
      const fixedVal = Math.max(
        0,
        Number(currentValues?.[ch.id] ?? ch.avg_weekly_spend) || 0
      );
      result[ch.id] = fixedVal;
      lockedSpend += fixedVal;
    } else {
      result[ch.id] = lo;
      minUnlocked += lo;
      maxUnlocked += hi;
      unlocked.push({ ch, lo, hi });
    }
  }

  if (unlocked.length === 0) {
    return result;
  }

  const desiredUnlocked = Math.max(0, Number(totalBudget) - lockedSpend);
  const clampedUnlocked = Math.min(Math.max(desiredUnlocked, minUnlocked), maxUnlocked);
  let remaining = clampedUnlocked - minUnlocked;

  if (remaining > 1e-9) {
    const baseDelta = remaining / steps;
    const maxIters = steps * (unlocked.length + 2);
    for (let s = 0; s < maxIters && remaining > 1e-6; s += 1) {
      let bestItem = null;
      let bestMroi = -1;
      for (const item of unlocked) {
        const cur = result[item.ch.id];
        if (cur + 1e-9 >= item.hi) continue;
        const stepSize = Math.min(baseDelta, remaining, item.hi - cur);
        const m = marginalRoi(cur + 0.5 * stepSize, item.ch.params);
        if (m > bestMroi) {
          bestMroi = m;
          bestItem = item;
        }
      }
      if (!bestItem) break;
      const cur = result[bestItem.ch.id];
      const add = Math.min(baseDelta, remaining, bestItem.hi - cur);
      result[bestItem.ch.id] = cur + add;
      remaining -= add;
    }
  }

  // Pairwise marginal-equalization polish
  const polishStep = Math.max(clampedUnlocked / 4000, 1);
  for (let iter = 0; iter < 250; iter += 1) {
    let bestGain = 1e-6;
    let bestI = null;
    let bestJ = null;
    for (let a = 0; a < unlocked.length; a += 1) {
      const ia = unlocked[a];
      const sa = result[ia.ch.id];
      if (sa - polishStep < ia.lo) continue;
      const loss = hillResponse(sa, ia.ch.params) - hillResponse(sa - polishStep, ia.ch.params);
      for (let b = 0; b < unlocked.length; b += 1) {
        if (a === b) continue;
        const ib = unlocked[b];
        const sb = result[ib.ch.id];
        if (sb + polishStep > ib.hi) continue;
        const gain = hillResponse(sb + polishStep, ib.ch.params) - hillResponse(sb, ib.ch.params);
        const net = gain - loss;
        if (net > bestGain) {
          bestGain = net;
          bestI = ia;
          bestJ = ib;
        }
      }
    }
    if (!bestI || !bestJ) break;
    result[bestI.ch.id] -= polishStep;
    result[bestJ.ch.id] += polishStep;
  }

  return result;
}

/**
 * Adjust a single channel while preserving `targetTotal` across remaining unlocked channels.
 */
export function rebalanceLockedTotal(changedId, requestedVal, currentMap, channels, locks = {}, targetTotal = null) {
  const next = {};
  for (const ch of channels) {
    next[ch.id] = Number(currentMap[ch.id] ?? ch.avg_weekly_spend) || 0;
  }

  const targetCh = channels.find((c) => c.id === changedId);
  if (!targetCh) return next;

  const total =
    targetTotal !== null
      ? Number(targetTotal)
      : channels.reduce((sum, c) => sum + next[c.id], 0);

  const othersUnlocked = channels.filter(
    (c) => c.id !== changedId && !locks[c.id]
  );
  const lockedOtherSum = channels
    .filter((c) => c.id !== changedId && locks[c.id])
    .reduce((sum, c) => sum + next[c.id], 0);

  const minOthers = othersUnlocked.reduce((sum, c) => sum + c.bounds.min_weekly, 0);
  const maxOthers = othersUnlocked.reduce((sum, c) => sum + c.bounds.max_weekly, 0);

  const feasibleMin = Math.max(targetCh.bounds.min_weekly, total - lockedOtherSum - maxOthers);
  const feasibleMax = Math.min(targetCh.bounds.max_weekly, total - lockedOtherSum - minOthers);
  const clampedNew = Math.min(Math.max(Number(requestedVal), feasibleMin), feasibleMax);
  next[changedId] = clampedNew;

  let residual = total - lockedOtherSum - clampedNew;
  if (othersUnlocked.length === 0) return next;

  // Water-filling proportional redistribution respecting [min_weekly, max_weekly]
  let active = othersUnlocked.slice();
  for (let pass = 0; pass < 8 && active.length > 0; pass += 1) {
    const activeSum = active.reduce((s, c) => s + next[c.id], 0);
    const nextActive = [];
    let clampedThisPass = 0;

    for (const c of active) {
      const share = activeSum > 0 ? next[c.id] / activeSum : 1 / active.length;
      const proposed = share * residual;
      if (proposed < c.bounds.min_weekly) {
        next[c.id] = c.bounds.min_weekly;
        residual -= c.bounds.min_weekly;
        clampedThisPass += 1;
      } else if (proposed > c.bounds.max_weekly) {
        next[c.id] = c.bounds.max_weekly;
        residual -= c.bounds.max_weekly;
        clampedThisPass += 1;
      } else {
        nextActive.push(c);
      }
    }

    if (clampedThisPass === 0) {
      for (const c of nextActive) {
        const share = activeSum > 0 ? next[c.id] / activeSum : 1 / nextActive.length;
        next[c.id] = share * residual;
      }
      break;
    }
    active = nextActive;
  }

  return next;
}

/**
 * Scale all unlocked channels proportionally to meet a new total budget target (e.g., -15% or +25%).
 */
export function scaleMixToBudget(newTotalBudget, currentMap, channels, locks = {}) {
  const lockedSum = channels
    .filter((c) => locks[c.id])
    .reduce((sum, c) => sum + (Number(currentMap[c.id] ?? c.avg_weekly_spend) || 0), 0);
  const unlocked = channels.filter((c) => !locks[c.id]);
  const next = {};
  for (const c of channels) {
    next[c.id] = Number(currentMap[c.id] ?? c.avg_weekly_spend) || 0;
  }
  if (unlocked.length === 0) return next;

  const targetUnlocked = Math.max(0, Number(newTotalBudget) - lockedSum);
  const minSum = unlocked.reduce((s, c) => s + c.bounds.min_weekly, 0);
  const maxSum = unlocked.reduce((s, c) => s + c.bounds.max_weekly, 0);
  let residual = Math.min(Math.max(targetUnlocked, minSum), maxSum);

  let active = unlocked.slice();
  for (let pass = 0; pass < 8 && active.length > 0; pass += 1) {
    const activeSum = active.reduce((s, c) => s + next[c.id], 0);
    const nextActive = [];
    let clampedCount = 0;

    for (const c of active) {
      const share = activeSum > 0 ? next[c.id] / activeSum : 1 / active.length;
      const proposed = share * residual;
      if (proposed < c.bounds.min_weekly) {
        next[c.id] = c.bounds.min_weekly;
        residual -= c.bounds.min_weekly;
        clampedCount += 1;
      } else if (proposed > c.bounds.max_weekly) {
        next[c.id] = c.bounds.max_weekly;
        residual -= c.bounds.max_weekly;
        clampedCount += 1;
      } else {
        nextActive.push(c);
      }
    }

    if (clampedCount === 0) {
      for (const c of nextActive) {
        const share = activeSum > 0 ? next[c.id] / activeSum : 1 / nextActive.length;
        next[c.id] = share * residual;
      }
      break;
    }
    active = nextActive;
  }

  return next;
}
