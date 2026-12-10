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

## Round 3 – all suggestions + performance (2026-12-10)
Baseline (headless Firefox, software canvas, 4 demo islands): 154 ms/frame; island 25 %, walls 17 %, sky 16 %, floor 8 %.
- [x] Perf: glow sprites instead of a new radial gradient per call; batched stars
- [x] Perf: sky drawn from a cached layer (gradient + sun + hills), only moving things live
- [x] Perf: per-island static layer (island, floor, walls) cached in an offscreen canvas at the exact device scale, covering only the visible part; animated bits (window, clock, portal swirl, runes, light pools, lighthouse beam) drawn live; rebuilt on scale / night step / todos / season change
- [x] Perf: re-measure, target ≥ 2× faster → 163 → 75 ms (overview, 2.2×), zoomed 68 ms; static furniture behind moving things is cached too; adaptive 30 fps when frames are expensive
- [x] 1 Context jar (context window fill from the transcript, emptied on compaction)
- [x] 2 Paper pile = uncommitted git changes; commit ties it into a bundle, push flies it away
- [x] 3 Real diff on the monitor: file tab + green/red lines (+N −M)
- [x] 4 Timeline hover (what was happening) + click to replay that moment in the room
- [x] 5 Model change transformation (glow + swap)
- [x] 6 Trophies on a shelf for project milestones (persisted per project)
- [x] 7 Room gets lived-in with time spent on the project (persisted)
- [x] 9 Mini window (Document Picture-in-Picture, always on top; popup fallback)
- [x] README, screenshots, commit + push

## Review – round 3 (2026-12-10)
- Perf (headless Firefox, software canvas, 4 islands): 163 → 75 ms per frame; zoomed 68 ms. Visual output checked against the uncached path (`?nocache`).
- Hook → server tested with simulated events: context 243k/1M from a transcript, git dirty count, edit size +4 −2, commit detection, project stats saved to projects.json.
- Screenshots: zoomed room at night (jar, trophies, bunting, fairy lights, photo, runner, diff on the monitor, card with context / uncommitted / trophies), morph sparkles, mini window, overview.
- Not verifiable headless: timeline hover tooltip and click-to-replay (mouse), Document Picture-in-Picture (Chrome only).
