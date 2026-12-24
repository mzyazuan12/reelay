// The only file that knows about Instagram. It drives a normal Chrome window that you signed in to yourself.
import { randomInt } from 'node:crypto';
import { chromium } from 'playwright-core';
import { paths } from './config.js';
import { readItem, splitText } from './messages.js';

const ORIGIN = 'https://www.instagram.com';
const WEB_APP_ID = '936619743392459';

export class SignedOut extends Error {
  constructor() {
    super('Instagram is signed out. Run "reelay setup" to sign in again.');
  }
}

export class Instagram {
  static async open({ visible = false } = {}) {
    const context = await chromium.launchPersistentContext(paths.chrome, {
      channel: process.env.REELAY_CHROME ? undefined : 'chrome',
      executablePath: process.env.REELAY_CHROME || undefined,
      headless: false,
      viewport: null,
      args: ['--window-size=1000,800', ...(visible ? [] : ['--start-minimized'])],
    });
    const page = context.pages()[0] || (await context.newPage());
    const instagram = new Instagram(context, page);
    if (!visible) await instagram.minimize();
    await page.goto(`${ORIGIN}/direct/inbox/`, { waitUntil: 'domcontentloaded' });
    return instagram;
  }

  constructor(context, page) {
    this.context = context;
    this.page = page;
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

  async api(path, form) {
    if (!(await this.accountId())) throw new SignedOut();
    if (!this.page.url().startsWith(`${ORIGIN}/`)) await this.page.goto(`${ORIGIN}/direct/inbox/`, { waitUntil: 'domcontentloaded' });
    const { status, body } = await this.page.evaluate(
      async ({ path, form, appId }) => {
        const csrf = document.cookie.match(/csrftoken=([^;]+)/)?.[1] || '';
        const response = await fetch(`/api/v1/${path}`, {
          method: form ? 'POST' : 'GET',
          credentials: 'include',
          headers: { 'X-IG-App-ID': appId, 'X-CSRFToken': csrf, 'X-Requested-With': 'XMLHttpRequest' },
          body: form ? new URLSearchParams({ ...form, _csrftoken: csrf }) : undefined,
        });
        return { status: response.status, body: await response.text() };
      },
      { path, form, appId: WEB_APP_ID },
    );
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      throw new Error(`Instagram gave an unexpected answer (HTTP ${status}) for ${path.split('?')[0]}`);
    }
    if (data.message === 'login_required') throw new SignedOut();
    if (/challenge|checkpoint/.test(`${data.message} ${data.error_type}`)) {
      throw new Error('Instagram wants you to confirm this account. Run "reelay setup" and follow what it asks in the window.');
    }
    if (status >= 400 || data.status === 'fail') throw new Error(`Instagram said no (HTTP ${status}): ${data.message || 'no reason given'}`);
    return data;
  }

  async username(id) {
    return (await this.api(`users/${id}/info/`)).user?.username || id;
  }

  /** Look for the pairing code in the inbox and in message requests. */
  async findPairing(code) {
    const self = await this.accountId();
    for (const folder of ['inbox', 'pending_inbox']) {
      const { inbox } = await this.api(`direct_v2/${folder}/?limit=20&thread_message_limit=10&persistentBadging=true`);
      for (const thread of inbox?.threads || []) {
        if (thread.is_group) continue;
        const item = thread.items?.find((entry) => String(entry.user_id) !== self && entry.text?.includes(code));
        if (!item) continue;
        if (folder === 'pending_inbox') await this.api(`direct_v2/threads/${thread.thread_id}/approve/`, {});
        const user = thread.users?.find((entry) => String(entry.pk ?? entry.id) === String(item.user_id));
        return { ownerId: String(item.user_id), owner: user?.username || '', threadId: String(thread.thread_id), at: Number(item.timestamp) };
      }
    }
    return null;
  }

  /** Messages from the owner newer than `since`, oldest first. */
  async messages(threadId, ownerId, since) {
    const { thread } = await this.api(`direct_v2/threads/${threadId}/?limit=20&visual_message_return_type=unseen`);
    return (thread?.items || [])
      .map(readItem)
      .filter((message) => message.from === ownerId && message.at > since)
      .sort((a, b) => a.at - b.at);
  }

  async send(threadId, text) {
    for (const part of splitText(text)) {
      const token = `${Date.now()}${randomInt(100000, 999999)}`;
      await this.api('direct_v2/threads/broadcast/text/', {
        action: 'send_item',
        thread_ids: JSON.stringify([threadId]),
        text: part,
        client_context: token,
        offline_threading_id: token,
      });
    }
  }

  /** Fresh video link and caption for a reel, using the signed-in window. */
  async reel(url) {
    const code = url?.match(/instagram\.com\/(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]+)/i)?.[1];
    if (!code) return null;
    const { items } = await this.api(`media/${mediaId(code)}/info/`);
    return items?.[0] ? readItem({ media_share: items[0] }).reel : null;
  }
}

/** A reel's short code is its numeric id in base 64. */
export function mediaId(code) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  return [...code.slice(0, 11)].reduce((id, letter) => id * 64n + BigInt(alphabet.indexOf(letter)), 0n).toString();
}
