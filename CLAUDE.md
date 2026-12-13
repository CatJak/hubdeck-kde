# hubdeck-kde

A HubDeck plugin for KDE Plasma 6. Read `docs/HANDOFF.md` before changing anything: it holds the
state, the rules the code follows, what is verified and how, and the list of features to add.

## The owner's rules

- **Commits**: author and committer `CatJak <121583917+CatJak@users.noreply.github.com>`, pushed
  to `main`. No mention of Claude, Claude Code or an AI anywhere in a commit: no
  `Co-Authored-By` line, no `Claude-Session` line, no "Generated with" line, no session link.
  The same for pull requests, code comments and the README.
- **End every session with a handoff.** Before the last reply: bring `docs/HANDOFF.md` (state,
  what was verified, what to build next) and `docs/TESTING.md` (a numbered row for every action,
  new and changed) up to date, commit and push them, and put in the reply a ready-to-paste prompt
  for the next session, in a code block.
- **Say plainly what was tested and how**: on real Plasma, against the fakes, or only read in
  source. Never present a fake-bus pass as proof it works on the PC.
- **Don't guess about the PC.** Read the interface in KDE's source before using it, and give the
  exact command the owner can run to confirm it.
- **The owner is often away from the PC.** Don't stop to ask for a test; build, verify in source,
  and add the test to `docs/TESTING.md`.
- **Don't be wasteful**: short replies, no repeated summaries, no documents nobody asked for.
- Don't change CatJak/hubdeck-kdeconnect; it is the read-only template.
- Run `npm test` (needs `pip install dbus-next` and `npm install`) before every commit.
