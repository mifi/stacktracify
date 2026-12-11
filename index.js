#!/usr/bin/env node

import { readFile } from 'fs/promises';
import meow from 'meow';
import stackTraceParser from 'stacktrace-parser';
import clipboardy from 'clipboardy';
import { SourceMapConsumer } from 'source-map';


const cli = meow(`
  Usage
    $ stacktracify <map-path>

  Options
    --file, -f  (default is read from clipboard)
    --context   Show the source line when it is embedded in the map

  Examples
    $ stacktracify /path/to/js.map --file /path/to/my-stacktrace.txt
`, {
  importMeta: import.meta,
  flags: {
    file: {
      type: 'string',
      shortFlag: 'f',
    },
    context: {
      type: 'boolean',
      default: false,
    },
  },
});


const { file, context } = cli.flags;

const mapPath = cli.input[0];
if (!mapPath) cli.showHelp();
const mapContent = JSON.parse(await readFile(mapPath, 'utf8'));

let str;
if (file !== undefined) {
  str = await readFile(file, 'utf8');
} else {
  str = await clipboardy.read();
}

let [header, ...lines] = str.trim().split(/\r?\n/);

lines = lines.map((line) => {
  // stacktrace-parser doesn't seem to support stacktrace lines like this:
  // index-12345678.js:1:2 a
  const match = line.match(/^(\s+)([^\s]+:\d+:\d+)\s+([^\s]+)$/);
  if (match) {
    return `${match[1]}at ${match[3]} (${match[2]})`;
  }

  return line;
})

const stack = stackTraceParser.parse(lines.join('\n'));
if (stack.length === 0) throw new Error('No stack found');

if (header) console.log(header);

await SourceMapConsumer.with(mapContent, null, (smc) => {
  const sourceLines = new Map();

  function printContext({ source, line, column }) {
    if (!sourceLines.has(source)) {
      const content = smc.sourceContentFor(source, true);
      sourceLines.set(source, content?.split(/\r\n|[\r\n]/));
    }
    const text = sourceLines.get(source)?.[line - 1];
    if (text == null || column < 0 || column > text.length) return;
    const safeText = text.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '�');
    const indent = text.slice(0, column).replace(/[^\t]/g, ' ');
    console.log(`      ${safeText}\n      ${indent}^`);
  }

  stack.forEach(({ file: frameFile, methodName, lineNumber, column }) => {
    try {
      if (lineNumber == null || lineNumber < 1) {
        console.log(`    at ${methodName || '[unknown]'}`);
        return;
      }
      const pos = smc.originalPositionFor({ line: lineNumber, column });
      if (pos && pos.line != null) {
        console.log(`    at ${pos.name || methodName || '[unknown]'} (${pos.source}:${pos.line}:${pos.column})`);
        if (context) printContext(pos);
      } else {
        // no mapping found, print the original position instead of dropping the line
        console.log(`    at ${methodName || '[unknown]'} (${frameFile?.trim()}:${lineNumber}:${column})`);
      }
    } catch (err) {
      console.log(`    at FAILED_TO_PARSE_LINE`);
    }
  });
});
