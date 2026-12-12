// Starts the game server (tsx watch, restarts on change) and the Vite client together.
// Ctrl+C stops both. Uses only Node built-ins so there is nothing extra to install.
import { spawn } from 'node:child_process';

// The server gets its own port even if the environment sets PORT for the client (some launchers do).
const serverPort = process.env.WICKFALL_SERVER_PORT ?? '2567';
const processes = [
  {
    name: 'server',
    color: '\x1b[35m',
    args: ['node_modules/tsx/dist/cli.mjs', 'watch', 'server/index.ts'],
    env: { ...process.env, PORT: serverPort },
  },
  { name: 'client', color: '\x1b[36m', args: ['node_modules/vite/bin/vite.js'], env: process.env },
].map(({ name, color, args, env }) => {
  const child = spawn(process.execPath, args, { env, stdio: ['inherit', 'pipe', 'pipe'] });
  const prefix = `${color}[${name}]\x1b[0m `;
  const relay = (stream, out) => {
    let buffered = '';
    stream.on('data', (chunk) => {
      buffered += chunk;
      const lines = buffered.split(/\r?\n/);
      buffered = lines.pop() ?? '';
      for (const line of lines) out.write(prefix + line + '\n');
    });
  };
  relay(child.stdout, process.stdout);
  relay(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${prefix}exited with code ${code}`);
    shutdown(code ?? 0);
  });
  return child;
});

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const child of processes) if (child.exitCode === null) child.kill();
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
