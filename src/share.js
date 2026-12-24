// The share button's side of things: links arrive as small files in iCloud Drive, answers appear on the Mac's screen.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Bridge } from './bridge.js';
import { log } from './config.js';
import { findVideoLink } from './messages.js';
import { run } from './run.js';

export const INBOX = process.env.REELAY_INBOX || path.join(os.homedir(), 'Library/Mobile Documents/iCloud~is~workflow~my~workflows/Documents');

// Exactly what the button writes: "reelay-" and the time down to the millisecond. Some iPhones add AM or PM to the
// hour, and iCloud adds a number to a second copy. Anything else in the folder belongs to someone else.
const SHARED_FILE = /^reelay-(?:\d{17}|\d{9,10}\s?[ap]\.?m\.?\s?\d{7})(?: \d+)?(?:\.txt)?$/i;

/** Links shared since last time, oldest first. The caller removes each `file` once its link is safely saved. */
export function readShared(folder = INBOX) {
  let names;
  try {
    names = fs.readdirSync(folder);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw new Error('macOS is not letting Reelay open iCloud Drive. Allow it in System Settings > Privacy & Security > Files & Folders.');
  }
  const shared = [];
  for (const name of names.filter((entry) => SHARED_FILE.test(entry)).sort()) {
    const file = path.join(folder, name);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 100_000) continue;
    const url = findVideoLink(fs.readFileSync(file, 'utf8').slice(0, 4000));
    shared.push({ file, message: { id: name.replace(/\W/g, ''), at: Number(name.replace(/\D/g, '').slice(0, 15)), text: '', reel: url ? { url } : null } });
  }
  return shared;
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
    undo: 'To remove: reelay undo',
    harder: '"Try harder" takes a closer look.',
    resend: '',
  };

  constructor({ ui = screen, ...options }) {
    super({
      ...options,
      send: async (text) => {
        log('said', JSON.stringify(text));
        if (text !== this.state.pending?.text) await ui.notify(text); // questions get a window instead
      },
    });
    this.ui = ui;
  }

  /** Notifications pile up on a Mac, so only the start and the answer are shown. */
  async update() {}

  async handle(message) {
    if (!message.reel && !message.text) return this.send('That share had no reel or video link in it.');
    Object.assign(this.state, { pending: null, waiting: [] }); // a window from before a restart is gone
    await super.handle(message);
    while (this.state.pending) {
      this.save();
      await super.handle({ id: 'answer', text: await this.answer() });
    }
  }

  async answer() {
    const { pending } = this.state;
    if (pending.type === 'choose') {
      const numbers = await this.ui.pick(pending.text, pending.options.map((skill, index) => `${index + 1}. ${skill.name}`));
      return numbers.length ? numbers.join(' ') : 'no';
    }
    const buttons = ['Don’t install', ...(pending.unsure ? ['Try harder'] : []), 'Install'];
    return { Install: 'yes', 'Try harder': 'try harder' }[await this.ui.ask(pending.text, buttons)] || 'no';
  }
}
