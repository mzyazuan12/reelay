// The background loop, plus starting it at login on macOS.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Bridge } from './bridge.js';
import { HOME, loadConfig, loadState, log, paths, saveState } from './config.js';
import { Instagram, SignedOut, SlowDown } from './instagram.js';
import { joinNotes } from './messages.js';
import { run } from './run.js';
import { INBOX, screen, ScreenBridge, takeShared } from './share.js';

const LABEL = 'dev.reelay.agent';
const PLIST = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const LOCK = path.join(HOME, 'running.pid');
const CLI = fileURLToPath(new URL('../bin/reelay.js', import.meta.url));
const domain = () => `gui/${process.getuid()}`;

export function runningPid() {
  try {
    const pid = Number(fs.readFileSync(LOCK, 'utf8'));
    process.kill(pid, 0);
    return pid;
  } catch {
    return null;
  }
}

const notify = (text) => (process.platform === 'darwin' ? screen.notify(text).catch(() => {}) : null);

/** Add new messages to the saved queue so nothing is lost or done twice after a restart. */
export function enqueue(state, messages) {
  for (const message of joinNotes(messages)) {
    if (state.seen.includes(message.id)) continue;
    state.jobs.push({ ...message, attempts: 0 });
  }
  for (const message of messages) {
    if (!state.seen.includes(message.id)) state.seen.push(message.id);
    state.since = Math.max(state.since, message.at);
  }
}

export async function drain(state, bridge, save) {
  while (state.jobs.length) {
    const job = state.jobs[0];
    if (job.attempts >= 1) {
      // The computer stopped halfway through this one. Don't risk repeating it.
      state.jobs.shift();
      save();
      await bridge.send(job.reel ? 'I got interrupted during that reel. Send it again if you still want it.' : 'I got interrupted. Please send that again.');
      continue;
    }
    job.attempts += 1;
    save();
    try {
      await bridge.handle(job);
    } catch (error) {
      if (error instanceof SignedOut || error instanceof SlowDown) throw error;
      log('failed', error.stack || error.message);
      await bridge.send(`That didn’t work: ${error.message}`.slice(0, 600));
    }
    state.jobs.shift();
    save();
  }
}

export async function serve() {
  const config = loadConfig();
  if (!config.mode) throw new Error('Not set up yet. Run "reelay setup".');
  if (runningPid()) throw new Error('Reelay is already running.');
  fs.writeFileSync(LOCK, String(process.pid));
  process.on('exit', () => fs.rmSync(LOCK, { force: true }));
  return config.mode === 'instagram' ? serveInstagram(config) : serveShare();
}

/** Wait for links from the share button. */
async function serveShare() {
  process.on('SIGINT', () => process.exit(0)).on('SIGTERM', () => process.exit(0));
  log('waiting for shared reels in', INBOX);
  let problem = '';
  for (;;) {
    try {
      await handleShared();
      problem = '';
    } catch (error) {
      log('problem', error.message);
      if (error.message !== problem) await screen.notify((problem = error.message));
      await sleep(30_000);
    }
    await sleep(3000);
  }
}

/** One look in the inbox. Also finishes anything left from before a restart. */
export async function handleShared(options = {}) {
  const messages = takeShared();
  const state = loadState(); // read each time, because "reelay undo" changes it too
  if (!messages.length && !state.jobs.length) return 0;
  const save = () => saveState(state);
  enqueue(state, messages);
  save();
  await drain(state, new ScreenBridge({ state, ...options }), save);
  return messages.length;
}

async function serveInstagram(config) {
  let instagram;
  const stop = async () => {
    await instagram?.close();
    process.exit(0);
  };
  process.on('SIGINT', stop).on('SIGTERM', stop);

  try {
    instagram = await Instagram.open({ page: null });
    await instagram.openChat(config);
    const state = loadState();
    state.since ||= config.pairedAt;
    const bridge = new Bridge({
      state,
      send: (text) => instagram.send(text),
      refresh: (url) => instagram.reel(url),
    });
    const save = () => saveState(state);
    log('listening for', config.owner || config.ownerId);
    const poll = () => instagram.messages(config.ownerId, state.since);
    let failures = 0;
    let active = Date.now();
    for (;;) {
      try {
        let messages = await poll();
        if (messages.at(-1)?.reel) {
          // A comment typed with the reel arrives a moment later as its own message.
          await sleep(4000);
          messages = await poll();
        }
        if (messages.length) active = Date.now();
        enqueue(state, messages);
        save();
        await drain(state, bridge, save);
        failures = 0;
      } catch (error) {
        if (error instanceof SignedOut || instagram.page.isClosed()) throw error;
        failures = Math.max(failures + 1, error instanceof SlowDown ? 7 : 0); // 7 means waiting 15 minutes
        log('problem', error.message);
        if (failures === 5 && !(error instanceof SlowDown)) await notify(error.message);
      }
      // Look often during a conversation and rarely otherwise, to stay light on Instagram.
      const pause = Date.now() - active < 180_000 ? 10 : config.pollSeconds;
      await sleep(Math.min(pause * 2 ** failures, 900) * 1000);
    }
  } catch (error) {
    log('stopped', error.message);
    await instagram?.close();
    if (error instanceof SignedOut) {
      await notify(error.message);
      process.exit(0); // launchd leaves it off until setup is run again
    }
    process.exit(1);
  }
}

const xml = (text) => text.replace(/[&<>]/g, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[letter]);

export function plist() {
  const env = { PATH: process.env.PATH, HOME: os.homedir(), REELAY_HOME: process.env.REELAY_HOME, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(CLI)}</string><string>run</string></array>
<key>EnvironmentVariables</key><dict>${Object.entries(env).filter(([, value]) => value).map(([key, value]) => `<key>${key}</key><string>${xml(value)}</string>`).join('')}</dict>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
<key>ThrottleInterval</key><integer>60</integer>
<key>StandardOutPath</key><string>${xml(paths.log)}</string>
<key>StandardErrorPath</key><string>${xml(paths.log)}</string>
</dict></plist>
`;
}

export async function startService() {
  if (process.platform !== 'darwin') return false;
  await stopService();
  fs.mkdirSync(path.dirname(PLIST), { recursive: true });
  fs.writeFileSync(PLIST, plist());
  const result = await run('launchctl', ['bootstrap', domain(), PLIST]);
  if (result.code !== 0) throw new Error(`macOS would not start Reelay: ${result.stderr.trim()}`);
  return true;
}

export async function stopService() {
  if (process.platform === 'darwin') await run('launchctl', ['bootout', `${domain()}/${LABEL}`]);
  const pid = runningPid();
  if (pid) process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 40 && runningPid(); i++) await sleep(250);
}

export async function removeService() {
  await stopService();
  fs.rmSync(PLIST, { force: true });
}
