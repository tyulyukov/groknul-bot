import assert from 'node:assert/strict';
import test from 'node:test';
import { SearxngProcess } from '../src/services/searxng-process.service.js';

const PORT = 18_089;
const server = `Bun.serve({ port: ${PORT}, hostname: '127.0.0.1', fetch: () => new Response(String(process.pid)) })`;
const url = `http://127.0.0.1:${PORT}`;

test('SearXNG starts once on demand, stops, and starts again', async () => {
  const searxng = new SearxngProcess(url, process.execPath, ['-e', server]);
  const pid = async () => (await fetch(url)).text();

  await Promise.all([searxng.ensureRunning(), searxng.ensureRunning()]);
  const first = await pid();
  await searxng.ensureRunning();
  assert.equal(await pid(), first);

  searxng.stop();
  await searxng.ensureRunning();
  assert.notEqual(await pid(), first);
  searxng.stop();
  await Bun.sleep(200);
  await assert.rejects(pid());
});

test('a SearXNG process that dies on startup fails fast', async () => {
  const searxng = new SearxngProcess(
    'http://127.0.0.1:18090',
    process.execPath,
    ['-e', 'process.exit(3)'],
  );
  await assert.rejects(searxng.ensureRunning(), /exited with code 3/);
});
