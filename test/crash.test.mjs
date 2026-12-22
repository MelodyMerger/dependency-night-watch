import test from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { crewWorkflow, triageSpec, reporterSpec } from '../src/crew.mjs';
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, tool } from '@future-agi/omega-core';
import { liveOrScripted } from '@future-agi/omega-core/testing';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('crash during mechanic step and resume without re-running scout', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-watch-crash-'));
  const targetDir = path.join(tmpDir, 'target');
  const workDir = path.join(tmpDir, 'state');
  fs.mkdirSync(targetDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });

  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'demo-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.15' }
  }, null, 2));

  const childScript = path.join(__dirname, 'fixtures', 'crash-child.mjs');
  const child = spawn(process.execPath, [childScript, targetDir, workDir], { stdio: 'ignore' });

  const checkpointPath = path.join(workDir, 'checkpoint.json');
  let waited = 0;
  while (!fs.existsSync(checkpointPath)) {
    if (child.exitCode !== null || waited > 15000) {
      child.kill('SIGKILL');
      throw new Error('Child process exited or timed out before reaching checkpoint');
    }
    await new Promise(r => setTimeout(r, 100));
    waited += 100;
  }

  child.kill('SIGKILL');

  const cpData = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));

  let scoutCalls = 0;
  let mechanicCalls = 0;
  let inspectorCalls = 0;

  const model = liveOrScripted({
    scripted: {
      id: 'scripted-model',
      turns: [
        () => ({ content: JSON.stringify({ package: 'lodash', version: '4.17.21', risk: 'low', reason: 'update' }) }),
        () => ({ content: 'Report on update.' })
      ]
    },
    maxCalls: 5
  });

  const tools = new ToolRegistry();
  tools.register(tool({
    name: 'scout',
    description: 'Scout',
    inputSchema: {},
    execute: async () => {
      scoutCalls++;
      return [{ name: 'lodash', current: '4.17.15', wanted: '4.17.21', latest: '4.17.21', type: 'dependencies', severity: 'none' }];
    }
  }));

  tools.register(tool({
    name: 'mechanic',
    description: 'Mechanic',
    inputSchema: {},
    execute: async () => {
      mechanicCalls++;
      return { ok: true, branch: 'night-watch/lodash-4.17.21', decision: { package: 'lodash', version: '4.17.21' } };
    }
  }));

  tools.register(tool({
    name: 'inspector',
    description: 'Inspector',
    inputSchema: {},
    execute: async () => {
      inspectorCalls++;
      return { outcome: 'updated', reason: 'ok', commit: 'abcdef' };
    }
  }));

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [triageSpec(model), reporterSpec(model)]
  });

  const wf = crewWorkflow(model);
  const resumedResult = await runner.resume(wf, { input: { targetDir, finished: [] } }, { checkpoint: cpData.checkpoint });

  assert.strictEqual(scoutCalls, 0, 'Scout should not have run again after resume');
  assert.strictEqual(mechanicCalls, 1, 'Mechanic should have run after resume');
  assert.strictEqual(inspectorCalls, 1, 'Inspector should have run after resume');
  assert.strictEqual(resumedResult.status, 'succeeded');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
