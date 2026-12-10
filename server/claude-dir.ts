import os from 'node:os';
import path from 'node:path';

export const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
