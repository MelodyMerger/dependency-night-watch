import test from 'node:test';
import assert from 'node:assert';
import { createCrew, crewWorkflow, triageSpec, reporterSpec } from '../src/crew.mjs';
import config from '../src/config.mjs';
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, tool } from '@future-agi/omega-core';
import { liveOrScripted } from '@future-agi/omega-core/testing';

test('triage model receives package names from scout without JSON.stringify', async () => {
  let receivedPrompt = '';
  const model = liveOrScripted({
    scripted: {
      id: 'scripted-triage-record',
      turns: [
        (request) => {
          receivedPrompt = JSON.stringify(request);
          return { content: JSON.stringify({ package: 'lodash', version: '4.17.21', risk: 'low', reason: 'ok' }) };
        },
        () => ({ content: 'Report' })
      ]
    },
    maxCalls: 5
  });

  const tools = new ToolRegistry();
  tools.register(tool({
    name: 'scout',
    description: 'Scout',
    inputSchema: {},
    execute: async () => [{ name: 'lodash', current: '4.17.15', wanted: '4.17.21', latest: '4.17.21', type: 'dependencies', severity: 'none' }]
  }));
  tools.register(tool({
    name: 'mechanic',
    description: 'Mechanic',
    inputSchema: {},
    execute: async () => ({ ok: true, branch: 'b', decision: { package: 'lodash', version: '4.17.21' } })
  }));
  tools.register(tool({
    name: 'inspector',
    description: 'Inspector',
    inputSchema: {},
    execute: async () => ({ outcome: 'updated', reason: 'ok', commit: 'abc' })
  }));

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [triageSpec(model), reporterSpec(model)]
  });

  const wf = crewWorkflow(model);
  await runner.run(wf, { input: { targetDir: '.', finished: [] } });

  assert.ok(receivedPrompt.includes('lodash'), 'Triage model prompt should contain package name lodash');
});

test('the crew starts with its default model, as the real night does', () => {
  const crew = createCrew({ config: { ...config, GEMINI_API_KEY: 'not-a-real-key' } });

  assert.strictEqual(typeof crew.run, 'function');
  assert.strictEqual(typeof crew.resume, 'function');
});
