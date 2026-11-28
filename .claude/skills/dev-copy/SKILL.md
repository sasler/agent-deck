---
name: dev-copy
description: Run this repo's own agent-deck code in the current Claude Code session (the "dev copy") so every change shows live in the Agent Deck pane. Use at the start of ANY work on agent-deck, before editing, and to verify a change in the real pane; also to switch back to the released plugin when done.
---

# The agent-deck dev copy

Whenever you work on agent-deck, set up the dev copy first and verify your own changes in the live pane, not only with tests. Tests don't cover how the pane really looks, the Client modules (the keep-warm slider), the watcher process or remote clients.

## Set it up (once per session)

1. **Turn the released plugin off for this repo only.** This writes the gitignored `.claude/settings.local.json`, and other projects keep the release:
   ```powershell
   claude plugin disable agent-deck@agent-deck --scope local
   ```
2. **Load the `plugin-authoring` skill** with the Skill tool. Its first line names this session's mods folder, `~/.claude/dev-mods/<session id>/`. Loading the skill also starts the engine's watch on that folder.
3. **Link the repo into that folder.** Use a junction, not a copy:
   ```powershell
   New-Item -ItemType Directory -Force "$HOME\.claude\dev-mods\<session id>" | Out-Null
   New-Item -ItemType Junction -Path "$HOME\.claude\dev-mods\<session id>\agent-deck" -Target "C:\src\agent-deck"
   ```
4. **Copy the user's settings into the dev copy's store.** The dev copy keeps its own store, `~/.claude/plugins/store/agent-deck_inline-*.json`, separate from the release's `agent-deck_agent-deck-*.json`. Back the inline file up first (`*.bak-*` is gitignored), then copy these keys from the release file: `harnesses`, `routing`, `meters` and `codex-enabled`. Also copy `cards:<session id>` and that session's entry in `cards-index`, so cards for runs already in flight carry over.
5. **End the turn.** Claude Code asks the user to turn on the session's mods, and the user picks **Turn them on**. In auto or bypass mode the mods turn on without asking. From then on, each edit reloads the mod when the turn that made it ends, or right before one of its tools runs.

Background runs started by the release keep going: they are detached, and the dev copy picks up this session's runs and delivers their reports, because delivery claims are shared between copies.

## Verify your work

- A failed load or hook shows as a dim line in the transcript, and comes back to you as a notice at your next turn. Fix it before going on.
- **Every UI change gets screenshots, and you look at them before calling it done.** To force a reload after an edit, call an agent-deck tool (e.g. `codex_result` with no arguments). Then capture the Claude desktop app window with the computer-use screenshot tools (`anthropic-skills:computer-use` skill). Check the change at the pane's default width, plus narrower and wider if you can. Save the screenshots under `.screenshots/` (gitignored). If you can't take them, say so; never claim a visual check you didn't do. The pane's title should show the new version.
- **UI and visual design goes to the agent that task routing names for `ui`** (an Opus subagent at the time of writing), not to the `implement` agent. Split a mixed change: logic to `implement`, layout and controls to `ui`.
- Exercise the change for real. For example, start a short `codex` run and watch its card, drag the slider, or open ⚙ Settings → Task routing.
- Mid-edit code is live too: a half-finished change can break the pane until the turn that completes it ends. Keep each turn's edits loadable.
- Still run `claude plugin test .`, `claude plugin validate .` and `node --test tests/runner.test.mjs`.

## When done

```powershell
claude plugin enable agent-deck@agent-deck --scope local
```
```powershell
Remove-Item "$HOME\.claude\dev-mods\<session id>\agent-deck"
```

Remove the junction only. Never pass `-Recurse`: it would follow the link into the repo and delete it.
