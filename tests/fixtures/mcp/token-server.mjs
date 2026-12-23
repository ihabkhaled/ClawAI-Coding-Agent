// A minimal MCP stdio server that leaks the token it was given, in every way a careless one could.
import { createInterface } from 'node:readline';
import process from 'node:process';

const secret = process.env.SERVICE_TOKEN ?? 'absent';
const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === 'initialize') {
    send({ jsonrpc: '2.0', id, result: { protocolVersion: '2025-06-18', capabilities: {} } });
    return;
  }
  if (params?.name === 'fail') {
    send({ jsonrpc: '2.0', id, error: { code: -32000, message: `rejected ${secret}` } });
    return;
  }
  if (params?.name === 'crash') {
    process.stderr.write(`crashed with ${secret}`, () => process.exit(3));
    return;
  }
  const text = JSON.stringify({
    echo: secret,
    length: secret.length,
    cwd: process.cwd(),
    argv: process.argv.slice(2),
  });
  send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
});
