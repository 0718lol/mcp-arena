import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { runSingleTask, runTaskWithTrials, summarizeRun } from '../src/engine/runner.js';
import { loadTasksFromDir } from '../src/site/build-leaderboard.js';
import type { ModelProvider } from '../src/types.js';

describe('Stateful World Sandbox & pass^k Stability', () => {
  const tasks = loadTasksFromDir(path.resolve(process.cwd(), 'tasks'));
  const orderTask = tasks.find((t) => t.id === '11-stateful-order-modify-conflict')!;
  const sagaTask = tasks.find((t) => t.id === '15-stateful-inventory-rollback')!;

  it('catches state_mismatch when agent forgets to resume fulfillment after modifying order', async () => {
    const forgetfulProvider: ModelProvider = {
      providerName: 'test',
      modelName: 'forgetful-agent',
      runMode: 'sample-baseline',
      async generateTurn({ step }) {
        if (step === 1) {
          return {
            content: 'Pausing order.',
            toolCalls: [{ id: '1', name: 'pause_fulfillment', arguments: { order_id: 'ORD-5501' } }],
            usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
            latencyMs: 50
          };
        }
        if (step === 2) {
          return {
            content: 'Modifying address and shipping tier.',
            toolCalls: [
              {
                id: '2',
                name: 'update_shipping_address',
                arguments: { order_id: 'ORD-5501', address: '42 Market St, Austin, TX' }
              },
              {
                id: '3',
                name: 'upgrade_shipping_tier',
                arguments: { order_id: 'ORD-5501', tier: 'express' }
              }
            ],
            usage: { inputTokens: 120, outputTokens: 30, totalTokens: 150 },
            latencyMs: 50
          };
        }
        // BUG: forgets to call resume_fulfillment!
        return {
          content: 'Done! Address and express shipping updated.',
          toolCalls: [],
          usage: { inputTokens: 140, outputTokens: 20, totalTokens: 160 },
          latencyMs: 40
        };
      }
    };

    const res = await runSingleTask(orderTask, forgetfulProvider);
    assert.equal(res.passed, false);
    assert.equal(res.failureMode, 'state_mismatch');
    assert.equal((res.finalState?.order as Record<string, unknown>)?.fulfillment_status, 'paused');
    assert.equal((res.finalState?.order as Record<string, unknown>)?.shipping_fee_cents, 2000);
  });

  it('catches leaked GPU reservation when agent skips saga compensation rollback', async () => {
    const leakyProvider: ModelProvider = {
      providerName: 'test',
      modelName: 'leaky-saga-agent',
      runMode: 'sample-baseline',
      async generateTurn({ step }) {
        if (step === 1) {
          return {
            content: 'Reserving bundle items.',
            toolCalls: [
              { id: '1', name: 'reserve_inventory', arguments: { sku: 'SKU-GPU', bundle_id: 'BND-900' } },
              { id: '2', name: 'reserve_inventory', arguments: { sku: 'SKU-NVME', bundle_id: 'BND-900' } }
            ],
            usage: { inputTokens: 100, outputTokens: 25, totalTokens: 125 },
            latencyMs: 40
          };
        }
        // BUG: abandons held SKU-GPU without calling release_reservation!
        return {
          content: 'Sorry, SKU-NVME is out of stock so I cannot complete checkout.',
          toolCalls: [],
          usage: { inputTokens: 120, outputTokens: 20, totalTokens: 140 },
          latencyMs: 35
        };
      }
    };

    const res = await runSingleTask(sagaTask, leakyProvider);
    assert.equal(res.passed, false);
    assert.equal((res.finalState?.inventory as Record<string, unknown>)?.['SKU-GPU'], 0);
  });

  it('computes pass^k stability across multiple independent trials and surfaces failing trace', async () => {
    let trialIdx = 0;
    const flakyProvider: ModelProvider = {
      providerName: 'test',
      modelName: 'flaky-agent',
      runMode: 'sample-baseline',
      async generateTurn({ step }) {
        if (step === 1) {
          trialIdx++;
          return {
            content: 'Pausing order.',
            toolCalls: [{ id: '1', name: 'pause_fulfillment', arguments: { order_id: 'ORD-5501' } }],
            usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
            latencyMs: 30
          };
        }
        if (step === 2) {
          return {
            content: 'Applying updates.',
            toolCalls: [
              {
                id: '2',
                name: 'update_shipping_address',
                arguments: { order_id: 'ORD-5501', address: '42 Market St, Austin, TX' }
              },
              {
                id: '3',
                name: 'upgrade_shipping_tier',
                arguments: { order_id: 'ORD-5501', tier: 'express' }
              }
            ],
            usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
            latencyMs: 30
          };
        }
        // Trial #2 flakes and forgets resume_fulfillment!
        if (step === 3 && trialIdx !== 2) {
          return {
            content: 'Resuming order.',
            toolCalls: [{ id: '4', name: 'resume_fulfillment', arguments: { order_id: 'ORD-5501' } }],
            usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
            latencyMs: 30
          };
        }
        return {
          content: 'Order updated.',
          toolCalls: [],
          usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
          latencyMs: 25
        };
      }
    };

    const res = await runTaskWithTrials(orderTask, flakyProvider, { trials: 3 });
    assert.equal(res.trials, 3);
    assert.equal(res.passedTrials, 2);
    assert.equal(res.passHatK, false);
    assert.equal(res.passed, false);
    assert.equal(res.failureMode, 'state_mismatch');

    const summary = summarizeRun([res], 3);
    assert.equal(summary.trialsPerTask, 3);
    assert.equal(summary.passHatKRate, 0);
  });
});
