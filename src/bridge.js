// Decides what to do with each message. Knows nothing about Instagram, so it can be tested on its own.
import fs from 'node:fs';
import path from 'node:path';
import * as realClaude from './claude.js';
import { changeHistory, EFFORTS, loadConfig, loadHistory, log, MODELS, paths, saveConfig, saveState } from './config.js';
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

  /** With `checkOnly`, everything runs except the install itself. `now` is the clock that stamps the messages. */
  constructor({ state, send, refresh, now = Date.now, checkOnly = false, claude = realClaude, watch = watchReel, clone = skills.cloneRepo }) {
    Object.assign(this, { state, send, refresh, now, checkOnly, claude, watch, clone });
  }

  save() {
    saveState(this.state);
  }

  tally(change) {
    changeHistory((history) => change((history.usage ||= { since: new Date().toISOString().slice(0, 10), usd: 0, reels: 0, chats: 0, lastReel: null })));
  }

  /** Settings for one run of Claude, and a running total of what it used. */
  options(kind, extra = {}) {
    const { model, effort } = { ...loadConfig(), ...this.boost };
    const onUsage = (answer) => {
      const usd = answer.total_cost_usd || 0;
      this.tally((usage) => {
        usage.usd += usd;
        if (kind === 'chat') usage.chats += answer.is_error ? 0 : 1;
        else usage.lastReel += usd;
      });
      log('used', kind, model, effort, `$${usd.toFixed(4)}`, `turns=${answer.num_turns}`);
    };
    return { model, effort, onUsage, ...extra };
  }

  /** Do what a message asks, then put the next question, if one was waiting its turn. */
  async handle(message) {
    await this.plan(message).run();
    const [next, ...rest] = this.state.waiting;
    if (this.state.pending || !next) return;
    this.state.waiting = rest;
    await this.ask(next);
  }

  /** Whether this message needs Claude while the plan's limit is used up. */
  mustWait(message) {
    const { limit } = this.state;
    if (!limit || limit.retryAt <= Date.now()) return false;
    const { model } = this.plan(message);
    return Boolean(model) && (!limit.model || limit.model === model);
  }

  /** What a message leads to: something to run, and the Claude model that takes, if any. */
  plan(message) {
    const { model, effort, install } = loadConfig();
    const say = (text) => ({ run: () => this.send(text) });
    if (message.reel) return { model, run: () => this.reel(message) };
    if (!message.text) return say('I can only open reels, video links and text so far.');
    const command = readCommand(message.text);
    const { pending } = this.state;
    if (command?.name === 'help') return say(HELP);
    if (command?.name === 'undo') return { run: () => this.undo() };
    if (command?.name === 'list') return { run: () => this.list() };
    if (command?.name === 'usage') return { run: () => this.send(describeUsage(loadHistory().usage)) };
    if (command?.name === 'set') return { run: () => this.send(change(command.key, command.value)) };
    if (command?.name === 'settings') {
      return say(`Model: ${model} (${MODELS.join(', ')})\nEffort: ${effort} (${EFFORTS.join(', ')})\nInstalls: ${install === 'auto' ? 'clean skills on their own, anything else asks' : 'always ask'}\n\nTo change one, say "model sonnet" or "effort medium". Haiku on low uses the least.`);
    }
    if (command?.name === 'harder' && (pending?.unsure || this.state.lastReel)) return { model: this.stronger().model, run: () => this.harder() };
    if (command?.name === 'new') {
      return {
        run: () => {
          this.state.chatSession = null;
          return this.send('Fresh start. What’s up?');
        },
      };
    }
    const picks = pending?.type === 'choose' && (command?.name === 'pick' || (command?.name === 'yes' && pending.options.length === 1));
    if (pending && (picks || ['yes', 'no'].includes(command?.name))) {
      // Sent before the question was: it was about something else, so it can't be the answer.
      if (message.at <= pending.askedAt) return say(`I hadn’t asked this yet when you sent “${message.text}”, so I didn’t count it. ${pending.question}`);
      if (command.name === 'no') {
        return {
          run: () => {
            this.state.pending = null;
            return this.send('Okay, I left it alone.');
          },
        };
      }
      if (picks) return { model, run: () => this.choose(command) };
      if (pending.type === 'install') return { run: () => this.confirm() };
    }
    return { model, run: () => this.chat(message.text) };
  }

  /**
   * Ask the person something. Only one question is open at a time, so a "yes" can only mean the one they last saw.
   * `pending.question` is its last line, for repeating it.
   */
  async ask(pending) {
    const open = this.state.pending;
    if (open) {
      this.state.waiting = [...this.state.waiting, pending];
      return this.send(`${pending.found.title}: I have a question about this one too, and I’ll ask it next. First: ${open.question}`);
    }
    this.state.pending = pending;
    try {
      await this.send(pending.text);
    } catch (error) {
      this.state.pending = null; // they never saw it, so nothing they say can be the answer
      throw error;
    }
    this.state.pending = { ...pending, askedAt: this.now() };
  }

  /** Close the open question while acting on the answer, and reopen it if that fails. */
  async settle(act) {
    const { pending } = this.state;
    this.state.pending = null;
    try {
      return await act(pending);
    } catch (error) {
      this.state.pending ||= pending;
      throw error;
    }
  }

  stronger() {
    return { model: loadConfig().model === 'haiku' ? 'sonnet' : 'opus', effort: 'medium' };
  }

  /** One more look with a stronger model, without changing the settings: at the reel being asked about, or else the last one. */
  async harder() {
    this.boost = this.stronger();
    const again = ({ id, reel, text }) => this.reel({ id: `${id}x`, reel, text });
    try {
      return await (this.state.pending?.unsure ? this.settle((pending) => again(pending.reel)) : again(this.state.lastReel));
    } finally {
      this.boost = null;
    }
  }

  async reel(message) {
    const about = { id: message.id, reel: message.reel, text: message.text };
    this.state.lastReel = about;
    this.tally((usage) => {
      usage.reels += message.again ? 0 : 1;
      usage.lastReel = 0;
    });
    const folder = path.join(paths.jobs, message.id.replace(/\W/g, ''));
    const staged = path.join(paths.staged, message.id.replace(/\W/g, ''));
    fs.rmSync(folder, { recursive: true, force: true });
    await this.send(message.again ? 'Back to the reel I kept for you 👀' : 'On it. Watching the reel now 👀');
    try {
      const reel = await this.watch(message.reel, folder, this.refresh);
      log('watched', reel.url || 'reel', `sheets=${reel.sheets.length}`, `transcript=${reel.transcript.length}`);
      const found = await this.claude.identify(reel, message.text, this.options('find', { cwd: folder }));
      log('found', JSON.stringify({ kind: found.kind, title: found.title, repo: found.repo, skills: found.skills, confidence: found.confidence }));

      if (found.kind === 'technique' && found.draft?.body) {
        const skill = skills.stageDraft(found.draft, reel.url, staged);
        return await this.checkAndInstall([{ ...skill, source: reel.url }], { found, reel: about, intro: 'No published skill for this, so I wrote one from what the reel teaches.' });
      }
      if (found.kind !== 'skill') return await this.send([`${found.title}: ${found.summary}`, found.next || 'There’s no skill to install here.'].join('\n\n'));

      const source = skills.parseRepo(found.repo);
      if (!source) return await this.send(`${found.title}: ${found.summary}\n\nI couldn’t find where it’s published. ${this.words.resend}`);
      const clone = path.join(folder, 'repo');
      await this.clone(source, clone);
      const { skills: options, exact, doubt } = skills.findSkills(clone, source.folder, found.skills);
      if (!options.length) return await this.send(`${found.title} is at ${source.url}, but it isn’t a Claude skill, so there’s nothing I can install.`);
      const ready = options.slice(0, 30).map((skill) => ({ ...skills.stage(skill, staged), source: source.url }));
      const context = { found, reel: about, intro: `From ${source.owner}/${source.repo}.` };
      if (exact) return await this.checkAndInstall(ready, { ...context, doubt });
      this.unchecked = this.checkOnly;
      return await this.ask({
        ...context,
        type: 'choose',
        options: ready,
        question: `Which ${found.title} skills do you want? ${this.words.pick}`,
        text: `${found.title} (${source.owner}/${source.repo}) has ${options.length} skills${doubt ? `, and I can’t tell which one it is: ${doubt}` : ''}:\n\n${ready.map((skill, index) => `${index + 1}. ${skill.name}`).join('\n')}${options.length > 30 ? '\n(first 30)' : ''}\n\n${this.words.pick}`,
      });
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  }

  async choose(command) {
    const { options } = this.state.pending;
    const chosen = command.all || command.name === 'yes' ? options : options.filter((_, index) => command.numbers.includes(index + 1));
    if (!chosen.length) return this.send(`Pick a number from 1 to ${options.length}, or say "no".`);
    return this.settle(async ({ found, reel, intro }) => {
      await this.send(`Checking ${chosen.length === 1 ? chosen[0].name : `${chosen.length} skills`}…`);
      await this.checkAndInstall(chosen, { found: { ...found, confidence: 'high' }, reel, intro });
    });
  }

  /** Install straight away only if every check is clean. Otherwise say why and wait for a yes. */
  async checkAndInstall(chosen, { found, reel, intro, doubt = '' }) {
    const config = loadConfig();
    const reasons = doubt ? [doubt] : [];
    const does = [];
    const replaces = chosen.map((skill) => skill.name).filter(skills.exists);
    for (const skill of chosen) {
      const label = chosen.length > 1 ? `${skill.name}: ` : '';
      const plain = skills.inspect(skill.staged);
      const verdict = await this.claude.review(skill.staged, found, this.options('check'));
      log('checked', skill.name, JSON.stringify({ plain, safe: verdict.safe, concerns: verdict.concerns }));
      does.push(label + verdict.does);
      reasons.push(...plain.map((reason) => label + reason));
      if (!verdict.safe) reasons.push(...(verdict.concerns.length ? verdict.concerns : ['it didn’t pass my safety check']).map((reason) => `⚠️ ${label}${reason}`));
      if (replaces.includes(skill.name)) reasons.push(`you already have a /${skill.name}, and this would replace it`);
    }
    this.unchecked = false;
    const unsure = found.confidence !== 'high';
    if (unsure) reasons.push(`I’m not certain this is the one in the reel (${short(found.evidence)}). ${this.words.harder}`);
    const about = `${found.title}: ${chosen.length > 5 ? found.summary : does.join('\n')}\n${intro}`;
    const automatic = config.install === 'auto' && !reasons.length;
    if (this.checkOnly) {
      const names = list(chosen.map((skill) => skill.name));
      return this.send(`${about}\n\nCheck only, nothing was installed. ${automatic ? `It passed, so Reelay would install ${names} by itself.` : `Reelay would ask before installing ${names}:\n${(reasons.length ? reasons : ['you chose to always be asked']).map((reason) => `• ${reason}`).join('\n')}`}`);
    }
    if (automatic) {
      this.place(chosen);
      return this.announce(chosen, about);
    }
    const question = `Install ${list(chosen.map((skill) => skill.name))}?${this.words.confirm}`;
    return this.ask({
      type: 'install',
      skills: chosen,
      found,
      reel,
      replaces,
      unsure,
      question,
      text: `${about}\n\n${reasons.length ? `Before I install it:\n${reasons.map((reason) => `• ${reason}`).join('\n')}\n\n` : ''}${question}`,
    });
  }

  /** They said yes. Make sure it still means what it did when they were asked. */
  async confirm() {
    const { pending } = this.state;
    const names = pending.skills.map((skill) => skill.name).filter(skills.exists);
    const added = names.filter((name) => !pending.replaces.includes(name));
    if (!added.length) {
      this.place(pending.skills);
      this.state.pending = null; // only now: if copying failed, the question stays open
      return this.announce(pending.skills);
    }
    this.state.pending = null;
    return this.ask({ ...pending, replaces: names, text: `Since I asked, ${list(added)} was installed from somewhere else, and this would replace it.\n\n${pending.question}` });
  }

  place(chosen) {
    const batch = Date.now();
    for (const skill of chosen) changeHistory((history) => history.installs.push({ ...skills.install(skill), batch }));
    log('installed', chosen.map((skill) => skill.name).join(', '));
  }

  announce(chosen, about = '') {
    return this.send(`${about ? `${about}\n\n` : ''}Installed ✅ Use ${list(chosen.map((skill) => skill.name))} in Claude Code on your computer. ${this.words.undo}`);
  }

  async undo() {
    const records = changeHistory((history) => {
      const batch = history.installs.at(-1)?.batch;
      const latest = history.installs.filter((record) => record.batch === batch).reverse();
      latest.forEach(skills.undo);
      history.installs = history.installs.filter((record) => record.batch !== batch);
      return latest;
    });
    if (!records.length) return this.send('There’s nothing to undo.');
    return this.send(`Removed ${list(records.map((record) => record.name))}.${records.some((record) => record.backup) ? ' Your earlier version is back.' : ''}`);
  }

  async list() {
    const names = [...new Set(loadHistory().installs.map((record) => record.name))];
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
