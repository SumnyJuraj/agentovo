# 🏡 Agentovo – a fairy-tale village of your agents

Local Claude Code, Codex, and Antigravity sessions appear on **floating islands with little offices**. Each agent has its own character that acts out its work.

## Contents
- [How it works](#how-it-works)
- [Claude by model](#claude-by-model)
- [Reasoning effort](#reasoning-effort)
- [What the agents do](#what-the-agents-do)
- [The world around them](#the-world-around-them)
- [Controls](#controls)
- [Install and uninstall](#install-and-uninstall)

---

## How it works

- Agent plugins send session, prompt, and tool events to the local server.
- Run `npm run dev` to start the server and open the village.
- Claude Code offices follow the process where it is visible, so an office can survive `/clear`. Codex and Antigravity offices follow the session ID.
- Helpers act out their own tools in the parent session's office.
- The sky, the room lights and the wall clock follow the **real time of day**: day, sunset, and night with fireflies.

---

## Claude by model

The model is read from the session transcript, so a `/model` switch shows up on the next step. A model badge sits on the sign above the island.

| Model | Look |
|---|---|
| 🌱 **Haiku** | smaller Claude with a sprout on its head and pink cheeks, drops little petals |
| 🧡 **Sonnet** | the classic Claude, exactly as in the terminal |
| 🕶️ **Opus** | bigger, with pixel sunglasses, a dark cape and a glowing aura |
| 🔥 **Fable / Mythos** | the biggest; levitates, has glowing eyes, a flame crown, a gold-trimmed cape and a rune ring, and throws sparks |

The character is voxel-style (pixels with depth). It swaps legs while walking and uses its arms for whatever the job needs: typing, waving, or holding a magnifier, a book or chalk.

---

## Reasoning effort

The effort level is read from the latest request in the transcript, so `/effort` changes show up right away. If the transcript doesn't have it yet, it falls back to `CLAUDE_EFFORT`, then to `effortLevel` / `modelSettings` in your settings.

- **Badge on the sign** next to the model: `low`, `medium`, `high`, `xhigh` or `max`. Each level has its own colour, and `max` glows.
- **Signal gauge next to the head:** 1 to 5 bars (low ▮ … max ▮▮▮▮▮). The bars pulse while Claude is thinking.
- **Thinking intensity:** the higher the effort, the more and brighter sparks circle the head.
- On the card: `🧠 reasoning: high`.

---

## What the agents do

| Activity | Tools / events | What you see |
|---|---|---|
| ✏️ **Coding** | Edit, Write, NotebookEdit | sits at the computer while code scrolls on the monitor and `{ } => </>` glyphs fly out |
| 🪶 **Writing docs** | Edit/Write on `.md`, `.txt`, `.rst`, … | paragraphs fill the monitor and `¶ §` float up |
| 📖 **Reading** | Read, LSP | at the bookshelf with an open book and reading glasses |
| 🖼️ **Looking at an image / PDF** | Read of an image or PDF | with a magnifier at the easel |
| 🔎 **Searching** | Grep, Glob, ToolSearch | at the bookshelf with a magnifier |
| 🔭 **Research** | WebSearch | glasses on, looking through the telescope out of the window |
| 🌐 **Reading the web** | WebFetch, `curl`, `wget` | looks through the telescope |
| 💻 **Terminal** | Bash | sits at a retro terminal and types; the green screen shows **its actual command and output** |
| 🧪 Tests | `npm test`, `pytest`, … | `✓` lines appear on screen (with the occasional red `✗`) |
| 🌿 Git / 🛫 Push | `git …` / `git push`, `gh pr create` | a branch graph, or a paper plane flying out of the window |
| 📦 ⚙️ 🚀 Install, build, deploy | `npm install`, `make`, `vercel deploy`, `kubectl`, … | a progress bar with a percentage; on deploy a rocket takes off |
| 🗄️ ✨ ▶️ ⏳ | database / lint and format / scripts / background jobs | a table of rows, `✨ 0 problems`, scrolling output, or a spinner with elapsed time |
| 📋 **Planning** | TodoWrite, Task*, plan mode | chalks your **actual tasks** on the chalkboard, with checkmarks and progress |
| 🔮 **Magic** | MCP tools, Skill | waves a wand in front of the magic portal |
| 🕊️ **Messaging** | SendMessage | a dove flies out of the window |
| 🐣 **Little Claudes** | Task / Agent (subagents) | **one little Claude per subagent** hatches from the rune circle, runs off to do its own job (shown in a bubble above it), and vanishes in a puff when done |
| 🔔 **Waiting for you** | AskUserQuestion, permissions, plan approval | waves with an exclamation mark overhead, the card pulses, the header shows `🔔 N waiting for you`, and a system notification fires |
| 💌 **Got a task** | UserPromptSubmit | a dove brings a letter and the agent reads it |
| 💭 **Thinking** | between steps | stands on the rug with a `…` bubble |
| 🐛 **Error** | a failed tool call | a bug crawls around its feet |
| 🧹 **Tidying memory** | PreCompact | sweeps the floor while bits of paper fly around |
| 💤 **Sleeping** | Stop | a short celebration 🎉, then into bed: the **lights go out** and `Z`s float up. A new task wakes it up |
| 👋 / 🌙 | SessionStart / SessionEnd | the island rises from below and Claude reads in the armchair / Claude leaves and the island fades away |

The card under each island shows the current activity, its detail (file, query or command), tool and file counts, tasks, a short history and a **timeline of the whole session** in that terminal: a coloured strip of the **active time only** (sleep and waiting for the first task are cut out), the biggest shares (e.g. `✏️ coding 29%`, `💻 terminal 11%`) and red marks where tools failed. Time the model spends writing a tool call counts towards that tool; time before a prompt or stop counts as thinking.

---

## The world around them

- **Room zones** (12×12 tiles): work (desk, retro terminal), library and research (bookshelf, globe, telescope, easel) and rest (armchair, lamp, bed). Contact shadows sit under the furniture, a beam of sun or moonlight comes through the window and moves with the real time of day, and lamps pool warm light on the floor at night.
- **A living character:** Claude sits down and stands up smoothly, yawns and stretches after waking, slides its reading glasses on, and jumps and scratches its head when something fails.
- **The cat** naps on the rug, sometimes strolls over to keep Claude company, and curls up on the bed when Claude goes to sleep.
- **The plant** in the corner grows with every finished task, from a sprout to a flowering bush.
- **Little Claudes** bring a result scroll back to the big Claude before they vanish.
- **Island themes** come from the project name, so the same project always looks the same: 🌼 meadow cottage, 🌲 forest cottage, ⛵ sea lighthouse (the beam turns at night), ❄️ winter cabin, 🌳 tree library.
- **Seasons** follow the real date: snow and icicles in winter, blossoms in spring, fireflies in summer, falling leaves in autumn. Every 15 minutes there's a chance of **rain** (snow in winter), with drops on the window and sometimes a **rainbow** afterwards. Birds fly past the window and across the sky.
- **Waiting for you:** the island that needs you rises towards the camera and glows, while the others dim.
- **Rope bridges** connect islands working on the same project, and doves carry `SendMessage` notes across them.

### What the room tells you
- **The jar on the bookshelf** fills up as the context window is used (green → amber → red) and empties when the context is compacted.
- **Papers on the desk** = uncommitted changes in the project (`git status`). A commit ties them into a bundle with a wax seal, a push flies it away.
- **The monitor** shows the file being edited and the real size of the edit (`+12 −3`).
- **Trophies** appear on a shelf for project milestones (first deploy, first push, 20 commits, 25 test runs, 1,000 lines, 50 tasks, 10 hours), kept across sessions in `~/.cache/agentovo/projects.json`.
- **The room gets cosier** the longer you work on a project: a framed photo, bunting, fairy lights, a runner by the door.
- **Switching the model** (`/model`) makes Claude glow and transform into its new look.
- **The timeline** on the card: hover it to see what was going on at that moment, click it to replay that moment in the room.
- **📌 Mini** opens a small window with just the agents (it stays on top in Chrome / Edge; elsewhere it's a small popup).

### Performance
The static parts of each island (rock, floor, walls and the furniture behind everything that moves) are drawn once into an offscreen canvas at the exact screen scale, so a frame only draws what moves. If frames still get expensive, the calm scene drops to ~30 fps; zooming and dragging stay smooth. `?nocache` turns the cache off, `?fps=30` forces the lower rate.

---

## Controls

- **Click an island** and the camera glides into the room and follows Claude around. The other islands fly off-screen. **Scroll** to zoom in or out further. Click anywhere, press `Esc` or use **⤺ Back to the village** to zoom back out.
- **Drag any card** wherever you like, in the village view and the zoomed-in view separately. Positions are remembered (also after a reload), and **↺** on the card puts it back. A plain click on a card still zooms in and out.
- **📜 Legend** explains every activity.
- **✨ Demo** runs made-up agents, so you can see the village without any real work going on.
- URL parameters:
  - `?demo=2`: number of demo agents
  - `?model=opus`, `?effort=high`, `?act=bash&sub=test`, `?kids=3`: force a model, effort, activity or number of subagents in the demo
  - `?focus=0`: start zoomed in on the first island
  - `?hour=21`: force the hour of day
  - `?theme=sea`, `?season=winter`, `?weather=rain|snow|rainbow|clear`: force a theme, season or weather
  - `?warm=5`: pre-simulate 5 seconds (for screenshots)
- The open window reloads itself whenever the app files change.
- Environment variables: `AGENTOVO_NO_OPEN=1` (don't open a window), `AGENTOVO_PORT` (use a different port).

---

## Install and uninstall

You need **Node.js 24.2+**, **curl**, and at least one supported agent.

```bash
git clone https://github.com/SumnyJuraj/agentovo.git
cd agentovo
npm ci
npm run dev
```

The server registers the plugins through the vendor CLIs and opens the village at `http://127.0.0.1:47321`. Review and trust the Agentovo hooks once in Codex `/hooks` or desktop **Settings > Hooks**. Antigravity offices fade after 30 minutes without hook events.

Claude Code sessions also show without the plugin (sessions started before it, or with it removed): Agentovo reads Claude Code's session list and transcripts. The plugin makes them react sooner and tells which subagent waits for permission.

Run `npm run unhook` to remove Agentovo from the installed agent CLIs.
