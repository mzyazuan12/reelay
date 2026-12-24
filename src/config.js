import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const HOME = process.env.REELAY_HOME || path.join(os.homedir(), '.reelay');
export const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
export const SKILLS_DIR = process.env.REELAY_SKILLS_DIR || path.join(CLAUDE_DIR, 'skills');

export const paths = {
  config: path.join(HOME, 'config.json'),
  state: path.join(HOME, 'state.json'),
  chrome: path.join(HOME, 'chrome'),
  jobs: path.join(HOME, 'jobs'),
  staged: path.join(HOME, 'staged'),
  backups: path.join(HOME, 'backups'),
  workspace: path.join(HOME, 'workspace'),
  model: path.join(HOME, 'models', 'ggml-base.bin'),
  log: path.join(HOME, 'reelay.log'),
};

const DEFAULTS = {
  // "auto": plain-text skills that pass every check install straight away; anything else asks first.
  // "ask": always ask first.
  install: 'auto',
  // Measured on real videos: the cheapest setting found the same skills as the costly ones.
  model: 'haiku',
  effort: 'low',
  pollSeconds: 15,
};

export const MODELS = ['haiku', 'sonnet', 'opus'];
export const EFFORTS = ['low', 'medium', 'high'];

export function ensureHome() {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  fs.chmodSync(HOME, 0o700);
  for (const key of ['jobs', 'staged', 'backups', 'workspace']) fs.mkdirSync(paths[key], { recursive: true });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw new Error(`${file} is damaged: ${error.message}`);
  }
}

function writeJson(file, value) {
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(temp, file);
}

export const loadConfig = () => ({ ...DEFAULTS, ...readJson(paths.config, {}) });
export const saveConfig = (config) => writeJson(paths.config, config);

export const loadState = () => ({ since: 0, seen: [], jobs: [], pending: null, installs: [], chatSession: null, lastReel: null, usage: null, ...readJson(paths.state, {}) });
export const saveState = (state) => writeJson(paths.state, { ...state, seen: state.seen.slice(-200), installs: state.installs.slice(-50) });

export function log(...parts) {
  console.log(`${new Date().toISOString()} ${parts.join(' ')}`);
}
