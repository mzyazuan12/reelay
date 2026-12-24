// The only file that knows about Instagram. It drives a normal Chrome window that you signed in to yourself.
//
// Reading: Instagram's page loads each chat with one request. We note that request, then repeat it to look for new
// messages, so there are no addresses or keys here to go stale.
// Writing: we type in the message box, like you would.
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { paths } from './config.js';
import { mediaFrom, readNode, reelCode, splitText } from './messages.js';

const ORIGIN = 'https://www.instagram.com';
const PICTURE = fileURLToPath(new URL('../assets/claude.jpg', import.meta.url));

export class SignedOut extends Error {
  constructor() {
    super('Instagram is signed out. Run "reelay setup" to sign in again.');
  }
}

/** Instagram asked us to slow down. Trying again quickly makes it worse, so callers must wait. */
export class SlowDown extends Error {
  constructor() {
    super('Instagram says there have been too many requests from this account.');
  }
}

/** Every object inside `value` that passes `test`. */
export function search(value, test, found = []) {
  if (!value || typeof value !== 'object') return found;
  if (!Array.isArray(value) && test(value)) found.push(value);
  for (const child of Object.values(value)) search(child, test, found);
  return found;
}

/** Some answers arrive as several JSON lines. */
export function parseLines(body) {
  return body.split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

const isChat = (value) => Boolean(value.thread_fbid && value.slide_messages?.edges);
const nodes = (chat) => chat.slide_messages.edges.map((edge) => edge.node).filter(Boolean);

export class Instagram {
  static async open({ visible = false, page: path = '/direct/inbox/' } = {}) {
    const context = await chromium.launchPersistentContext(paths.chrome, {
      channel: process.env.REELAY_CHROME ? undefined : 'chrome',
      executablePath: process.env.REELAY_CHROME || undefined,
      headless: false,
      viewport: null,
      args: ['--window-size=1000,800', ...(visible ? [] : ['--start-minimized'])],
    });
    const instagram = new Instagram(context, context.pages()[0] || (await context.newPage()));
    if (!visible) await instagram.minimize();
    if (path) await instagram.load(path);
    return instagram;
  }

  constructor(context, page) {
    this.context = context;
    this.page = page;
    this.chats = new Map(); // thread_fbid -> { chat, request }
    this.viewer = null;
    this.limited = false;
    this.ahead = 0; // how far Instagram's clock is ahead of this computer's
    page.on('response', (response) => this.notice(response).catch(() => {}));
  }

  /** Remember what the page itself loads. */
  async notice(response) {
    const url = new URL(response.url());
    if (url.origin !== ORIGIN) return;
    if (response.status() === 429) this.limited = true;
    if (!url.pathname.includes('graphql')) return;
    const request = response.request();
    const data = parseLines(await response.text());
    this.viewer ||= search(data, (value) => Boolean(value.viewer?.xdt_user?.username))[0]?.viewer.xdt_user.username;
    for (const chat of search(data, isChat)) this.chats.set(chat.thread_fbid, { chat, request: { body: request.postData(), headers: request.headers(), path: url.pathname } });
  }

  async load(path) {
    this.chats.clear();
    this.limited = false;
    const response = await this.page.goto(`${ORIGIN}${path}`, { waitUntil: 'domcontentloaded' });
    if (response?.status() === 429) throw new SlowDown();
  }

  /** Wait for the page to load something we need. */
  async until(ready, seconds = 30) {
    for (let waited = 0; waited < seconds * 4; waited++) {
      const value = ready();
      if (value) return value;
      if (this.limited) throw new SlowDown();
      await sleep(250);
    }
    const { pathname } = new URL(this.page.url());
    if (pathname.startsWith('/accounts/login') || !(await this.accountId())) throw new SignedOut();
    if (/challenge|checkpoint|suspended/.test(pathname)) throw new Error('Instagram wants you to confirm this account. Run "reelay setup" and follow what it asks in the window.');
    return null;
  }

  async close() {
    await this.context.close().catch(() => {});
  }

  async minimize() {
    try {
      const session = await this.context.newCDPSession(this.page);
      const { windowId } = await session.send('Browser.getWindowForTarget');
      await session.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
      await session.detach();
    } catch {}
  }

  /** The signed-in account's id, or null. */
  async accountId() {
    const cookies = await this.context.cookies(ORIGIN);
    const value = (name) => cookies.find((cookie) => cookie.name === name)?.value;
    return value('sessionid') ? value('ds_user_id') || null : null;
  }

  async username() {
    if (!new URL(this.page.url()).pathname.startsWith('/direct')) await this.load('/direct/inbox/');
    const chatViewer = () => [...this.chats.values()].find(({ chat }) => chat.viewer?.username)?.chat.viewer.username;
    return this.until(() => this.viewer || chatViewer());
  }

  /** Reload the inbox once and look for the pairing code. */
  async findPairing(code) {
    await this.load('/direct/inbox/');
    const find = () => {
      for (const { chat } of this.chats.values()) {
        const self = chat.viewer?.interop_messaging_user_fbid;
        const node = !chat.is_group && nodes(chat).find((entry) => entry.sender_fbid !== self && entry.text_body?.toLowerCase().includes(code));
        if (node) return { ownerId: node.sender_fbid, owner: node.sender?.user_dict?.username || chat.users?.[0]?.username || '', threadId: chat.thread_fbid, threadKey: chat.thread_key, at: Number(node.timestamp_ms) };
      }
      return null;
    };
    return this.until(find, 15);
  }

  /** Open one chat and keep it open. */
  async openChat({ threadId, threadKey }) {
    this.threadId = threadId;
    this.threadKey = threadKey;
    await this.load(`/direct/t/${threadKey}/`);
    if (!(await this.until(() => this.chats.get(threadId)))) throw new Error('Instagram didn’t load your chat.');
    this.fresh = true;
  }

  async refresh() {
    const { request } = this.chats.get(this.threadId);
    const keep = Object.fromEntries(Object.entries(request.headers).filter(([name]) => /^(x-|content-type$)/.test(name)));
    const { status, body, date } = await this.page.evaluate(
      async ({ path, headers, body }) => {
        const response = await fetch(path, { method: 'POST', credentials: 'include', headers, body });
        return { status: response.status, date: response.headers.get('date'), body: await response.text() };
      },
      { path: request.path, headers: keep, body: request.body },
    );
    if (status === 429) throw new SlowDown();
    if (Date.parse(date)) this.ahead = Date.parse(date) - Date.now();
    const chat = search(parseLines(body), isChat).find((entry) => entry.thread_fbid === this.threadId);
    if (chat) this.chats.set(this.threadId, { chat, request });
    return Boolean(chat);
  }

  /** The time by the clock that stamps messages, so "before my question" can be told from "after" it. */
  now() {
    return Date.now() + this.ahead;
  }

  /** Messages from the owner newer than `since`, oldest first. */
  async messages(ownerId, since) {
    if (this.fresh) this.fresh = false;
    else if (!(await this.refresh())) {
      await this.openChat(this); // the page's keys expired: load it again
      this.fresh = false;
    }
    return nodes(this.chats.get(this.threadId).chat)
      .map(readNode)
      .filter((message) => message.from === ownerId && message.at > since)
      .sort((a, b) => a.at - b.at);
  }

  /** Give the signed-in account Claude's picture. Leaves the chat, so open it again afterwards. */
  async setPicture(file = PICTURE) {
    await this.load('/accounts/edit/');
    const picker = this.page.locator('input[type="file"][accept*="image/jpeg"]').first();
    await picker.waitFor({ state: 'attached', timeout: 30_000 });
    const saved = this.page.waitForResponse((response) => /SetProfilePic/.test(response.request().headers()['x-fb-friendly-name'] || ''), { timeout: 60_000 });
    await picker.setInputFiles(file);
    const response = await saved; // sent once the upload has finished
    if (!response.ok() || parseLines(await response.text()).some((answer) => answer.errors)) throw new Error(`Instagram didn’t take the picture (HTTP ${response.status()})`);
  }

  /** Call the signed-in account by a nickname. Only people in the open chat see it. */
  async setNickname(account, name) {
    const button = (label) => this.page.getByRole('button', { name: label, exact: true });
    const details = this.page.locator('[aria-label="Conversation information"]').first();
    await details.click({ timeout: 20_000 });
    await button('Nicknames').click({ timeout: 20_000 });
    const dialog = this.page.getByRole('dialog');
    await dialog.getByText(account, { exact: true }).first().click({ timeout: 20_000 });
    const box = dialog.locator('input[name="nickname"]');
    if ((await box.inputValue({ timeout: 20_000 })) !== name) {
      await box.fill(name);
      await dialog.locator('[role="button"]:has(> div > [aria-label="Save"])').click({ timeout: 20_000 });
      await dialog.getByText(name, { exact: true }).first().waitFor({ timeout: 20_000 });
    }
    await dialog.locator('[role="button"]:has(> div > [aria-label="Close"])').click({ timeout: 20_000 });
    await details.click({ timeout: 20_000 });
  }

  async send(text) {
    const box = this.page.locator('[contenteditable="true"][role="textbox"]').last();
    // Instagram sometimes offers notifications in a pop-up that covers the chat.
    const popup = this.page.getByRole('button', { name: /^not now$/i });
    if (await popup.isVisible().catch(() => false)) await popup.click();
    for (const part of splitText(text)) {
      await box.click({ timeout: 20_000 });
      const lines = part.split('\n');
      for (const [index, line] of lines.entries()) {
        if (index) await this.page.keyboard.press('Shift+Enter');
        if (line) await this.page.keyboard.insertText(line);
      }
      await this.page.keyboard.press('Enter');
      for (let tries = 0; (await box.innerText()).trim(); tries++) {
        if (tries > 20) throw new Error('Instagram didn’t send my reply.');
        await sleep(250);
      }
      await sleep(800);
    }
  }

  /** Video and caption for a reel, by opening it in a second tab. */
  async reel(url) {
    const code = reelCode(url);
    if (!code) return null;
    const tab = await this.context.newPage();
    const loaded = [];
    tab.on('response', async (response) => {
      if (response.url().startsWith(ORIGIN) && response.url().includes('graphql')) loaded.push(...parseLines(await response.text().catch(() => '')));
    });
    try {
      const page = await tab.goto(`${ORIGIN}/reel/${code}/`, { waitUntil: 'domcontentloaded' });
      if (page?.status() === 429) throw new SlowDown();
      for (let tries = 0; tries < 20; tries++) {
        const embedded = await tab.locator('script[type="application/json"]').allTextContents().catch(() => []);
        const media = search([...loaded, ...embedded.flatMap(parseLines)], (value) => value.code === code && Boolean(value.video_versions?.length))[0];
        if (media) return mediaFrom(media);
        await sleep(500);
      }
      return null;
    } finally {
      await tab.close().catch(() => {});
    }
  }
}
