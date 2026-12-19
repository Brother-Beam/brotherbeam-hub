// Runs the hub's tests on a machine that has Node and is not a Mac: a Claude Code cloud
// session, or GitHub's check on a pull request. From any folder:
//
//   node tools/run-tests.mjs
//
// It needs Node 22.7 or newer and python3, and prints one line per test file, then
// ALL 4 TEST FILES PASSED or what failed. It exits with 1 when anything failed.
//
// On Mike's Mac there is no Node. There the same three test files run on the JavaScript
// engine that ships with macOS (notes/routines/test.md). They were written for that engine
// and borrow five things from its shell: print, readFile, writeFile, checkModuleSyntax and
// checkSyntax. This file lends them Node's versions of those five and changes nothing else,
// so both kinds of machine run the same checks. A test may use those five and nothing else
// that only one of the two engines has.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const proc = process;                              // test-store.js swaps globalThis.process for a stand-in
const here = fileURLToPath(import.meta.url);
const root = path.dirname(path.dirname(here));
const one = proc.argv[2];
const PASSED = /^ALL \d+ CHECKS PASSED$/;

function lastLine(text) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1] : '';
}

if (!one) {
  // ---- no argument: run every test file, each in a process of its own ----------------
  const v = proc.versions.node.split('.').map(Number);
  if (v[0] < 22 || (v[0] === 22 && v[1] < 7)) {
    console.error('These tests need Node 22.7 or newer. This is Node ' + proc.versions.node + '.');
    proc.exit(1);
  }
  let failed = 0;
  const say = (ok, what, result, output) => {
    if (!ok) {
      failed++;
      const lines = String(output || '').split('\n').filter((l) => /FAIL|Error|error/.test(l)).slice(0, 40);
      if (lines.length) console.log(lines.join('\n'));
    }
    console.log((ok ? '  ok    ' : '  FAIL  ') + what + ': ' + (result || 'it printed no result'));
  };
  for (const name of ['check-syntax', 'test-logic', 'test-store']) {
    const r = spawnSync(proc.execPath, ['--no-warnings', here, name], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const result = lastLine(r.stdout);
    say(r.status === 0 && PASSED.test(result), 'tools/' + name + '.js', result, (r.stdout || '') + '\n' + (r.stderr || ''));
  }
  const py = spawnSync('python3', ['tools/check-notes.py'], { cwd: root, encoding: 'utf8' });
  const pyResult = py.error ? 'python3 could not be run' : lastLine(py.stdout);
  say(!py.error && py.status === 0 && PASSED.test(pyResult), 'tools/check-notes.py', pyResult, (py.stdout || '') + '\n' + (py.stderr || ''));

  // The throwaway copies test-store.js writes beside itself.
  for (const f of fs.readdirSync(path.join(root, 'tools'))) {
    if (/^\..*-under-test.*\.mjs$/.test(f)) fs.rmSync(path.join(root, 'tools', f), { force: true });
  }
  console.log('\n' + (failed ? 'FAILED: ' + failed + ' of 4 test files failed' : 'ALL 4 TEST FILES PASSED'));
  proc.exit(failed ? 1 : 0);
}

// ---- one test file, with the five things it borrows from the Mac's engine --------------
proc.chdir(root);
let last = '';
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-syntax-'));
let made = 0;

globalThis.print = (s) => { last = String(s); proc.stdout.write(String(s) + '\n'); };
globalThis.readFile = (p) => fs.readFileSync(p, 'utf8');
globalThis.writeFile = (p, text) => { fs.writeFileSync(p, String(text)); };
// A file checked as an ordinary script: compiled, never run.
globalThis.checkSyntax = (p) => { new vm.Script(fs.readFileSync(p, 'utf8'), { filename: p }); };
// Source checked as a module: Node only parses a module from a file, so it gets one.
globalThis.checkModuleSyntax = (source) => {
  const f = path.join(scratch, 'm' + (++made) + '.mjs');
  fs.writeFileSync(f, String(source));
  const r = spawnSync(proc.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) {
    const why = String(r.stderr || '').split('\n').map((l) => l.trim()).filter(Boolean);
    throw new SyntaxError(why.filter((l) => /Error/.test(l))[0] || why[0] || 'it did not parse');
  }
};

try {
  if (one === 'check-syntax') {
    // The one test file that is an ordinary script, not a module.
    vm.runInThisContext(fs.readFileSync('tools/check-syntax.js', 'utf8'), { filename: 'tools/check-syntax.js' });
  } else {
    await import(pathToFileURL(path.join(root, 'tools', one + '.js')).href);
  }
} catch (e) {
  proc.stdout.write('  FAIL  tools/' + one + '.js stopped: ' + (e && e.stack ? e.stack : String(e)) + '\n');
  last = '';
}
fs.rmSync(scratch, { recursive: true, force: true });
proc.exit(PASSED.test(last.trim()) ? 0 : 1);
