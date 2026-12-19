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
