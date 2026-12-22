import fs from 'node:fs';
import path from 'node:path';
import config from './config.mjs';
import { log, logProcessStart } from './logger.mjs';
import { readJson, writeJson, getFinishedPackages } from './store.mjs';
import { createCrew } from './crew.mjs';
import { writeReport } from './report.mjs';

const NIGHT_STATE_PATH = 'state/night.json';
const CHECKPOINT_PATH = 'state/checkpoint.json';
const EVENTS_PATH = 'state/events.json';

function recordEvent(event) {
  const events = readJson(EVENTS_PATH, []);
  events.push({ timestamp: new Date().toISOString(), ...event });
  writeJson(EVENTS_PATH, events);
}

async function main() {
  logProcessStart();
  recordEvent({ kind: 'process.start', message: `Process started with PID ${process.pid}` });

  // 1. Track night start time in state/night.json so restart does not reset NIGHT_HOURS
  let nightState = readJson(NIGHT_STATE_PATH);
  const now = Date.now();
  if (!nightState || !nightState.startTime) {
    nightState = { startTime: now };
    writeJson(NIGHT_STATE_PATH, nightState);
  }
  const startTime = nightState.startTime;
  const nightHoursMs = config.NIGHT_HOURS * 3600 * 1000;

  const isOnce = process.argv.includes('--once');
  const crew = createCrew({ config });

  let consecutiveFailures = 0;

  while (true) {
    // Check if NIGHT_HOURS elapsed
    if (Date.now() - startTime >= nightHoursMs) {
      log('system', `NIGHT_HOURS (${config.NIGHT_HOURS}h) elapsed. Exiting cleanly.`);
      break;
    }

    // Check for existing checkpoint
    let resumeCheckpoint = null;
    if (fs.existsSync(CHECKPOINT_PATH)) {
      const cpData = readJson(CHECKPOINT_PATH);
      if (cpData && cpData.checkpoint) {
        resumeCheckpoint = cpData.checkpoint;
        const nextNodeIds = resumeCheckpoint.nextNodeIds || [];
        const stepName = nextNodeIds[0] || 'scout';
        const STEPS = ['scout', 'triage', 'mechanic', 'inspector', 'reporter'];
        const stepIndex = STEPS.indexOf(stepName);
        const position = stepIndex !== -1 ? stepIndex + 1 : 1;
        const msg = `picked up again from step ${stepName} (${position} of 5)`;
        log('system', msg);
        recordEvent({ kind: 'workflow.resume', message: msg });
      }
    }

    const finished = getFinishedPackages();
    const input = { targetDir: config.TARGET_DIR, finished };

    try {
      log('system', resumeCheckpoint ? 'Resuming workflow cycle from checkpoint' : 'Starting new workflow cycle');
      if (resumeCheckpoint) {
        await crew.resume(resumeCheckpoint, input);
      } else {
        await crew.run(input);
      }

      // Success: remove checkpoint
      if (fs.existsSync(CHECKPOINT_PATH)) {
        fs.unlinkSync(CHECKPOINT_PATH);
      }
      consecutiveFailures = 0;

      // Write morning report after every cycle
      writeReport();
      recordEvent({ kind: 'cycle.success', message: 'Cycle completed successfully' });
      log('system', 'Cycle completed successfully and report updated.');

    } catch (err) {
      consecutiveFailures++;
      const errMsg = `Cycle error (attempt ${consecutiveFailures}): ${err.message}`;
      log('system', errMsg);
      recordEvent({ kind: 'cycle.error', message: errMsg });
      
      if (consecutiveFailures >= 3) {
        log('system', `Cycle failed 3 consecutive times. Removing checkpoint.`);
        if (fs.existsSync(CHECKPOINT_PATH)) {
          fs.unlinkSync(CHECKPOINT_PATH);
        }
        consecutiveFailures = 0;
      }

      // Write report even after error/cycle completion attempt
      writeReport();

      if (isOnce) {
        log('system', 'Exiting after single cycle (--once) with error.');
        process.exit(1);
      }

      // Wait before next retry
      const waitMs = config.CYCLE_MINUTES * 60 * 1000;
      log('system', `Waiting ${config.CYCLE_MINUTES} minutes before next cycle...`);
      await new Promise(resolve => setTimeout(resolve, waitMs));
      continue;
    }

    if (isOnce) {
      log('system', 'Exiting after single cycle (--once).');
      break;
    }

    // Wait CYCLE_MINUTES between cycles
    const waitMs = config.CYCLE_MINUTES * 60 * 1000;
    log('system', `Waiting ${config.CYCLE_MINUTES} minutes before next cycle...`);
    await new Promise(resolve => setTimeout(resolve, waitMs));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'))) {
  main().catch(err => {
    console.error('Fatal error in night loop:', err);
    process.exit(1);
  });
}

export default main;
