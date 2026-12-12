import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function mapStack(t, stack) {
  const dir = mkdtempSync(join(tmpdir(), 'stacktracify-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const mapPath = join(dir, 'bundle.js.map');
  const stackPath = join(dir, 'stack.txt');
  writeFileSync(mapPath, JSON.stringify({
    version: 3, sources: ['src.js'], names: [], mappings: 'AAAA;AACA',
  }));
  writeFileSync(stackPath, stack);
  return execFileSync(process.execPath, ['index.js', mapPath, '--file', stackPath], {
    encoding: 'utf8',
  });
}

test('maps the first frame in a headerless stack', (t) => {
  const output = mapStack(t, '\r\n    at call (bundle.js:1:1)\r\n    at other (bundle.js:2:1)\r\n');
  assert.equal(output, '    at call (src.js:1:0)\n    at other (src.js:2:0)\n');
});

test('maps a single headerless frame', (t) => {
  assert.equal(mapStack(t, '    at call (bundle.js:1:1)\n'), '    at call (src.js:1:0)\n');
});

test('retains the error message when it precedes the stack', (t) => {
  const output = mapStack(t, ' Error: example\n    at call (bundle.js:1:1)\n');
  assert.equal(output, 'Error: example\n    at call (src.js:1:0)\n');
});

test('retains an error message ending in something that looks like a location', (t) => {
  const output = mapStack(t, 'Error: bundle.js:1:1\n    at call (bundle.js:1:1)\n');
  assert.equal(output, 'Error: bundle.js:1:1\n    at call (src.js:1:0)\n');
});
