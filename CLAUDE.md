# Beam hub

Internal work hub for **Beam**, an advisory firm that helps good businesses through their next big change (succession, technology, scaling). Founders: **Nate**, **Pat**, **Mike**. When a client is ready for it, Beam deploys an AI agent called **Scotty** into the business. `index.html` (the Vision) is the company in one page.

The repo/project is still named `brotherbeam-hub` for historical reasons; the company is **Beam**. This repo is **public**. The site is live at `https://brotherbeam-hub.vercel.app`.

**This file is the map.** It is read at the start of every session and holds no knowledge of its own. What there is to know about the hub is in `notes/`, one topic per file, with one line per note in `notes/index.md`.

## Who this is for

The three founders use this hub like a shared drive and a meeting log. Since 2026-12-19 (Mike's decision) all three can also change it, each through their own Claude Code: Mike on his Mac, Nate and Pat in cloud sessions (`notes/routines/cloud-session.md`). None of them is a programmer, so say what changed and what they do next in plain words. A founder who would rather not build a change sends it from the **Suggest a change** box, and it reaches Mike through the queue (`notes/suggestion-loop.md`).

## Finding what you need

1. Have `notes/index.md` and `notes/state.md` in front of you. They are short. If they were not loaded with this file, read them now.
2. Before you change or answer anything, open the notes whose index line matches it and read them in full. Usually that is one or two.
3. Follow a link out of a note only when the note sends you there. Leave the rest unread.

@notes/index.md

@notes/state.md

## What holds for every change

- **The suggestion loop.** A feature gets its `whatsnew.json` entry in the same commit, and a suggestion that was built has its id in `resolves`. Nothing is tidied by hand. `notes/suggestion-loop.md`
- **Tests before every push.** A push to `main` is live in about a minute. `notes/routines/test.md`, `notes/routines/ship.md`
- **Never test with real board posts, real meetings or the real Library.** `notes/routines/sandbox.md`, `notes/routines/test-the-library.md`
- **The repo is public.** Never commit a secret, an email address or the deploy-hook URL. Keep out anything about clients, people Beam may approach, or company strategy. (`?pw=scooter` is the Library's lock in the page source, not a secret: `notes/blob.md`.)
- **Words a founder will read** (a page, `whatsnew.json`, an email) follow Nate's standard. `notes/writing.md`
- **A decision a note marks as Mike's or the founders' is not yours to change.** Ask.
- **What you learn goes in a note,** in the same commit as the change it came from, and what you leave unfinished goes in `notes/state.md`. Never in this file. `notes/routines/save.md`
