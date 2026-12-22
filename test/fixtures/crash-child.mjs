import fs from 'node:fs';
import path from 'node:path';
import { triageSpec, reporterSpec, crewWorkflow } from '../../src/crew.mjs';
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, tool } from '@future-agi/omega-core';
import { liveOrScripted } from '@future-agi/omega-core/testing';

const targetDir = process.argv[2];
const workDir = process.argv[3];

if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'demo-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.15' }
  }, null, 2));
}

const model = liveOrScripted({
  scripted: {
    id: 'scripted-triage',
    turns: [
      () => ({ content: JSON.stringify({ package: 'lodash', version: '4.17.21', risk: 'low', reason: 'update lodash' }) }),
      () => ({ content: 'Updated lodash successfully.' })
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
  description: 'Mechanic that hangs',
  inputSchema: {},
  execute: async () => {
    await new Promise(() => {});
  }
}));

tools.register(tool({
  name: 'inspector',
  description: 'Inspector',
  inputSchema: {},
  execute: async () => ({ outcome: 'updated', reason: 'ok', commit: '1234567' })
}));

const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
const runner = new AgentWorkflowRunner({
  runtime,
  agents: [triageSpec(model), reporterSpec(model)],
  onEvent: (event) => {
    if (event.kind === 'workflow.checkpointed') {
      fs.writeFileSync(path.join(workDir, 'checkpoint.json'), JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    }
  }
});

await runner.run(crewWorkflow(model), { input: { targetDir, finished: [] } });
