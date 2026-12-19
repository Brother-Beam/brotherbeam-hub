# Tests (run before every deploy)

There is no Node on Mike's machine. The JavaScript engine that ships with macOS runs everything. Run these from the top folder of the repo (on Mike's Mac that is `NewCo/hub`):

```bash
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
$JSC tools/check-syntax.js      # every server function, hub.js, every inline page script, the JSON files
$JSC -m tools/test-logic.js     # the rules: suggestions, auto-clean, the Sunday decision over 3 years, the daily email, the board, topic titles, every template
$JSC -m tools/test-store.js     # read-change-write under load, auto-clean, every endpoint against a fake store, topic titles against a stand-in AI
python3 tools/check-notes.py    # these notes: every note has its line in the index, every link leads somewhere, nothing has outgrown its size
```

Each prints `ALL n CHECKS PASSED` or names what failed. `tools/` is excluded from the deployed site by `.vercelignore`. If you change a rule in `logic.js`, change or add the test that pins it.

## On any other machine

A Claude Code cloud session and GitHub's check have Node and no `jsc`. One command runs all four, from any folder:

```bash
node tools/run-tests.mjs
```

It needs Node 22.7 or newer and `python3`, prints one line per test file, and ends `ALL 4 TEST FILES PASSED` or says what failed. `tools/run-tests.mjs` lends the three test files Node's versions of the five things they borrow from the Mac's engine (`print`, `readFile`, `writeFile`, `checkModuleSyntax`, `checkSyntax`) and changes nothing else, so both kinds of machine run the same checks. A test may use those five and nothing else that only one of the two engines has. First run on GitHub's machine 2026-12-19 (Node 22.24): the same counts as on the Mac.
