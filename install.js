#!/usr/bin/env node
// Registers the Agentovo hooks in ~/.claude/settings.json (with a backup).
//   node install.js             – install (running it again never duplicates anything)
//   node install.js --uninstall – removes only Agentovo's hooks
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const HOOK = path.join(__dirname, 'hook.js');
const NODE = fs.realpathSync(process.execPath); // fnm/nvm hand out temporary paths – use the real one
const CMD = `"${NODE}" "${HOOK}" agentovo`; // the last word is the marker we recognise our hooks by
const EVENTS = ['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'SubagentStop', 'PreCompact'];
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse']);

const uninstall = process.argv.includes('--uninstall');
const raw = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS, 'utf8') : '{}';
const settings = JSON.parse(raw);
const backup = `${SETTINGS}.agentovo-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
fs.writeFileSync(backup, raw);

const isOurs = (h) => typeof h.command === 'string' && (/hook\.js" agentovo$/.test(h.command) || h.command.includes(HOOK));
settings.hooks = settings.hooks || {};
// first drop old Agentovo entries (no duplicates, and the node path gets refreshed)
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

console.log(uninstall ? '🌙 Agentovo hooks removed.' : '🏡 Agentovo hooks installed.');
console.log('   nastavenia: ' + SETTINGS);
console.log('   backup:     ' + backup);
if (!uninstall) console.log('   The village opens by itself the next time you run `claude`: http://127.0.0.1:47321/');
