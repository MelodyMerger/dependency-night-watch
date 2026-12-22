import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { triageSpec, reporterSpec, crewWorkflow } from '../../src/crew.mjs';
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, tool } from '@future-agi/omega-core';
import { liveOrScripted } from '@future-agi/omega-core/testing';

function assertInsideTmp(dir) {
  if (!dir) throw new Error('Directory required');
  const resolved = path.resolve(dir);
  const tmp = path.resolve(os.tmpdir());
  const isWin = process.platform === 'win32';
  const normResolved = isWin ? resolved.toLowerCase() : resolved;
  const normTmp = isWin ? tmp.toLowerCase() : tmp;
  const relative = path.relative(normTmp, normResolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Path ${resolved} must be inside os.tmpdir()`);
  }
  return resolved;
}

const targetDir = assertInsideTmp(process.argv[2]);
const workDir = assertInsideTmp(process.argv[3]);
const callsJsonlPath = path.join(workDir, 'calls.jsonl');

function logCall(entry) {
  fs.appendFileSync(callsJsonlPath, JSON.stringify(entry) + '\n', 'utf8');
}

if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, 'package.json'), JSON.stringify({
    name: 'demo-target',
    version: '1.0.0',
    dependencies: { lodash: '4.17.15' }
  }, null, 2));
}

let turnCount = 0;
const model = liveOrScripted({
  scripted: {
    id: 'scripted-triage',
    turns: [
      (request) => {
        turnCount++;
        logCall({ agent: request?.agent?.id || 'triage', name: 'triage', turn: turnCount });
        return { content: JSON.stringify({ package: 'lodash', version: '4.17.21', risk: 'low', reason: 'update lodash' }) };
      },
      (request) => {
        turnCount++;
        logCall({ agent: request?.agent?.id || 'reporter', name: 'reporter', turn: turnCount });
        return { content: 'Updated lodash successfully.' };
      }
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
    logCall({ agent: 'tool', name: 'scout' });
    return [{ name: 'lodash', current: '4.17.15', wanted: '4.17.21', latest: '4.17.21', type: 'dependencies', severity: 'none' }];
  }
}));

tools.register(tool({
  name: 'mechanic',
  description: 'Mechanic that hangs',
  inputSchema: {},
  execute: async () => {
    logCall({ agent: 'tool', name: 'mechanic' });
    await new Promise(() => {});
  }
}));

tools.register(tool({
  name: 'inspector',
  description: 'Inspector',
  inputSchema: {},
  execute: async () => {
    logCall({ agent: 'tool', name: 'inspector' });
    return { outcome: 'updated', reason: 'ok', commit: '1234567' };
  }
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
