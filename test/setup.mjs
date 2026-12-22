import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-watch-test-'));
process.env.WATCH_DATA_DIR = tmpDir;

process.on('exit', () => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch (err) {
    console.error('Failed to cleanup temp dir', err);
  }
});
