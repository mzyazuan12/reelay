// Decides what to do with each message. Knows nothing about Instagram, so it can be tested on its own.
import fs from 'node:fs';
import path from 'node:path';
import * as realClaude from './claude.js';
import { changeHistory, EFFORTS, loadConfig, loadHistory, log, MODELS, paths, saveConfig, saveState } from './config.js';
import { watchReel } from './media.js';
import { readCommand } from './messages.js';
import * as skills from './skills.js';

export const HELP = `Send me a reel and I’ll install the skill in it. You can also chat with me, or say: skills, undo, new, settings, usage.`;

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
  const percent = (window) => `${Math.round(window.utilization * 100)}%`;
  const { five_hour: hours, seven_day: week } = usage.limits || {};
  const plan = [hours && `${percent(hours)} of your 5-hour limit`, week && `${percent(week)} of your weekly one`].filter(Boolean).join(' and ');
  const last = usage.lastReel === null ? '' : ` Last reel: ${money(usage.lastReel)}.`;
  return `${plural(usage.reels, 'reel')} and ${plural(usage.chats, 'chat message')} since ${usage.since}: ${money(usage.usd)}.${last}\n${plan ? `All your Claude use so far: ${plan}.` : 'It counts toward your Claude limits.'} On a plan it isn’t a bill.`;
}

const short = (text) => (text.length > 90 ? `${text.slice(0, 87).trim()}…` : text.replace(/\.$/, ''));
const sentence = (text) => `${text[0].toUpperCase()}${text.slice(1)}`;
/** A few names in full, or the first ones and how many more. */
const list = (names, most = 4) => (names.length > most + 1 ? `${names.slice(0, most).map((name) => `/${name}`).join(', ')} and ${names.length - most} more` : names.map((name) => `/${name}`).join(', '));

const called = (some) => list(some.map((skill) => skill.name));
/** The skills worth installing, and the ones that are already here, file for file. */
const split = (all) => ({ chosen: all.filter((skill) => !skills.same(skill)), had: all.filter(skills.same) });

export class Bridge {
  /** During a long check, say how far it is this often. */
  updateEvery = 30_000;

  /** How to answer, in a chat. The on-screen version replaces these. */
  words = {
    confirm: ' Reply yes or no.',
    pick: 'Reply with numbers, or "all".',
    undo: 'Say "undo" to remove.',
    harder: 'Say "try harder" for a closer look.',
    resend: 'Got the GitHub link? Send the reel again with it.',
  };

  /** With `checkOnly`, everything runs except the install itself. `now` is the clock that stamps the messages. */
  constructor({ state, send, refresh, now = Date.now, checkOnly = false, claude = realClaude, watch = watchReel, clone = skills.cloneRepo }) {
    Object.assign(this, { state, send, refresh, now, checkOnly, claude, watch, clone });
  }

  save() {
    saveState(this.state);
  }

  /** A word on how it is going. Never worth failing over. */
  async update(text) {
    await this.send(text).catch((error) => log('could not send an update', error.message));
  }

  tally(change) {
    changeHistory((history) => change((history.usage ||= { since: new Date().toISOString().slice(0, 10), usd: 0, reels: 0, chats: 0, lastReel: null })));
  }

  /** Settings for one run of Claude, and a running total of what it used. */
  options(kind, extra = {}) {
    const { model, effort } = { ...loadConfig(), ...this.boost };
    const onUsage = (answer, limits) => {
      const usd = answer.total_cost_usd || 0;
      this.tally((usage) => {
        usage.usd += usd;
        if (limits) usage.limits = limits;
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
    while (!this.state.pending && this.state.waiting.length) {
      const [next, ...rest] = this.state.waiting;
      this.state.waiting = rest;
      // Another reel may have brought the same skill in the meantime.
      if (next.type === 'install' && !split(next.skills).chosen.length) await this.update(`${next.found.title}: you have ${called(next.skills)} now, so there’s nothing left to ask.`);
      else await this.ask(next);
    }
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
      return say(`Model ${model}, effort ${effort}, ${install === 'auto' ? 'clean skills install on their own' : 'always asks first'}.\nTo change: "model ${MODELS.join('/')}" or "effort ${EFFORTS.join('/')}".`);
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
      if (message.at <= pending.askedAt) return say(`You sent “${message.text}” before I asked, so I didn’t count it. ${pending.question}`);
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
      return this.send(`${pending.found.title} needs an answer too. I’ll ask next. First: ${open.question}`);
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
    await this.send(message.again ? 'Limit’s reset. Back to your reel 👀' : 'On it 👀');
    try {
      const reel = await this.watch(message.reel, folder, this.refresh);
      log('watched', reel.url || 'reel', `sheets=${reel.sheets.length}`, `transcript=${reel.transcript.length}`);
      await this.update('Watched it. Finding the skill…');
      const found = await this.claude.identify(reel, message.text, this.options('find', { cwd: folder }));
      log('found', JSON.stringify({ kind: found.kind, title: found.title, repo: found.repo, skills: found.skills, confidence: found.confidence }));

      if (found.kind === 'technique' && found.draft?.body) {
        const skill = skills.stageDraft(found.draft, reel.url, staged);
        return await this.checkAndInstall([{ ...skill, source: reel.url }], { found, reel: about, intro: 'Not published anywhere, so I wrote it from the reel.' });
      }
      if (found.kind !== 'skill') return await this.send(`${found.title}: ${found.summary}\n${found.next || 'No skill to install.'}`);

      const source = skills.parseRepo(found.repo);
      if (!source) return await this.send(`${found.title}: ${found.summary}\nI couldn’t find where it’s published. ${this.words.resend}`);
      const clone = path.join(folder, 'repo');
      await this.clone(source, clone);
      const { skills: options, exact, doubt } = skills.findSkills(clone, source.folder, found.skills);
      if (!options.length) return await this.send(`${found.title} isn’t a Claude skill, so there’s nothing to install: ${source.url}`);
      const ready = options.slice(0, 30).map((skill) => ({ ...skills.stage(skill, staged), source: source.url }));
      const context = { found, reel: about, intro: `From ${source.owner}/${source.repo}.` };
      if (exact) return await this.checkAndInstall(ready, { ...context, doubt });
      this.unchecked = this.checkOnly;
      return await this.ask({
        ...context,
        type: 'choose',
        options: ready,
        question: `Which ${found.title} skills? ${this.words.pick}`,
        text: `${found.title} has ${options.length} skills. Which do you want?${doubt ? ` (${sentence(doubt)}.)` : ''}\n${ready.map((skill, index) => `${index + 1}. ${skill.name}`).join('\n')}${options.length > 30 ? '\n(first 30)' : ''}\n${this.words.pick}`,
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
      await this.checkAndInstall(chosen, { found: { ...found, confidence: 'high' }, reel, intro });
    });
  }

  /** Install straight away only if every check is clean. Otherwise say why and wait for a yes. */
  async checkAndInstall(all, { found, reel, intro, doubt = '' }) {
    const { chosen, had } = split(all);
    if (!chosen.length) {
      this.unchecked = false;
      log('already installed', called(had));
      const unsure = doubt || found.confidence !== 'high' ? ` Not sure it’s the one in the reel. ${this.words.harder}` : '';
      return this.send(`You already have ${called(had)}, exactly the same. Nothing to install.${unsure}`);
    }
    if (had.length) intro = `${intro}\nYou already have ${called(had)}, so I’ll leave ${had.length > 1 ? 'those' : 'that'} alone.`;
    const names = chosen.map((skill) => skill.name);
    const replaces = names.filter(skills.exists);
    const flagged = new Map(); // reason -> names of the skills it is about
    const flag = (reason, name) => flagged.set(reason, [...(flagged.get(reason) || []), name]);
    const unsafe = [];
    let does = '';
    await this.update(`Found ${found.title}${chosen.length > 1 ? `, ${chosen.length} skills` : ''}. Checking ${chosen.length > 1 ? 'they’re' : 'it’s'} safe…`);
    let told = Date.now();
    for (const [index, skill] of chosen.entries()) {
      if (Date.now() - told >= this.updateEvery && index) {
        await this.update(`${index} of ${chosen.length} checked, ${unsafe.length ? 'something looks off' : 'all safe so far'}…`);
        told = Date.now();
      }
      const plain = skills.inspect(skill.staged);
      const verdict = await this.claude.review(skill.staged, found, this.options('check'), chosen.length);
      log('checked', skill.name, JSON.stringify({ plain, safe: verdict.safe, concerns: verdict.concerns }));
      does = verdict.does;
      for (const reason of plain) flag(reason, skill.name);
      if (!verdict.safe) unsafe.push(`${chosen.length > 1 ? `/${skill.name}: ` : ''}${short(verdict.concerns[0] || 'didn’t pass my safety check')}`);
      if (replaces.includes(skill.name)) flag('replaces one you already have', skill.name);
    }
    this.unchecked = false;
    const unsure = found.confidence !== 'high';
    const reasons = [
      ...unsafe.map((reason) => `⚠️ ${sentence(reason)}`),
      ...(doubt ? [`• ${sentence(doubt)}`] : []),
      ...[...flagged].map(([reason, about]) => `• ${sentence(reason)}${chosen.length > 1 ? `: ${about.length === chosen.length ? 'all of them' : list(about)}` : ''}`),
      ...(unsure ? [`• Not sure it’s the right one: ${short(found.evidence)}. ${this.words.harder}`] : []),
    ];
    const about = `${found.title}: ${chosen.length > 1 ? found.summary : does}\n${intro}`;
    const automatic = loadConfig().install === 'auto' && !reasons.length;
    if (this.checkOnly) {
      return this.send(`${about}\n${automatic ? `Safe. Reelay would install ${list(names)} by itself.` : `Reelay would ask before installing ${list(names)}:\n${reasons.join('\n') || '• You chose to always be asked'}`}\nCheck only, nothing was installed.`);
    }
    if (automatic) {
      this.place(chosen);
      return this.announce(chosen, about);
    }
    const question = `Install ${names.length > 3 ? `all ${names.length} from ${found.title}` : list(names)}?${this.words.confirm}`;
    return this.ask({
      type: 'install',
      skills: chosen,
      found,
      reel,
      replaces,
      unsure,
      question,
      text: [about, ...reasons, question].join('\n'),
    });
  }

  /** They said yes. Make sure it still means what it did when they were asked. */
  async confirm() {
    const { pending } = this.state;
    const { chosen } = split(pending.skills);
    const names = chosen.map((skill) => skill.name).filter(skills.exists);
    const added = names.filter((name) => !pending.replaces.includes(name));
    if (!added.length) {
      if (chosen.length) this.place(chosen);
      this.state.pending = null; // only now: if copying failed, the question stays open
      return chosen.length ? this.announce(chosen) : this.send(`You already have ${called(pending.skills)}, exactly the same. Nothing to install.`);
    }
    this.state.pending = null;
    return this.ask({ ...pending, replaces: names, text: `You’ve since installed another ${list(added)}. This would replace it.\n${pending.question}` });
  }

  place(chosen) {
    const batch = Date.now();
    for (const skill of chosen) changeHistory((history) => history.installs.push({ ...skills.install(skill), batch }));
    log('installed', chosen.map((skill) => skill.name).join(', '));
  }

  announce(chosen, about = '') {
    return this.send(`${about ? `${about}\n` : ''}Installed ✅ ${list(chosen.map((skill) => skill.name))}. ${this.words.undo}`);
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
    return this.send(names.length ? `From reels: ${list(names, names.length)}` : 'Nothing installed yet. Send me a reel!');
  }

  async chat(text) {
    const { model, effort } = loadConfig();
    const facts = `you are running as Claude ${model} on ${effort} effort. Reelay's use: ${describeUsage(loadHistory().usage)}`;
    const options = this.options('chat', { cwd: paths.workspace, facts });
    const answer = await this.claude.chat(text, this.state.chatSession, options).catch((error) => {
      if (!this.state.chatSession || !/no conversation found/i.test(error.message)) throw error;
      return this.claude.chat(text, null, options);
    });
    this.state.chatSession = answer.session;
    return this.send(answer.text);
  }
}
