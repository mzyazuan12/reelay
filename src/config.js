import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const HOME = process.env.REELAY_HOME || path.join(os.homedir(), '.reelay');
export const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
export const SKILLS_DIR = process.env.REELAY_SKILLS_DIR || path.join(CLAUDE_DIR, 'skills');

export const paths = {
  config: path.join(HOME, 'config.json'),
  state: path.join(HOME, 'state.json'),
  history: path.join(HOME, 'history.json'),
  lock: path.join(HOME, 'history.lock'),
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
  pollSeconds: 40,
};

export const MODELS = ['haiku', 'sonnet', 'opus'];
export const EFFORTS = ['low', 'medium', 'high'];

export function ensureHome() {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  fs.chmodSync(HOME, 0o700);
  for (const key of ['jobs', 'staged', 'backups', 'workspace']) fs.mkdirSync(paths[key], { recursive: true });
  // Version 0.1 kept installs and usage in state.json.
  const { installs, usage } = readJson(paths.state, {});
  if (!fs.existsSync(paths.history) && (installs || usage)) writeJson(paths.history, { installs: installs || [], usage: usage || null });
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

/** The queue and the conversation. Only the background service writes this. */
export function loadState() {
  const state = { since: 0, seen: [], jobs: [], pending: null, waiting: [], limit: null, chatSession: null, lastReel: null, ...readJson(paths.state, {}) };
  if (!state.pending?.askedAt) state.pending = null; // never reached the person, or is from version 0.1
  return state;
}
export const saveState = ({ installs, usage, ...state }) => writeJson(paths.state, { ...state, seen: state.seen.slice(-200) });

/** What was installed and used. The service and terminal commands both change this, so nobody keeps a copy in memory. */
export const loadHistory = () => ({ installs: [], usage: null, ...readJson(paths.history, {}) });

export function changeHistory(change) {
  for (let tries = 0; ; tries++) {
    try {
      fs.mkdirSync(paths.lock);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const age = Date.now() - (fs.statSync(paths.lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > 60_000) fs.rmSync(paths.lock, { recursive: true, force: true }); // left behind by a crash
      else if (tries > 200) throw new Error('Reelay is busy with another install. Try again in a moment.');
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    const history = loadHistory();
    const result = change(history);
    writeJson(paths.history, { ...history, installs: history.installs.slice(-50) });
    return result;
  } finally {
    fs.rmSync(paths.lock, { recursive: true, force: true });
  }
}

export function log(...parts) {
  console.log(`${new Date().toISOString()} ${parts.join(' ')}`);
}
