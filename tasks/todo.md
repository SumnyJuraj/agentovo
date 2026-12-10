# Agentovo – a fairy-tale village of your agents

## Plan
- [x] Find out how to observe agents → Claude Code hooks (SessionStart, UserPromptSubmit, Pre/PostToolUse, Notification, Stop, SubagentStop, PreCompact, SessionEnd)
- [x] Office key = PID of the `claude` process (1 terminal = 1 office, survives `/clear`)
- [x] `server.js` – zero-dependency Node: receives events, keeps state, streams SSE, serves `public/`
- [x] `hook.js` – fast hook (never blocks, never prints); on SessionStart it starts the server and opens the browser
- [x] `public/` – isometric 2.5D fairy-tale world on Canvas (floating islands, each one an office)
- [x] `install.js` – merges hooks into `~/.claude/settings.json` (with a backup), `--uninstall`
- [x] Character = the literal pixel Clawd from the Claude Code terminal, tiered by model
- [x] Reasoning effort: sign badge, 5-bar gauge, card chip
- [x] Little Claudes per subagent, retro terminal for Bash, sleeping in bed with lights off, more activities
- [x] Whole project in English

## Round 2 – make it look as good as possible (approved 2026-12-10)
- [x] 1. Bigger room (12×12) with clear zones: work (desk, terminal), library/research (books, telescope, easel), rest (armchair, bed, cat)
- [x] 2. Light: contact shadows under furniture and characters, sun/moon beam from the window moving with real time, warm light pools at night
- [x] 3. Character transitions: sitting down / standing up, yawn + stretch on wake-up, putting glasses on, startle + head scratch on error
- [x] 4. Seasons from the real date (snow, blossoms, autumn leaves) + occasional rain on the window and a rainbow afterwards
- [x] 5. Ambient life: cat wakes up and wanders to Claude, birds pass the window, plant grows with finished tasks
- [x] 7. Timeline of the WHOLE session on the card (coloured strip of activities + top shares, error ticks)
- [x] 8. Little Claudes bring a result scroll to the main Claude before they vanish
- [x] 9. Island waiting for you lifts towards the camera, the others dim
- [x] 10. Island themes by project: forest cottage, sea lighthouse, winter cabin, tree library
- [x] 11. Rope bridges between islands working on the same project; doves fly along them
- [x] 12. Crisp pixel art when zoomed in (no seams between pixel cells)

## Activities → visuals
| Tool / event | Activity | Where |
|---|---|---|
| Edit / Write / NotebookEdit | coding (docs for .md) | desk with computer |
| Read / LSP | reading | bookshelf, book in hand |
| Read of image / PDF | viewing | easel |
| Grep / Glob / ToolSearch | searching | bookshelf with magnifier |
| WebSearch / WebFetch / curl | research | telescope / globe |
| Bash (test/git/push/install/build/deploy/db/lint/script/watch) | terminal | retro terminal showing the real command and output |
| TodoWrite / Task* / PlanMode | planning | chalkboard with the real tasks |
| mcp__* / Skill / SendMessage | magic | portal / dove |
| Task / Agent | subagents | a little Claude per subagent, doing its own activity |
| AskUserQuestion / Notification | waiting for you | waving, bell, glowing card |
| UserPromptSubmit | got a task | a dove brings a letter |
| Stop | sleeping | celebration, then bed with lights off |
| PreCompact | tidying memory | sweeping |
| SessionStart / End | arrival / leaving | island appears / fades |

## Review (2026-12-10)
- Syntax check plus 300 frames in Node with a strict canvas mock (checks negative radii and NaN colours) for hours 3, 9, 13, 19, 21 and every demo activity: no errors.
- Headless Firefox screenshots: night, day, sunset; 1, 4 and 6 islands; terminal, bed, little Claudes.
- End to end: `claude -p` → hooks caught SessionStart → prompt → Read → Stop → SessionEnd. A hook takes ~50 ms (~170 ms when it starts the server), prints nothing, exits 0.
- Installer: merges with existing hooks, idempotent, and `--uninstall` restores the original JSON exactly.
- Simulated subagent events: each `agent_id` gets its own little Claude, and SubagentStop / PostToolUse(Agent) remove it.

## Review – round 2 (2026-12-10)
- Strict canvas mock: all demo activities, hours 3–21, every theme, rain/snow/rainbow, focus and lift: no errors.
- Screenshots checked: day/night room zones and light, sleeping with lights off, all five themes, autumn rainbow, night rain at the lighthouse, winter cabin, bridge + lifted waiting island + dimmed neighbours, focused timeline.
- Server timeline tested with simulated events: tool-call writing time is attributed to the tool, idle and thinking are separated, failures are marked.
