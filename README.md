# 🏡 Agentovo – rozprávková dedinka agentov

Každý terminál, v ktorom beží `claude`, je jeden **lietajúci ostrov s kanceláriou**. V nej býva **Claude** – presne ten oranžový pixelový tvor z úvodnej obrazovky Claude Code (`▐▛███▜▌`) – a predvádza, čo agent práve robí. Čím schopnejší model, tým drsnejšie vyzerá.

## Obsah
- [Ako to funguje](#ako-to-funguje)
- [Claude podľa modelu](#claude-podľa-modelu)
- [Reasoning (effort)](#reasoning-effort)
- [Čo agenti robia](#čo-agenti-robia)
- [Ovládanie](#ovládanie)
- [Inštalácia a odinštalácia](#inštalácia-a-odinštalácia)

---

## Ako to funguje

- **Hooky Claude Code** (`hook.js`) pri každej udalosti (štart, prompt, nástroj, koniec…) pošlú krátku správu na lokálny server. Nikdy nič nevypíšu a vždy skončia s kódom 0, takže agenta neovplyvnia (zdržia ho asi o 50 ms).
- Pri **štarte agenta** hook sám spustí server (`server.js`, bez závislostí) a otvorí okno `http://127.0.0.1:47321/`, ak ešte nie je otvorené.
- **Jeden terminál = jedna kancelária.** Kľúčom je PID procesu `claude`, preto kancelária prežije aj `/clear`. Keď terminál zavrieš, agent odíde a ostrov zmizne.
- Udalosti zo **subagentov** sa nezobrazujú hlavnej postavičke, ale malým Claudom – každý subagent má vlastného (podľa `agent_id`).
- Obloha, svetlo v izbách a hodiny na stene idú podľa **skutočného času** (deň, západ slnka, noc so svetluškami).

---

## Claude podľa modelu

Model sa zisťuje z transcriptu session, takže zmenu cez `/model` uvidíš hneď pri ďalšom kroku. Na tabuľke nad ostrovom je odznak modelu.

| Model | Vzhľad |
|---|---|
| 🌱 **Haiku** | menší Claude, klíček na hlave, ružové líčka, padajú z neho kvietky |
| 🧡 **Sonnet** | klasický Claude presne ako v termináli |
| 🕶️ **Opus** | väčší, pixelové slnečné okuliare, tmavý plášť, žeravá aura |
| 🔥 **Fable / Mythos** | najväčší, levituje, žiariace oči, ohnivá koruna, plášť so zlatým lemom, kruh rún, sála iskry |

Postavička je voxelová (pixely s hĺbkou), pri chôdzi strieda nožičky a ručičkami robí to, čo práve treba: píše, máva, drží lupu, knihu či kriedu.

---

## Reasoning (effort)

Úroveň reasoningu sa číta z poslednej požiadavky v transcripte (zmena cez `/effort` sa prejaví hneď), inak z `CLAUDE_EFFORT` alebo z `effortLevel` / `modelSettings` v nastaveniach.

- **Odznak na tabuľke** vedľa modelu: `low`, `medium`, `high`, `xhigh`, `max` (každý inou farbou, `max` žiari).
- **Signálový ukazovateľ pri hlave:** 1 až 5 stĺpčekov (low ▮ … max ▮▮▮▮▮). Keď Claude premýšľa, stĺpčeky pulzujú.
- **Intenzita premýšľania:** čím vyššie effort, tým viac a výraznejších iskričiek krúži okolo hlavy.
- Na karte: `🧠 reasoning: high`.

---

## Čo agenti robia

| Činnosť | Nástroje / udalosti | Čo uvidíš |
|---|---|---|
| ✏️ **Programuje** | Edit, Write, NotebookEdit | sedí za počítačom, na monitore beží kód, letia znaky `{ } => </>` |
| 🪶 **Píše dokumentáciu** | Edit/Write `.md`, `.txt`, `.rst` … | na monitore pribúdajú odstavce, letia `¶ §` |
| 📖 **Číta** | Read, LSP | pri knižnici s otvorenou knihou a okuliarmi |
| 🖼️ **Prezerá obrázok / PDF** | Read obrázka alebo PDF | s lupou pri maliarskom stojane |
| 🔎 **Hľadá** | Grep, Glob, ToolSearch | pri knižnici s lupou |
| 🔭 **Research** | WebSearch | okuliare, pozerá ďalekohľadom z okna |
| 🌐 **Číta web** | WebFetch, `curl` | točí glóbusom |
| 💻 **Terminál** | Bash | sedí za retro terminálom a píše, na zelenej obrazovke je **jeho príkaz a výstup** |
| 🧪 Testy | `npm test`, `pytest` … | na obrazovke pribúdajú `✓` (občas červené `✗`) |
| 🌿 Git / 🛫 Push | `git …` / `git push`, `gh pr create` | graf vetiev / z okna vyletí papierové lietadielko |
| 📦 ⚙️ 🚀 Inštalácia, build, deploy | `npm install`, `make`, `vercel deploy`, `kubectl` … | progress bar s percentami, pri deployi vyletí raketa |
| 🗄️ ✨ ▶️ ⏳ | databáza / lint a formátovanie / skript / beh na pozadí | tabuľka s riadkami / `✨ 0 problems` / rolujúci výstup / spinner a čas |
| 📋 **Plánuje** | TodoWrite, Task*, plan mode | píše kriedou na tabuľu **skutočné úlohy** s fajkami a progressom |
| 🔮 **Kúzli** | MCP nástroje, Skill | mávne prútikom pred magickým portálom |
| 🕊️ **Posiela správu** | SendMessage | holubica odletí z okna |
| 🐣 **Malí Claudovia** | Task / Agent (subagenti) | z runového kruhu sa vyliahne malý Claude za **každého subagenta**, odbehne robiť svoju vlastnú činnosť (vidno ju v bubline nad ním) a po dokončení zmizne v obláčiku |
| 🔔 **Čaká na teba** | AskUserQuestion, povolenia, schválenie plánu | máva, nad hlavou výkričník, karta pulzuje, v hlavičke `🔔 N čaká na teba` a systémová notifikácia |
| 💌 **Dostal úlohu** | UserPromptSubmit | holubica prinesie list, agent ho číta |
| 💭 **Premýšľa** | medzi krokmi | stojí na koberci s bublinou `…` |
| 🐛 **Chyba** | zlyhaný nástroj | okolo nôh mu lezie chrobák |
| 🧹 **Upratuje pamäť** | PreCompact | zametá, lietajú papieriky |
| 💤 **Spí** | Stop | krátko oslavuje 🎉, potom si ľahne do postele, **zhasnú sa svetlá** a lietajú `Z`. Nová úloha ho zobudí |
| 👋 / 🌙 | SessionStart / SessionEnd | ostrov vyplává zdola a Claude si číta v kresle / odíde a ostrov zmizne |

Na karte pod ostrovom je aktuálna činnosť, detail (súbor, dopyt, príkaz), čas behu, počet nástrojov a súborov, úlohy a krátka história.

---

## Ovládanie

- **Klik na ostrov** ho priblíži, ďalší klik alebo `Esc` ho vráti späť.
- **📜 Legenda** vysvetlí všetky činnosti.
- **✨ Ukážka** spustí vymyslených agentov, ak chceš dedinku vidieť bez práce.
- Parametre URL: `?demo=2` (počet ukážkových agentov), `?model=opus` a `?act=coding` (vynútený model/činnosť v ukážke), `?hour=21` (vynútená hodina), `?warm=5` (pre screenshoty).
- Keď sa zmenia súbory aplikácie, otvorené okno sa samo obnoví.
- Premenné prostredia: `AGENTOVO_NO_OPEN=1` (neotvárať okno), `AGENTOVO_PORT` (iný port).

---

## Inštalácia a odinštalácia

Potrebuješ **Node.js 18+** a **Claude Code**. Žiadne npm balíčky. Na Linuxe sa terminál rozpoznáva podľa PID procesu `claude`, na iných systémoch podľa session.

```bash
git clone https://github.com/SumnyJuraj/agentovo.git
cd agentovo
node install.js
```

Pri ďalšom spustení `claude` sa dedinka otvorí sama.

```bash
node install.js              # pridá hooky do ~/.claude/settings.json (so zálohou)
node install.js --uninstall  # odstráni iba hooky Agentova
node server.js               # ručné spustenie servera (inak ho spustí hook)
```

Server sa sám vypne, keď hodinu nebeží žiadny agent a nikto sa nepozerá. Log je v `~/.cache/agentovo/server.log`.
