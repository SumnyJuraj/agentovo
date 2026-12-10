# Agentovo – rozprávková dedinka agentov

## Plán
- [x] Zistiť, ako sledovať agentov → Claude Code hooks (SessionStart, UserPromptSubmit, Pre/PostToolUse, Notification, Stop, SubagentStop, PreCompact, SessionEnd)
- [x] Kľúč kancelárie = PID procesu `claude` (1 terminál = 1 kancelária, prežije aj `/clear`)
- [x] `server.js` – Node bez závislostí: prijíma udalosti, drží stav, posiela SSE, servíruje `public/`
- [x] `hook.js` – rýchly hook (nikdy neblokuje, nič nevypisuje), pri SessionStart spustí server a otvorí prehliadač
- [x] `public/` – izometrický 2.5D rozprávkový svet na Canvase (lietajúce ostrovy, každý = kancelária)
- [x] `install.js` – zlúči hooky do `~/.claude/settings.json` (so zálohou), `--uninstall`
- [x] Overenie: simulované hook udalosti + screenshot z headless Firefoxu

## Aktivity → vizualizácia
| Nástroj / udalosť | Činnosť | Miesto |
|---|---|---|
| Edit / Write / NotebookEdit | programuje | stôl s počítačom |
| Read / LSP | číta | knižnica, kniha v rukách |
| Grep / Glob / ToolSearch | hľadá | knižnica s lupou |
| WebSearch / WebFetch / curl | research | ďalekohľad + okuliare |
| Bash (test/git/install/build/run) | dielňa | parný stroj, banky, bedne |
| TodoWrite / Task* / PlanMode | plánuje | tabuľa so skutočnými úlohami |
| mcp__* / Skill | kúzli | magický portál |
| Task / Agent | posiela pomocníkov | runový kruh, víly = subagenti |
| AskUserQuestion / Notification | čaká na teba | máva, zvonček, karta svieti |
| UserPromptSubmit | dostal úlohu | holubica prinesie list, premýšľa |
| Stop | oddychuje | kreslo s čajom, po čase zaspí |
| PreCompact | upratuje pamäť | zametá metlou |
| SessionStart / End | príchod / odchod | obláčik, zhasne |

## Review (2026-12-10)
- Syntax + 300 snímkov v Node s prísnou maketou canvasu (kontrola záporných polomerov a NaN farieb) pre hodiny 3, 9, 13, 19, 21 – bez chýb.
- Headless Firefox screenshoty: noc, deň, západ; 1, 4 a 6 ostrovov; skutočné udalosti cez server (programovanie, research, povolenie, subagenti, MCP, tabuľa s úlohami).
- End-to-end: `claude -p` → hooky zachytili SessionStart → prompt → Read → Stop → SessionEnd. Hook trvá ~50 ms, pri štarte servera ~170 ms, nič nevypisuje, kód 0.
- Inštalátor: zlúčenie s existujúcimi hookmi, idempotentný, `--uninstall` vráti presne pôvodný JSON.
- Opravená chyba: `h >> 3` na uint32 hashi dával záporný index → `>>>`.
