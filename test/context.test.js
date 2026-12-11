import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SourceMapGenerator } from 'source-map';

const cli = fileURLToPath(new URL('../index.js', import.meta.url));
const frame = 'Error: oops\n    at f (bundle.js:1:1)\n';
const mapped = 'Error: oops\n    at f (original.js:2:4)\n';

function run(context, content) {
  const directory = mkdtempSync(join(tmpdir(), 'stacktracify-test-'));
  try {
    const map = new SourceMapGenerator({ file: 'bundle.js' });
    map.addMapping({
      generated: { line: 1, column: 0 },
      original: { line: 2, column: 4 },
      source: 'original.js',
    });
    if (content !== undefined) map.setSourceContent('original.js', content);
    const mapFile = join(directory, 'bundle.js.map');
    const stackFile = join(directory, 'stack.txt');
    writeFileSync(mapFile, map.toString());
    writeFileSync(stackFile, frame);
    const args = [cli, mapFile, '--file', stackFile];
    if (context) args.push('--context');
    const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.replace(/\r\n/g, '\n');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const source = 'first;\r\n    run();\r\n';

test('output is unchanged unless source context is requested', () => {
  assert.equal(run(false, source), mapped);
});

test('prints the embedded source line at the mapped position', () => {
  assert.equal(run(true, source), `${mapped}          run();\n          ^\n`);
});

test('keeps mapped frames when the source text is absent', () => {
  assert.equal(run(true), mapped);
});
