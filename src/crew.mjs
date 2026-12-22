import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
  chatCompletionsModel
} from "@future-agi/omega-core";

import globalConfig from './config.mjs';
import runExec from './exec.mjs';
import scout from './scout.mjs';
import { TRIAGE_INSTRUCTIONS, resolveDecision } from './triage.mjs';
import runMechanic from './mechanic.mjs';
import inspect from './inspector.mjs';
import { appendLedgerEntry } from './store.mjs';
import { log as defaultLog } from './logger.mjs';
import { writeJson } from './store.mjs';

export function createRetryingFetch(baseFetch = globalThis.fetch, sleep = (ms) => new Promise(r => setTimeout(r, ms)), logFn = defaultLog) {
  return async (url, options = {}) => {
    const defaultDelays = [20, 40, 60, 90, 90];
    for (let attempt = 1; attempt <= 5; attempt++) {
      let response;
      try {
        response = await baseFetch(url, options);
      } catch (err) {
        if (attempt === 5) throw err;
        throw err;
      }

      if ([429, 500, 502, 503].includes(response.status)) {
        if (attempt === 5) {
          return response;
        }
        const cloned = response.clone();
        let bodyText = '';
        try {
          bodyText = await cloned.text();
        } catch {}

        let delaySec = null;
        const retryAfter = response.headers.get('Retry-After');
        if (retryAfter) {
          const parsed = Number(retryAfter);
          if (!isNaN(parsed)) {
            delaySec = parsed;
          } else {
            const dateVal = Date.parse(retryAfter);
            if (!isNaN(dateVal)) {
              delaySec = Math.max(0, Math.round((dateVal - Date.now()) / 1000));
            }
          }
        }

        if (delaySec === null && bodyText) {
          const jsonMatch = bodyText.match(/"retryDelay"\s*:\s*"([0-9]+(?:\.[0-9]+)?)s"/i) || bodyText.match(/"retryDelay"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
          if (jsonMatch) {
            delaySec = Number(jsonMatch[1]);
          } else {
            const retryInMatch = bodyText.match(/retry\s+in\s+([0-9]+(?:\.[0-9]+)?)s/i) || bodyText.match(/retryDelay[^0-9]*([0-9]+(?:\.[0-9]+)?)/i);
            if (retryInMatch) {
              delaySec = Number(retryInMatch[1]);
            }
          }
        }

        let waitSec = 0;
        if (delaySec !== null && !isNaN(delaySec)) {
          waitSec = Math.round(delaySec + 2);
        } else {
          waitSec = defaultDelays[attempt - 1] || 90;
        }

        if (waitSec > 90) {
          waitSec = 90;
        }

        const nextTry = attempt + 1;
        logFn('system', `model busy, waiting ${waitSec}s (try ${nextTry} of 5)`);
        await sleep(waitSec * 1000);
        continue;
      }

      return response;
    }
  };
}

export function createGeminiModel(cfg = globalConfig) {
  return chatCompletionsModel({
    id: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: cfg.WATCH_MODEL,
    apiKey: cfg.GEMINI_API_KEY,
    fetch: createRetryingFetch()
  });
}

function createScoutTool({ exec, log }) {
  return tool({
    name: "scout",
    description: "Scout outdated packages and audit vulnerabilities.",
    inputSchema: { targetDir: "string", finished: "array" },
    execute: async ({ targetDir, finished }) => {
      log('scout', `Starting scout on targetDir: ${targetDir}`);
      const res = await scout({ targetDir, finished, exec });
      log('scout', `Finished scout: found ${res.length} outdated packages`);
      return res;
    }
  });
}

function createMechanicTool({ exec, cfg, log }) {
  return tool({
    name: "mechanic",
    description: "Run mechanic to create branch and update package via Tirion.",
    inputSchema: { targetDir: "string", triageContent: "string", scoutContent: "array" },
    execute: async ({ targetDir, triageContent, scoutContent }) => {
      log('mechanic', `Starting mechanic triage evaluation`);
      const decision = resolveDecision(triageContent, scoutContent);
      if (!decision || !decision.package) {
        log('mechanic', `Triage decision has package null. Skipping mechanic.`);
        return { skipped: true, decision };
      }
      log('mechanic', `Mechanic starting update for ${decision.package} to ${decision.version}`);
      const res = await runMechanic({ targetDir, decision, scoutContent, exec, cfg });
      log('mechanic', `Mechanic finished update for ${decision.package}: ok=${res.ok}`);
      return { ...res, decision };
    }
  });
}

function createInspectorTool({ exec, cfg, log }) {
  return tool({
    name: "inspector",
    description: "Verify update, run tests, commit and merge, record ledger.",
    inputSchema: { targetDir: "string", mechanicResult: "object", triageContent: "string", scoutContent: "array" },
    execute: async ({ targetDir, mechanicResult, triageContent, scoutContent }) => {
      if (mechanicResult?.skipped) {
        log('inspector', `Mechanic was skipped. Skipping inspector.`);
        return { skipped: true, outcome: 'skipped' };
      }
      const decision = mechanicResult?.decision || resolveDecision(triageContent, scoutContent);
      if (!decision || !decision.package) {
        log('inspector', `No package decision found. Skipping inspector.`);
        return { skipped: true, outcome: 'skipped' };
      }
      log('inspector', `Inspector starting verification for ${decision.package}`);
      const res = await inspect({ targetDir, decision, mechanic: mechanicResult, exec, cfg });
      log('inspector', `Inspector finished verification for ${decision.package}: outcome=${res.outcome}`);

      appendLedgerEntry({
        package: decision.package,
        version: decision.version,
        outcome: res.outcome,
        reason: res.reason,
        timestamp: new Date().toISOString(),
        commit: res.commit,
        sonar: res.sonar,
        tirionUsed: Boolean(mechanicResult?.tirionUsed)
      });

      return res;
    }
  });
}

export function triageSpec(model) {
  return {
    id: "triage",
    name: "Triage agent",
    instructions: TRIAGE_INSTRUCTIONS,
    model: typeof model === 'string' ? model : model.id,
    tools: []
  };
}

export function reporterSpec(model) {
  return {
    id: "reporter",
    name: "Reporter agent",
    instructions: "Write one short honest paragraph summarizing this workflow cycle update.",
    model: typeof model === 'string' ? model : model.id,
    tools: []
  };
}

export function crewWorkflow(model) {
  return defineWorkflow({
    id: "dependency-night-watch",
    name: "Dependency Night Watch Workflow",
    steps: [
      inputStep(),
      toolStep("scout", "scout", { arguments: { targetDir: "{{input.targetDir}}", finished: "{{input.finished}}" } }),
      agentStep("triage", triageSpec(model), {
        input: "Here are the outdated packages found by scout:\n{{nodes.scout.content}}\n\nChoose one package to update according to instructions."
      }),
      toolStep("mechanic", "mechanic", {
        arguments: {
          targetDir: "{{input.targetDir}}",
          triageContent: "{{nodes.triage.content}}",
          scoutContent: "{{nodes.scout.content}}"
        }
      }),
      toolStep("inspector", "inspector", {
        arguments: {
          targetDir: "{{input.targetDir}}",
          mechanicResult: "{{nodes.mechanic.content}}",
          triageContent: "{{nodes.triage.content}}",
          scoutContent: "{{nodes.scout.content}}"
        }
      }),
      agentStep("reporter", reporterSpec(model), {
        input: "Summarize this cycle's inspector outcome:\n{{nodes.inspector.content}}"
      }),
      outputStep("final", { inputFrom: "nodes.reporter.content" })
    ]
  }).workflow;
}

export function checkpointSaver(onEventCustom) {
  return (event) => {
    if (onEventCustom) {
      onEventCustom(event);
    }
    if (event.kind === "workflow.checkpointed") {
      writeJson('state/checkpoint.json', { workflowRunId: event.workflowRunId, checkpoint: event.checkpoint });
    }
  };
}

export function createCrew({ config = globalConfig, model = createGeminiModel(globalConfig), exec = runExec, onEvent, log = defaultLog } = {}) {
  const resolvedModel = typeof model === 'string' ? chatCompletionsModel({ id: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model, apiKey: config.GEMINI_API_KEY, fetch: createRetryingFetch() }) : model;

  const tools = new ToolRegistry();
  tools.register(createScoutTool({ exec, log }));
  tools.register(createMechanicTool({ exec, cfg: config, log }));
  tools.register(createInspectorTool({ exec, cfg: config, log }));

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(resolvedModel) });
  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [triageSpec(resolvedModel), reporterSpec(resolvedModel)],
    onEvent: checkpointSaver(onEvent)
  });

  const wf = crewWorkflow(resolvedModel);

  function saveReporterNote(res) {
    const reporterNote = res.nodes?.reporter?.content;
    const decisionPkg = res.nodes?.mechanic?.content?.decision?.package;
    if (decisionPkg && reporterNote) {
      appendLedgerEntry({ package: decisionPkg, note: reporterNote });
    }
  }

  function handleWorkflowResult(res, actionName, logFn = defaultLog) {
    const failedStep = res.failedNodeId || res.steps?.find(s => s.status === 'failed')?.nodeId;
    if (res.status !== 'succeeded') {
      if (failedStep === 'reporter') {
        logFn('system', 'Reporter failed; package was already handled, using inspector result as note.');
        const inspectorRes = res.nodes?.inspector?.content || res.steps?.find(s => s.nodeId === 'inspector')?.output;
        const note = inspectorRes?.reason || inspectorRes?.outcome || 'Handled';
        const decisionPkg = res.nodes?.mechanic?.content?.decision?.package || inspectorRes?.decision?.package;
        if (decisionPkg) {
          appendLedgerEntry({ package: decisionPkg, note });
        }
        return res;
      }
      const stepId = failedStep || 'unknown';
      const errText = String(res.error || res.steps?.find(s => s.status === 'failed')?.error || res.message || '').slice(0, 200);
      throw new Error(`Workflow ${actionName} failed at step ${stepId}: ${errText}`);
    }
    saveReporterNote(res);
    return res;
  }

  return {
    async run(input) {
      const res = await runner.run(wf, { input });
      return handleWorkflowResult(res, 'run', log);
    },
    async resume(checkpoint, input) {
      const res = await runner.resume(wf, { input }, { checkpoint });
      return handleWorkflowResult(res, 'resume', log);
    }
  };
}

export default createCrew;
