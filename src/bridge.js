// Decides what to do with each message. Knows nothing about Instagram, so it can be tested on its own.
import fs from 'node:fs';
import path from 'node:path';
import * as realClaude from './claude.js';
import { EFFORTS, loadConfig, log, MODELS, paths, saveConfig, saveState } from './config.js';
import { watchReel } from './media.js';
import { readCommand } from './messages.js';
import * as skills from './skills.js';

export const HELP = `Send me a reel and I'll watch it, find the skill and install it on your computer.

You can also just talk to me, or say:
skills: what I've installed
undo: remove the last one
new: start a fresh chat
settings: see or change the Claude model
usage: what I've used so far`;

export function change(key, value) {
  const allowed = key === 'model' ? MODELS : EFFORTS;
  if (!allowed.includes(value)) return `${key} can be ${allowed.join(', ')}.`;
  const config = { ...loadConfig(), [key]: value };
  saveConfig(config);
  return `Now using ${config.model}, ${config.effort} effort.${key === 'model' && value !== 'haiku' ? ' That uses more of your plan.' : ''}`;
}

export function describeUsage(usage) {
  if (!usage) return 'Nothing used yet.';
  const money = (usd) => (usd < 0.01 ? 'under 1¢' : usd < 1 ? `about ${Math.round(usd * 100)}¢` : `about $${usd.toFixed(2)}`);
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  return [
    `Since ${usage.since}: ${plural(usage.reels, 'reel')} and ${plural(usage.chats, 'chat message')}, ${money(usage.usd)} in total.`,
    usage.lastReel === null ? '' : `Last reel: ${money(usage.lastReel)}.`,
    'That’s Claude Code’s estimate at API prices. On a Claude plan you aren’t billed for it; it counts toward your limits.',
  ].filter(Boolean).join('\n');
}

const short = (text) => (text.length > 160 ? `${text.slice(0, 157).trim()}…` : text.replace(/\.$/, ''));
const list = (names) => names.map((name) => `/${name}`).join(', ');

export class Bridge {
  /** How to answer, in a chat. The on-screen version replaces these. */
  words = {
    confirm: ' Reply yes or no.',
    pick: 'Reply with the numbers you want, or "all".',
    undo: 'Say "undo" to remove it.',
    harder: 'Say "try harder" to have a stronger model look',
    resend: 'If you have the GitHub link, send me the reel again with the link as a message.',
  };

  /** With `checkOnly`, everything runs except the install itself. */
  constructor({ state, send, refresh, checkOnly = false, claude = realClaude, watch = watchReel, clone = skills.cloneRepo }) {
    Object.assign(this, { state, send, refresh, checkOnly, claude, watch, clone });
  }

  save() {
    saveState(this.state);
  }

  tally() {
    return (this.state.usage ||= { since: new Date().toISOString().slice(0, 10), usd: 0, reels: 0, chats: 0, lastReel: null });
  }

  /** Settings for one run of Claude, and a running total of what it used. */
  options(kind, extra = {}) {
    const { model, effort } = { ...loadConfig(), ...this.boost };
    const onUsage = (answer) => {
      const usage = this.tally();
      const usd = answer.total_cost_usd || 0;
      usage.usd += usd;
      if (kind === 'chat') usage.chats += 1;
      else usage.lastReel += usd;
      log('used', kind, model, effort, `$${usd.toFixed(4)}`, `turns=${answer.num_turns}`);
    };
    return { model, effort, onUsage, ...extra };
  }

  async handle(message) {
    if (message.reel) return this.reel(message);
    if (!message.text) return this.send("I can only open reels, video links and text so far.");
    const command = readCommand(message.text);
    const { pending } = this.state;
    if (command?.name === 'help') return this.send(HELP);
    if (command?.name === 'undo') return this.undo();
    if (command?.name === 'list') return this.list();
    if (command?.name === 'usage') return this.send(describeUsage(this.state.usage));
    if (command?.name === 'set') return this.send(change(command.key, command.value));
    if (command?.name === 'settings') {
      const { model, effort, install } = loadConfig();
      return this.send(`Model: ${model} (${MODELS.join(', ')})\nEffort: ${effort} (${EFFORTS.join(', ')})\nInstalls: ${install === 'auto' ? 'clean skills on their own, anything else asks' : 'always ask'}\n\nTo change one, say "model sonnet" or "effort medium". Haiku on low uses the least.`);
    }
    if (command?.name === 'harder' && this.state.lastReel) return this.harder();
    if (command?.name === 'new') {
      this.state.chatSession = null;
      return this.send('Fresh start. What’s up?');
    }
    if (pending?.type === 'install' && command?.name === 'yes') return this.install(pending.skills);
    if (pending && command?.name === 'no') {
      this.state.pending = null;
      return this.send('Okay, I left it alone.');
    }
    if (pending?.type === 'choose' && (command?.name === 'pick' || (command?.name === 'yes' && pending.options.length === 1))) return this.choose(command);
    return this.chat(message.text);
  }

  /** One more look at the last reel with a stronger model, without changing the settings. */
  async harder() {
    this.boost = { model: loadConfig().model === 'haiku' ? 'sonnet' : 'opus', effort: 'medium' };
    try {
      return await this.reel({ ...this.state.lastReel, id: `${this.state.lastReel.id}x` });
    } finally {
      this.boost = null;
    }
  }

  async reel(message) {
    this.state.lastReel = { id: message.id, reel: message.reel, text: message.text };
    const usage = this.tally();
    usage.reels += 1;
    usage.lastReel = 0;
    const folder = path.join(paths.jobs, message.id.replace(/\W/g, ''));
    const staged = path.join(paths.staged, message.id.replace(/\W/g, ''));
    fs.rmSync(folder, { recursive: true, force: true });
    this.state.pending = null;
    await this.send('On it. Watching the reel now 👀');
    try {
      const reel = await this.watch(message.reel, folder, this.refresh);
      log('watched', reel.url || 'reel', `sheets=${reel.sheets.length}`, `transcript=${reel.transcript.length}`);
      const found = await this.claude.identify(reel, message.text, this.options('find', { cwd: folder }));
      log('found', JSON.stringify({ kind: found.kind, title: found.title, repo: found.repo, skills: found.skills, confidence: found.confidence }));

      if (found.kind === 'technique' && found.draft?.body) {
        const skill = skills.stageDraft(found.draft, reel.url, staged);
        return await this.checkAndInstall([{ ...skill, source: reel.url }], found, 'No published skill for this, so I wrote one from what the reel teaches.');
      }
      if (found.kind !== 'skill') return await this.send([`${found.title}: ${found.summary}`, found.next || 'There’s no skill to install here.'].join('\n\n'));

      const source = skills.parseRepo(found.repo);
      if (!source) return await this.send(`${found.title}: ${found.summary}\n\nI couldn’t find where it’s published. ${this.words.resend}`);
      const clone = path.join(folder, 'repo');
      await this.clone(source, clone);
      const { skills: options, exact } = skills.findSkills(clone, source.folder, found.skills);
      if (!options.length) return await this.send(`${found.title} is at ${source.url}, but it isn’t a Claude skill, so there’s nothing I can install.`);
      const ready = options.slice(0, 30).map((skill) => ({ ...skills.stage(skill, staged), source: source.url }));
      if (exact) return await this.checkAndInstall(ready, found, `From ${source.owner}/${source.repo}.`);
      this.state.pending = { type: 'choose', options: ready, found, from: `From ${source.owner}/${source.repo}.` };
      return await this.send(
        `${found.title} (${source.owner}/${source.repo}) has ${options.length} skills:\n\n${ready.map((skill, index) => `${index + 1}. ${skill.name}`).join('\n')}${options.length > 30 ? '\n(first 30)' : ''}\n\n${this.words.pick}`,
      );
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  }

  async choose(command) {
    const { options, found, from } = this.state.pending;
    const chosen = command.all || command.name === 'yes' ? options : options.filter((_, index) => command.numbers.includes(index + 1));
    if (!chosen.length) return this.send(`Pick a number from 1 to ${options.length}, or say "no".`);
    this.state.pending = null;
    await this.send(`Checking ${chosen.length === 1 ? chosen[0].name : `${chosen.length} skills`}…`);
    return this.checkAndInstall(chosen, { ...found, confidence: 'high' }, from);
  }

  /** Install straight away only if every check is clean. Otherwise say why and wait for a yes. */
  async checkAndInstall(chosen, found, intro) {
    const config = loadConfig();
    const reasons = [];
    const does = [];
    for (const skill of chosen) {
      const label = chosen.length > 1 ? `${skill.name}: ` : '';
      const plain = skills.inspect(skill.staged);
      const verdict = await this.claude.review(skill.staged, found, this.options('check'));
      log('checked', skill.name, JSON.stringify({ plain, safe: verdict.safe, concerns: verdict.concerns }));
      does.push(label + verdict.does);
      reasons.push(...plain.map((reason) => label + reason));
      if (!verdict.safe) reasons.push(...(verdict.concerns.length ? verdict.concerns : ['it didn’t pass my safety check']).map((reason) => `⚠️ ${label}${reason}`));
      if (skills.exists(skill.name)) reasons.push(`you already have a /${skill.name}, and this would replace it`);
    }
    this.unsure = found.confidence !== 'high';
    if (this.unsure) reasons.push(`I’m not certain this is the one in the reel (${short(found.evidence)}). ${this.words.harder}`);
    const about = `${found.title}: ${chosen.length > 5 ? found.summary : does.join('\n')}\n${intro}`;
    const automatic = config.install === 'auto' && !reasons.length;
    if (this.checkOnly) {
      const names = list(chosen.map((skill) => skill.name));
      return this.send(`${about}\n\nCheck only, nothing was installed. ${automatic ? `It passed, so Reelay would install ${names} by itself.` : `Reelay would ask before installing ${names}:\n${(reasons.length ? reasons : ['you chose to always be asked']).map((reason) => `• ${reason}`).join('\n')}`}`);
    }
    if (automatic) return this.install(chosen, about);
    this.state.pending = { type: 'install', skills: chosen };
    return this.send(`${about}\n\n${reasons.length ? `Before I install it:\n${reasons.map((reason) => `• ${reason}`).join('\n')}\n\n` : ''}Install ${list(chosen.map((skill) => skill.name))}?${this.words.confirm}`);
  }

  async install(chosen, about = '') {
    const batch = Date.now();
    for (const skill of chosen) {
      this.state.installs.push({ ...skills.install(skill), batch });
      this.save();
    }
    this.state.pending = null;
    log('installed', chosen.map((skill) => skill.name).join(', '));
    return this.send(`${about ? `${about}\n\n` : ''}Installed ✅ Use ${list(chosen.map((skill) => skill.name))} in Claude Code on your computer. ${this.words.undo}`);
  }

  async undo() {
    const batch = this.state.installs.at(-1)?.batch;
    if (!batch) return this.send('There’s nothing to undo.');
    const records = this.state.installs.filter((record) => record.batch === batch);
    records.reverse().forEach(skills.undo);
    this.state.installs = this.state.installs.filter((record) => record.batch !== batch);
    return this.send(`Removed ${list(records.map((record) => record.name))}.${records.some((record) => record.backup) ? ' Your earlier version is back.' : ''}`);
  }

  async list() {
    const names = [...new Set(this.state.installs.map((record) => record.name))];
    return this.send(names.length ? `Installed from reels: ${list(names)}` : 'Nothing installed yet. Send me a reel!');
  }

  async chat(text) {
    const options = this.options('chat', { cwd: paths.workspace });
    const answer = await this.claude.chat(text, this.state.chatSession, options).catch((error) => {
      if (!this.state.chatSession || !/no conversation found/i.test(error.message)) throw error;
      return this.claude.chat(text, null, options);
    });
    this.state.chatSession = answer.session;
    return this.send(answer.text);
  }
}
