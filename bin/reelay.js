#!/usr/bin/env node
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import readline from 'node:readline/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { Bridge, change, describeUsage, HELP } from '../src/bridge.js';
import { claudeStatus } from '../src/claude.js';
import { ensureHome, HOME, loadConfig, loadState, paths, saveConfig, saveState } from '../src/config.js';
import { Instagram, SlowDown } from '../src/instagram.js';
import { findVideoLink } from '../src/messages.js';
import { has } from '../src/run.js';
import { removeService, runningPid, serve, startService, stopService } from '../src/service.js';

const [command = 'help', ...args] = process.argv.slice(2);
const say = (text = '') => console.log(text);

async function ask(question) {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await prompt.question(question)).trim();
  } finally {
    prompt.close();
  }
}

async function check() {
  const claude = (await has('claude')) ? await claudeStatus() : null;
  const rows = [
    [Boolean(claude), 'Claude Code installed', 'Get it from https://claude.com/claude-code'],
    [Boolean(claude?.signedIn), `Claude signed in${claude?.plan ? ` (${claude.plan})` : ''}`, 'Run "claude" once and sign in'],
    [(await has('ffmpeg')) && (await has('ffprobe')), 'ffmpeg (sees the video)', 'brew install ffmpeg'],
    [await has('git'), 'git (downloads skills)', 'xcode-select --install'],
    [process.platform !== 'darwin' || Boolean(process.env.REELAY_CHROME) || fs.existsSync('/Applications/Google Chrome.app'), 'Google Chrome', 'Get it from https://google.com/chrome'],
    [(await has('whisper-cli')) && fs.existsSync(paths.model), 'Speech to text', 'Optional. Run install.sh again to add it', true],
    [await has('yt-dlp'), 'yt-dlp (TikTok and YouTube links)', 'Optional. brew install yt-dlp', true],
  ];
  for (const [ok, name, fix, optional] of rows) say(`  ${ok ? '✓' : optional ? '–' : '✗'} ${name}${ok ? '' : `: ${fix}`}`);
  return rows.every(([ok, , , optional]) => ok || optional);
}

/** Keep trying while the person signs in or sends the code. Page changes along the way cause harmless errors. */
async function waitFor(instagram, step, pause) {
  let last = '';
  for (;;) {
    if (instagram.page.isClosed()) throw new Error('The Chrome window was closed. Run "reelay setup" to try again.');
    try {
      const value = await step();
      if (value) return value;
    } catch (error) {
      if (error instanceof SlowDown) throw new Error(`${error.message} Wait an hour, then run "reelay setup" again. You’ll still be signed in.`);
      if (!instagram.page.isClosed() && !/context was destroyed|navigation/i.test(error.message) && error.message !== last) say(`   Still trying: ${(last = error.message)}`);
    }
    await sleep(pause);
  }
}

async function setup() {
  say('\nReelay setup\n');
  if (!(await check())) throw new Error('Fix the ✗ lines above, then run "reelay setup" again.');
  await stopService();

  say('\n1. Claude needs its own Instagram account. Make a spare one on your phone if you haven’t yet.\n   Don’t use your main account: Instagram can restrict accounts that are run by software.');
  say('\n2. A Chrome window is opening. Sign in there as Claude’s account.');
  const instagram = await Instagram.open({ visible: true });
  try {
    await waitFor(instagram, () => instagram.accountId(), 1500);
    const username = await waitFor(instagram, () => instagram.username(), 10_000);
    if (/^n/i.test(await ask(`\n   Signed in as @${username}. Is this Claude’s spare account? [Y/n] `))) {
      await instagram.close();
      fs.rmSync(paths.chrome, { recursive: true, force: true });
      throw new Error('Signed out. Run "reelay setup" again and use the spare account.');
    }

    const code = `pair ${randomInt(100000, 1000000)}`;
    say(`\n3. On your phone, from your own account, message @${username}:\n\n       ${code}\n\n   If the Chrome window shows it as a request, click Accept there.`);
    let pairing;
    while (!pairing) {
      await ask('\n   Press Return once it’s sent. ');
      pairing = await waitFor(instagram, async () => (await instagram.findPairing(code)) || 'missing', 10_000);
      if (pairing === 'missing') {
        say('   I can’t see it in the inbox yet. Check that it was sent, and look under Requests in the window.');
        pairing = null;
      }
    }
    saveConfig({ ...loadConfig(), account: username, ownerId: pairing.ownerId, owner: pairing.owner, threadId: pairing.threadId, threadKey: pairing.threadKey, pairedAt: pairing.at });
    saveState({ ...loadState(), since: pairing.at, jobs: [], pending: null });
    await instagram.openChat(pairing);
    await instagram.send(`Connected! I only listen to you.\n\n${HELP}`);
    say(`\n   Paired with @${pairing.owner || pairing.ownerId}. Claude ignores everyone else.`);
  } finally {
    await instagram.close();
  }
  if (await startService()) say('\nDone. Reelay is running and starts by itself when you log in. Send @' + loadConfig().account + ' a reel!\n');
  else say('\nDone. Keep it running with: reelay run\n');
}

/** The whole thing without Instagram: useful for trying it out and for debugging. */
async function tryIt() {
  const target = args[0];
  const link = findVideoLink(target || '');
  if (!link && !(target && fs.existsSync(target))) throw new Error('Usage: reelay try <reel link or video file> [note]');
  const state = loadState();
  const bridge = new Bridge({ state, send: async (text) => say(`\n${text}`) });
  await bridge.handle({ id: `try${Date.now()}`, text: args.slice(1).join(' '), reel: link ? { url: link } : { file: target } });
  while (state.pending && process.stdin.isTTY) await bridge.handle({ id: 'reply', text: (await ask('\n> ')) || 'no' });
  bridge.save();
}

async function status() {
  const config = loadConfig();
  await check();
  say(`  ${runningPid() ? '✓ Running' : '✗ Not running: reelay start'}`);
  if (config.account) say(`  ✓ @${config.owner} → @${config.account}, install: ${config.install}, Claude: ${config.model} on ${config.effort} effort`);
  else say('  ✗ Not paired: reelay setup');
}

const commands = {
  setup,
  run: serve,
  try: tryIt,
  status,
  start: async () => {
    if (!loadConfig().threadId) throw new Error('Run "reelay setup" first.');
    say((await startService()) ? 'Started.' : 'Use "reelay run" on this system.');
  },
  stop: async () => {
    await stopService();
    say('Stopped.');
  },
  mode: async () => {
    if (!['auto', 'ask'].includes(args[0])) throw new Error('Usage: reelay mode auto|ask');
    saveConfig({ ...loadConfig(), install: args[0] });
    say(args[0] === 'ask' ? 'I’ll always ask before installing.' : 'Clean, text-only skills install by themselves. Anything else still asks.');
  },
  model: async () => say(args[0] ? change('model', args[0]) : `Using ${loadConfig().model}. Choose haiku, sonnet or opus.`),
  effort: async () => say(args[0] ? change('effort', args[0]) : `Using ${loadConfig().effort}. Choose low, medium or high.`),
  usage: async () => say(describeUsage(loadState().usage)),
  uninstall: async () => {
    if (!/^y/i.test(await ask(`This stops Reelay and deletes ${HOME}, including its Instagram sign-in and skill backups. Installed skills stay. Continue? [y/N] `))) return;
    await removeService();
    fs.rmSync(HOME, { recursive: true, force: true });
    say('Removed.');
  },
  help: async () => {
    say(`reelay setup       connect Instagram and Claude
reelay status      see if everything is working
reelay try <link>  test a reel without Instagram
reelay mode ask    always ask before installing (or: auto)
reelay model haiku haiku (cheapest), sonnet or opus
reelay effort low  low (cheapest), medium or high
reelay usage       how much it has used
reelay start|stop  turn it on or off
reelay uninstall   remove it`);
  },
};

ensureHome();
try {
  if (!commands[command]) throw new Error(`Unknown command "${command}". Try: reelay help`);
  await commands[command]();
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
