# Saving what you learn

Something the next session needs goes in a note, in the same commit as the change it came from. Every founder's Claude reads the notes; only one machine reads its own memory, and nobody reads a finished chat.

- **It belongs to a topic that has a note:** add it there, beside what it changes. Say who decided and when, as the notes do ("Mike, 2026-12-05").
- **It is a new topic:** a new file in `notes/` (a procedure goes in `notes/routines/`), one idea per file, named so the name says what is inside. Give it a line in `notes/index.md` in the same commit: file | what is in it | open it when.
- **A note that covers two things, or has passed about 6,000 characters,** is split, and each half gets its own index line.
- **A link** from one note to another is its path (`notes/blob.md`), and only where the first depends on the second.
- **What is unfinished or waiting on someone** goes in `notes/state.md`.
- **Nothing goes in `CLAUDE.md`** but the map and the few rules that hold for every change.

`python3 tools/check-notes.py` is one of the tests (`notes/routines/test.md`). It fails when a note has no line in the index, when an index line or a link leads nowhere, and when `CLAUDE.md`, the index, the state file or a note has outgrown its size. So the index cannot drift without the tests saying so.

The notes are public like the rest of the repo: no secret, no email address, nothing about clients or people Beam may approach.
