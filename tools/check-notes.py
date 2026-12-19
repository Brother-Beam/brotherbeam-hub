#!/usr/bin/env python3
"""Keeps the notes Claude works from in order. Run it from the top folder of the repo:

    python3 tools/check-notes.py

CLAUDE.md is the map every session reads. notes/index.md has one line per note. The notes hold
what there is to know, one topic per file. This fails when a note has no line in the index, when
an index line or a link leads nowhere, or when a file has outgrown its size, so the index cannot
drift without the tests saying so. It reads files and changes nothing.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAP_MAX = 4000      # CLAUDE.md: read at the start of every session
INDEX_MAX = 6000    # notes/index.md: read at the start of every session
STATE_MAX = 2000    # notes/state.md: read at the start of every session
NOTE_MAX = 8000     # any one note; notes/routines/save.md says to split well before this

checked = bad = 0


def report(ok, what, detail=''):
    global checked, bad
    checked += 1
    if not ok:
        bad += 1
    print(('  ok    ' if ok else '  FAIL  ') + what + ('   -> ' + detail if detail and not ok else ''))


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def exists(rel):
    return os.path.isfile(os.path.join(ROOT, rel))


notes = []
for folder, _, names in os.walk(os.path.join(ROOT, 'notes')):
    for name in names:
        rel = os.path.relpath(os.path.join(folder, name), ROOT).replace(os.sep, '/')
        if name.endswith('.md'):
            notes.append(rel)
        elif not name.startswith('.'):
            report(False, rel + ' is a note', 'only .md files belong in notes/')
notes.sort()

report(exists('CLAUDE.md'), 'CLAUDE.md is there')
report(exists('notes/index.md'), 'notes/index.md is there')
report(exists('notes/state.md'), 'notes/state.md is there')
if bad:
    print('\nFAILED: %d of %d checks failed' % (bad, checked))
    sys.exit(1)

# The index: one line per note, three parts each.
lines = {}
for line in read('notes/index.md').split('\n'):
    if not line.startswith('- '):
        continue
    parts = [p.strip() for p in line[2:].split(' | ')]
    rel = parts[0]
    report(len(parts) == 3 and all(parts), 'index line for ' + rel + ' has three parts', 'file | what is in it | open it when')
    report(rel not in lines, 'index lists ' + rel + ' once')
    report(exists(rel), 'index line leads to a file: ' + rel, 'there is no such file')
    lines[rel] = parts

for rel in notes:
    if rel != 'notes/index.md':
        report(rel in lines, rel + ' has a line in the index', 'add one to notes/index.md, or Claude will never find it')

# Links: every notes/….md path named in the map or in a note leads to a file.
link = re.compile(r'notes/[A-Za-z0-9._/-]+\.md')
for rel in ['CLAUDE.md'] + notes:
    gone = sorted(set(p for p in link.findall(read(rel)) if not exists(p)))
    report(not gone, 'every link in ' + rel + ' leads somewhere', ', '.join(gone))

# The map points at the index and the state file, and holds every-change rules only.
the_map = read('CLAUDE.md')
report('notes/index.md' in the_map, 'CLAUDE.md points at notes/index.md')
report('notes/state.md' in the_map, 'CLAUDE.md points at notes/state.md')

# Sizes. The three read at the start of every session are the ones that cost every session.
for rel, most in [('CLAUDE.md', MAP_MAX), ('notes/index.md', INDEX_MAX), ('notes/state.md', STATE_MAX)]:
    n = len(read(rel))
    report(n <= most, '%s is %d characters (at most %d)' % (rel, n, most), 'move what it holds into a note')
for rel in notes:
    if rel in ('notes/index.md', 'notes/state.md'):
        continue
    n = len(read(rel))
    report(n <= NOTE_MAX, '%s is %d characters (at most %d)' % (rel, n, NOTE_MAX), 'split it: one idea per file')

print('\n' + ('FAILED: %d of %d checks failed' % (bad, checked) if bad else 'ALL %d CHECKS PASSED' % checked))
sys.exit(1 if bad else 0)
