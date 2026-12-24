// The share button's side of things: links arrive as small files in iCloud Drive, answers appear on the Mac's screen.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Bridge } from './bridge.js';
import { log } from './config.js';
import { findVideoLink } from './messages.js';
import { run } from './run.js';

export const INBOX = process.env.REELAY_INBOX || path.join(os.homedir(), 'Library/Mobile Documents/iCloud~is~workflow~my~workflows/Documents');

/** Links shared since last time, oldest first. Each file is removed once read. */
export function takeShared(folder = INBOX) {
  let names;
  try {
    names = fs.readdirSync(folder);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw new Error('macOS is not letting Reelay open iCloud Drive. Allow it in System Settings > Privacy & Security > Files & Folders.');
  }
  const shared = [];
  for (const name of names.filter((entry) => /^reelay-\d+/.test(entry)).sort()) {
    const file = path.join(folder, name);
    if (!fs.lstatSync(file).isFile()) continue;
    const text = fs.readFileSync(file, 'utf8').slice(0, 4000);
    fs.unlinkSync(file);
    shared.push({ id: name.replace(/\W/g, ''), at: Number(name.match(/\d+/)[0].slice(0, 15)), text: '', url: findVideoLink(text) });
  }
  return shared.map(({ url, ...item }) => ({ ...item, reel: url ? { url } : null }));
}

const script = async (lines, args) => {
  const result = await run('osascript', [...lines.flatMap((line) => ['-e', line]), ...args], { timeout: 24 * 3600_000 });
  return result.stdout.trim();
};

export const screen = {
  notify: (text) => script(['on run argv', 'display notification (item 1 of argv) with title "Reelay"', 'end run'], [text]),

  /** Returns the button pressed, or '' if closed. */
  ask: (text, buttons) =>
    script(
      ['on run argv', 'set choices to items 2 thru -1 of argv', 'activate', 'return button returned of (display dialog (item 1 of argv) with title "Reelay" buttons choices default button (count of choices) giving up after 86000)', 'end run'],
      [text, ...buttons],
    ),

  /** Returns the numbers of the picked options. */
  pick: async (text, options) => {
    const answer = await script(
      ['on run argv', 'set choices to items 2 thru -1 of argv', 'activate', 'set picked to choose from list choices with title "Reelay" with prompt (item 1 of argv) OK button name "Continue" with multiple selections allowed', 'if picked is false then return ""', "set AppleScript's text item delimiters to linefeed", 'return picked as text', 'end run'],
      [text, ...options],
    );
    return answer.split('\n').map((line) => parseInt(line, 10)).filter(Boolean);
  },
};

/** The same bridge, but questions become windows with buttons instead of chat messages. */
export class ScreenBridge extends Bridge {
  words = {
    confirm: '',
    pick: 'Hold ⌘ to pick more than one.',
    undo: 'To remove it, run: reelay undo',
    harder: '"Try harder" has a stronger model look',
    resend: 'Share it again after finding its GitHub link.',
  };

  constructor({ ui = screen, ...options }) {
    super({
      ...options,
      send: async (text) => {
        this.last = text;
        log('said', JSON.stringify(text));
        if (!this.state.pending) await ui.notify(text);
      },
    });
    this.ui = ui;
  }

  async handle(message) {
    if (!message.reel && !message.text) return this.send('That share didn’t have a reel or video link in it.');
    await super.handle(message);
    if (this.checkOnly) this.state.pending = null;
    while (this.state.pending) {
      this.save();
      await super.handle({ id: 'answer', text: await this.answer() });
    }
  }

  async answer() {
    const { pending } = this.state;
    if (pending.type === 'choose') {
      const numbers = await this.ui.pick(this.last, pending.options.map((skill, index) => `${index + 1}. ${skill.name}`));
      return numbers.length ? numbers.join(' ') : 'no';
    }
    const buttons = ['Don’t install', ...(this.unsure ? ['Try harder'] : []), 'Install'];
    return { Install: 'yes', 'Try harder': 'try harder' }[await this.ui.ask(this.last, buttons)] || 'no';
  }
}
