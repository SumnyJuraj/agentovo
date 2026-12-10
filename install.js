#!/usr/bin/env node
// Zaregistruje Agentovo hooky v ~/.claude/settings.json (so zálohou).
//   node install.js            – inštalácia (opakované spustenie nič nezdvojí)
//   node install.js --uninstall – odstráni iba hooky Agentova
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const HOOK = path.join(__dirname, 'hook.js');
const NODE = fs.realpathSync(process.execPath); // fnm/nvm dávajú dočasné cesty – berieme skutočnú
const CMD = `"${NODE}" "${HOOK}" agentovo`; // posledné slovo je značka, podľa ktorej hooky spoznáme
const EVENTS = ['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'SubagentStop', 'PreCompact'];
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse']);

const uninstall = process.argv.includes('--uninstall');
const raw = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS, 'utf8') : '{}';
const settings = JSON.parse(raw);
const backup = `${SETTINGS}.agentovo-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
fs.writeFileSync(backup, raw);

const isOurs = (h) => typeof h.command === 'string' && (/hook\.js" agentovo$/.test(h.command) || h.command.includes(HOOK));
settings.hooks = settings.hooks || {};
// najprv odstránime staré záznamy Agentova (aby sa nezdvojovali a aktualizovala sa cesta k node)
for (const ev of Object.keys(settings.hooks)) {
  settings.hooks[ev] = settings.hooks[ev]
    .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !isOurs(h)) }))
    .filter((g) => g.hooks.length);
  if (!settings.hooks[ev].length) delete settings.hooks[ev];
}
if (!uninstall) {
  for (const ev of EVENTS) {
    const group = { hooks: [{ type: 'command', command: CMD, timeout: 5 }] };
    if (TOOL_EVENTS.has(ev)) group.matcher = '*';
    (settings.hooks[ev] = settings.hooks[ev] || []).push(group);
  }
}
if (!Object.keys(settings.hooks).length) delete settings.hooks;
fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2) + '\n');

console.log(uninstall ? '🌙 Agentovo hooky odstránené.' : '🏡 Agentovo hooky nainštalované.');
console.log('   nastavenia: ' + SETTINGS);
console.log('   záloha:     ' + backup);
if (!uninstall) console.log('   Pri ďalšom spustení `claude` sa dedinka otvorí sama: http://127.0.0.1:47321/');
