import test from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createCrew } from '../src/crew.mjs';
import { liveOrScripted } from '@future-agi/omega-core/testing';
import { ProviderRegistry } from '@future-agi/omega-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('crash during mechanic step and resume proves scout=1, triage=1, mechanic=2', async () => {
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

  const callsJsonlPath = path.join(workDir, 'calls.jsonl');
  const childScript = path.join(__dirname, 'fixtures', 'crash-child.mjs');
  const child = spawn(process.execPath, [childScript, targetDir, workDir], { stdio: 'ignore' });

  let waited = 0;
  let mechanicCalledInChild = false;
  while (!mechanicCalledInChild) {
    if (child.exitCode !== null || waited > 20000) {
      child.kill('SIGKILL');
      throw new Error('Child process exited or timed out before mechanic call');
    }
    await new Promise(r => setTimeout(r, 100));
    waited += 100;

    if (fs.existsSync(callsJsonlPath)) {
      const content = fs.readFileSync(callsJsonlPath, 'utf8');
      if (content.includes('"name":"mechanic"')) {
        mechanicCalledInChild = true;
      }
    }
  }

  child.kill('SIGKILL');

  const checkpointPath = path.join(workDir, 'checkpoint.json');
  assert.ok(fs.existsSync(checkpointPath), 'Checkpoint should exist');
  const cpData = JSON.parse(fs.readFileSync(checkpointPath, 'utf8'));

  const { crewWorkflow, triageSpec, reporterSpec } = await import('../src/crew.mjs');
  const { AgentWorkflowRunner, OmegaRuntime, ToolRegistry, tool } = await import('@future-agi/omega-core');

  const tools = new ToolRegistry();
  tools.register(tool({
    name: 'scout',
    description: 'Scout',
    inputSchema: {},
    execute: async () => {
      fs.appendFileSync(callsJsonlPath, JSON.stringify({ agent: 'tool', name: 'scout' }) + '\n', 'utf8');
      return [{ name: 'lodash', current: '4.17.15', wanted: '4.17.21', latest: '4.17.21', type: 'dependencies', severity: 'none' }];
    }
  }));

  tools.register(tool({
    name: 'mechanic',
    description: 'Mechanic',
    inputSchema: {},
    execute: async () => {
      fs.appendFileSync(callsJsonlPath, JSON.stringify({ agent: 'tool', name: 'mechanic' }) + '\n', 'utf8');
      return { ok: true, branch: 'night-watch/lodash-4.17.21', decision: { package: 'lodash', version: '4.17.21' } };
    }
  }));

  tools.register(tool({
    name: 'inspector',
    description: 'Inspector',
    inputSchema: {},
    execute: async () => {
      fs.appendFileSync(callsJsonlPath, JSON.stringify({ agent: 'tool', name: 'inspector' }) + '\n', 'utf8');
      return { outcome: 'updated', reason: 'ok', commit: 'abcdef' };
    }
  }));

  const resumeModel = liveOrScripted({
    scripted: {
      id: 'scripted-model-resume',
      turns: [
        (request) => {
          fs.appendFileSync(callsJsonlPath, JSON.stringify({ agent: request?.agent?.id || 'reporter', name: 'reporter' }) + '\n', 'utf8');
          return { content: 'Report on update.' };
        }
      ]
    },
    maxCalls: 5
  });

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(resumeModel) });
  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [triageSpec(resumeModel), reporterSpec(resumeModel)]
  });

  const wf = crewWorkflow(resumeModel);
  const resumedResult = await runner.resume(wf, { input: { targetDir, finished: [] } }, { checkpoint: cpData.checkpoint });

  assert.strictEqual(resumedResult.status, 'succeeded');

  // Count total calls from calls.jsonl across both processes
  let finalScout = 0;
  let finalTriage = 0;
  let finalMechanic = 0;

  if (fs.existsSync(callsJsonlPath)) {
    const lines = fs.readFileSync(callsJsonlPath, 'utf8').split('\n').filter(Boolean);
    for (const line of lines) {
      const entry = JSON.parse(line);
      if (entry.name === 'scout') finalScout++;
      if (entry.agent === 'triage') finalTriage++;
      if (entry.name === 'mechanic') finalMechanic++;
    }
  }

  assert.strictEqual(finalScout, 1, 'Scout should have been called exactly 1 time');
  assert.strictEqual(finalTriage, 1, 'Triage model should have been called exactly 1 time');
  assert.strictEqual(finalMechanic, 2, 'Mechanic should have been called exactly 2 times (once before crash, once after resume)');

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('runWorkflowCycle with checkpoint present resumes first without scout check', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-watch-cycle-resume-'));
  const targetDir = path.join(tmpDir, 'target');
  const workDir = path.join(tmpDir, 'state');
  fs.mkdirSync(targetDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });

  let crewResumed = false;

  const mockCrew = {
    async resume(cp, input) {
      crewResumed = true;
      return { status: 'succeeded' };
    },
    async run(input) {
      throw new Error('Should not run crew.run when resuming');
    }
  };

  const { runWorkflowCycle } = await import('../src/night.mjs');
  const config = (await import('../src/config.mjs')).default;
  const originalTargetDir = config.TARGET_DIR;
  config.TARGET_DIR = targetDir;

  try {
    await runWorkflowCycle(mockCrew, { nextNodeIds: ['reporter'] });
    assert.ok(crewResumed, 'Crew resume should have been called');
  } finally {
    config.TARGET_DIR = originalTargetDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
