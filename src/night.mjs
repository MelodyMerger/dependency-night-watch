import fs from 'node:fs';
import path from 'node:path';
import config from './config.mjs';
import { log, logProcessStart } from './logger.mjs';
import { readJson, writeJson, getFinishedPackages, dataPath } from './store.mjs';
import { createCrew } from './crew.mjs';
import { writeReport } from './report.mjs';
import scout from './scout.mjs';
import runExec from './exec.mjs';

const NIGHT_STATE_PATH = dataPath('state', 'night.json');
const CHECKPOINT_PATH = dataPath('state', 'checkpoint.json');
const EVENTS_PATH = dataPath('state', 'events.json');

function recordEvent(event) {
  const events = readJson(EVENTS_PATH, []);
  events.push({ timestamp: new Date().toISOString(), ...event });
  writeJson(EVENTS_PATH, events);
}

function initNightState() {
  let nightState = readJson(NIGHT_STATE_PATH);
  const now = Date.now();
  if (!nightState || !nightState.startTime) {
    nightState = { startTime: now };
    writeJson(NIGHT_STATE_PATH, nightState);
  }
  return nightState.startTime;
}

function checkAndLogResume() {
  if (!fs.existsSync(CHECKPOINT_PATH)) return null;
  const cpData = readJson(CHECKPOINT_PATH);
  if (!cpData || !cpData.checkpoint) return null;
  const resumeCheckpoint = cpData.checkpoint;
  const nextNodeIds = resumeCheckpoint.nextNodeIds || [];
  const completedNodeIds = resumeCheckpoint.completedNodeIds || [];
  const STEPS = ['scout', 'triage', 'mechanic', 'inspector', 'reporter'];
  const stepName = nextNodeIds[0] || STEPS.find(s => !completedNodeIds.includes(s)) || 'scout';
  const stepIndex = STEPS.indexOf(stepName);
  const position = stepIndex !== -1 ? stepIndex + 1 : 1;
  const msg = `picked up again from step ${stepName} (${position} of 5)`;
  log('system', msg);
  recordEvent({ kind: 'workflow.resume', message: msg });
  return resumeCheckpoint;
}

export async function runWorkflowCycle(crew, resumeCheckpoint) {
  const finished = getFinishedPackages();
  const input = { targetDir: config.TARGET_DIR, finished };

  if (resumeCheckpoint) {
    log('system', 'Resuming workflow cycle from checkpoint');
    await crew.resume(resumeCheckpoint, input);
  } else {
    const scoutPackages = await scout({ targetDir: config.TARGET_DIR, finished, exec: runExec });
    if (scoutPackages.length === 0) {
      log('system', 'nothing to update');
      recordEvent({ kind: 'cycle.scout', message: 'nothing to update' });
      writeReport();
      return;
    }
    log('system', 'Starting new workflow cycle');
    await crew.run(input);
  }

  if (fs.existsSync(CHECKPOINT_PATH)) {
    fs.unlinkSync(CHECKPOINT_PATH);
  }

  recordEvent({ kind: 'cycle.success', message: 'Cycle completed successfully' });
  writeReport();
  log('system', 'Cycle completed successfully and report updated.');
}

function handleCycleError(err, consecutiveFailures, isOnce) {
  const newFailures = consecutiveFailures + 1;
  const errMsg = `Cycle error (attempt ${newFailures}): ${err.message}`;
  log('system', errMsg);
  recordEvent({ kind: 'cycle.error', message: errMsg });

  if (newFailures >= 3) {
    log('system', `Cycle failed 3 consecutive times. Removing checkpoint.`);
    if (fs.existsSync(CHECKPOINT_PATH)) {
      fs.unlinkSync(CHECKPOINT_PATH);
    }
  }

  writeReport();

  if (isOnce) {
    log('system', 'Exiting after single cycle (--once) with error.');
    process.exit(1);
  }

  return newFailures >= 3 ? 0 : newFailures;
}

async function waitCycle() {
  const waitMs = config.CYCLE_MINUTES * 60 * 1000;
  log('system', `Waiting ${config.CYCLE_MINUTES} minutes before next cycle...`);
  await new Promise(resolve => setTimeout(resolve, waitMs));
}

async function main() {
  const events = readJson(EVENTS_PATH, []);
  const hasStarted = events.some(e => e.kind === 'process.start' || e.kind === 'process.restart');
  const eventKind = hasStarted ? 'process.restart' : 'process.start';
  const startMsg = hasStarted ? `Process restarted with PID ${process.pid}` : `Process started with PID ${process.pid}`;
  logProcessStart();
  recordEvent({ kind: eventKind, message: startMsg });

  const startTime = initNightState();
  const nightHoursMs = config.NIGHT_HOURS * 3600 * 1000;
  const isOnce = process.argv.includes('--once');
  const crew = createCrew({ config });
  let consecutiveFailures = 0;

  while (true) {
    if (Date.now() - startTime >= nightHoursMs) {
      log('system', `NIGHT_HOURS (${config.NIGHT_HOURS}h) elapsed. Exiting cleanly.`);
      break;
    }

    const resumeCheckpoint = checkAndLogResume();

    try {
      await runWorkflowCycle(crew, resumeCheckpoint);
      consecutiveFailures = 0;
    } catch (err) {
      consecutiveFailures = handleCycleError(err, consecutiveFailures, isOnce);
    }

    if (isOnce) {
      log('system', 'Exiting after single cycle (--once).');
      break;
    }

    await waitCycle();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'))) {
  main().catch(err => {
    console.error('Fatal error in night loop:', err);
    process.exit(1);
  });
}

export default main;
