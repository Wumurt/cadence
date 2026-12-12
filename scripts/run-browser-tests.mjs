import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = mkdtempSync(join(tmpdir(), 'cadence-browser-'));
let child;

function signalGroup(signal) {
  if (!child?.pid) return;
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

process.on('exit', () => {
  signalGroup('SIGKILL');
  rmSync(directory, { recursive: true, force: true });
});

function stop(code) {
  process.exitCode = code;
  signalGroup('SIGTERM');
  setTimeout(() => signalGroup('SIGKILL'), 2500).unref();
}

for (const [signal, code] of [['SIGHUP', 129], ['SIGINT', 130], ['SIGTERM', 143]]) {
  process.once(signal, () => stop(code));
}

child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], {
  detached: true,
  stdio: 'inherit',
  env: { ...process.env, TMPDIR: directory, CLAUDE_CODE_TMPDIR: directory, CADENCE_TEST_ARTIFACTS: directory },
});

const deadline = setTimeout(() => {
  console.error('Истекло время браузерных тестов.');
  stop(1);
}, 180000);

child.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on('close', (code) => {
  clearTimeout(deadline);
  process.exitCode ||= code ?? 1;
});
