import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanupDocker } from './hetzner-docker.mjs';

test('cleanup removes containers before their volume and still cleans up after an error', async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'anna-docker-cleanup-'));
  const calls = [];
  const failure = new Error('container removal failed');
  const command = (...args) => {
    calls.push(args);
    if (args[2] === 'first') throw failure;
  };
  await assert.rejects(
    cleanupDocker(command, ['first', undefined, 'second'], 'volume', temporaryDirectory),
    error => error instanceof AggregateError && error.errors.includes(failure),
  );
  assert.deepEqual(calls, [
    ['rm', '-f', 'first'],
    ['rm', '-f', 'second'],
    ['volume', 'rm', 'volume'],
  ]);
  await assert.rejects(stat(temporaryDirectory), { code: 'ENOENT' });
});
