import fs from 'node:fs';
import path from 'node:path';
import { dataPath } from './store.mjs';

const DEFAULT_LOG_PATH = dataPath('runs', 'night-shift.log');

export function getLogPath() {
  return process.env.LOG_PATH || DEFAULT_LOG_PATH;
}

export function log(agent, message) {
  const logPath = getLogPath();
  const dir = path.dirname(logPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const timestamp = new Date().toISOString();
  const line = `${timestamp} | ${agent} | ${message}\n`;
  fs.appendFileSync(logPath, line, 'utf8');
  console.log(`${timestamp} | ${agent} | ${message}`);
}

export function logProcessStart() {
  log('system', `Process started with PID ${process.pid}`);
}
