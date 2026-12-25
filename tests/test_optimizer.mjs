import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  hillResponse,
  marginalRoi,
  evaluateMix,
  optimizeBudget,
  rebalanceLockedTotal,
  classifyMroi,
} from '../docs/js/optimizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const summaryPath = path.resolve(__dirname, '../docs/data/mmm_summary.json');
const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf-8'));
const channels = summary.channels;
const baseMap = Object.fromEntries(channels.map((c) => [c.id, c.avg_weekly_spend]));
const totalCurrentBudget = channels.reduce((s, c) => s + c.avg_weekly_spend, 0);

test('hillResponse matches Python steady-state weekly revenue for all channels', () => {
  for (const ch of channels) {
    const jsRev = hillResponse(ch.avg_weekly_spend, ch.params);
    assert.ok(
      Math.abs(jsRev - ch.steady_state_weekly_revenue) < 5.0,
      `${ch.id}: JS=${jsRev} vs Python=${ch.steady_state_weekly_revenue}`
    );
  }
});

test('analytical marginalRoi matches central finite differences and Python export (< 1e-4)', () => {
  for (const ch of channels) {
    const x = ch.avg_weekly_spend;
    const h = Math.max(x * 1e-4, 0.5);
    const fd = (hillResponse(x + h, ch.params) - hillResponse(x - h, ch.params)) / (2 * h);
    const am = marginalRoi(x, ch.params);
    assert.ok(Math.abs(fd - am) < 1e-4, `${ch.id}: fd=${fd} vs am=${am}`);
    assert.ok(
      Math.abs(am - ch.current_mroi) < 1e-3,
      `${ch.id}: JS mROI=${am} vs Python=${ch.current_mroi}`
    );
  }
});

test('optimizeBudget conserves total budget, respects bounds, and beats or ties current mix', () => {
  const start = performance.now();
  const opt = optimizeBudget(totalCurrentBudget, channels, {});
  const elapsedMs = performance.now() - start;

  const optSum = channels.reduce((s, c) => s + opt[c.id], 0);
  assert.ok(
    Math.abs(optSum - totalCurrentBudget) <= 1.0,
    `Budget sum mismatch: ${optSum} vs ${totalCurrentBudget}`
  );

  for (const ch of channels) {
    assert.ok(
      opt[ch.id] >= ch.bounds.min_weekly - 1e-6 && opt[ch.id] <= ch.bounds.max_weekly + 1e-6,
      `${ch.id} out of bounds: ${opt[ch.id]}`
    );
  }

  const currEval = evaluateMix(baseMap, channels);
  const optEval = evaluateMix(opt, channels);
  assert.ok(
    optEval.totalRevenue >= currEval.totalRevenue - 1e-3,
    `Opt revenue ${optEval.totalRevenue} < Current ${currEval.totalRevenue}`
  );
  assert.ok(elapsedMs < 15, `Optimizer too slow: ${elapsedMs.toFixed(2)}ms`);
});

test('optimizeBudget handles -15% Cut and +25% Growth scenarios accurately', () => {
  for (const mult of [0.85, 1.25]) {
    const target = totalCurrentBudget * mult;
    const opt = optimizeBudget(target, channels, {});
    const optSum = channels.reduce((s, c) => s + opt[c.id], 0);
    assert.ok(Math.abs(optSum - target) <= 1.0, `mult=${mult}: ${optSum} vs ${target}`);
    for (const ch of channels) {
      assert.ok(opt[ch.id] >= ch.bounds.min_weekly - 1e-6);
      assert.ok(opt[ch.id] <= ch.bounds.max_weekly + 1e-6);
    }
  }
});

test('optimizeBudget respects locked channels exactly', () => {
  const lockedId = channels[0].id;
  const secondLockedId = channels[3].id;
  const customCurrent = { ...baseMap, [lockedId]: channels[0].avg_weekly_spend * 1.1 };
  const locks = { [lockedId]: true, [secondLockedId]: true };

  const opt = optimizeBudget(totalCurrentBudget, channels, locks, customCurrent);
  assert.equal(opt[lockedId], customCurrent[lockedId]);
  assert.equal(opt[secondLockedId], customCurrent[secondLockedId]);

  const optSum = channels.reduce((s, c) => s + opt[c.id], 0);
  assert.ok(Math.abs(optSum - totalCurrentBudget) <= 1.0);
});

test('rebalanceLockedTotal preserves exact total budget and bounds', () => {
  const ch = channels[1];
  const targetVal = ch.avg_weekly_spend * 1.35;
  const next = rebalanceLockedTotal(ch.id, targetVal, baseMap, channels, {}, totalCurrentBudget);
  const sumNext = channels.reduce((s, c) => s + next[c.id], 0);
  assert.ok(Math.abs(sumNext - totalCurrentBudget) <= 1.0);
  for (const c of channels) {
    assert.ok(next[c.id] >= c.bounds.min_weekly - 1e-6);
    assert.ok(next[c.id] <= c.bounds.max_weekly + 1e-6);
  }
});

test('classifyMroi maps plain-English statuses cleanly', () => {
  assert.equal(classifyMroi(1.6).status, 'Room to Grow');
  assert.equal(classifyMroi(1.1).status, 'Balanced');
  assert.equal(classifyMroi(0.6).status, 'Maxed Out');
});
