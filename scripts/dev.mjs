#!/usr/bin/env node
// Starts the backend API and the frontend together, with labelled output.
// Ctrl+C stops both.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const apps = [
  { name: 'api', color: '\x1b[36m', cwd: path.join(root, 'backend', 'replica-backend-node-js') },
  { name: 'web', color: '\x1b[35m', cwd: path.join(root, 'front_end') },
];

const children = apps.map(app => {
  const child = spawn(npm, ['run', 'dev'], { cwd: app.cwd, env: { ...process.env, FORCE_COLOR: '1' } });
  const prefix = `${app.color}[${app.name}]\x1b[0m `;
  const pipe = stream => {
    let buf = '';
    stream.on('data', chunk => {
      buf += chunk;
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) process.stdout.write(prefix + line + '\n');
    });
  };
  pipe(child.stdout);
  pipe(child.stderr);
  child.on('exit', code => {
    process.stdout.write(`${prefix}stopped (${code ?? 'signal'})\n`);
    shutdown();
  });
  return child;
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const c of children) if (c.exitCode === null) c.kill('SIGINT');
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
