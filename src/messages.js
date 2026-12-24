// Turns Instagram's many message shapes into { id, from, at, text, reel }.

const REEL_PATH = /instagram\.com\/(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]{5,})/i;
const VIDEO_LINK = /https?:\/\/(?:[\w-]+\.)*(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be)\/[^\s<>"']+/i;

const reelUrl = (code) => `https://www.instagram.com/reel/${code}/`;

/** Shared links are sometimes wrapped in l.instagram.com/?u=... */
function unwrap(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'l.instagram.com') return parsed.searchParams.get('u') || url;
  } catch {}
  return url;
}

function fromMedia(media) {
  if (!media || typeof media !== 'object') return null;
  const source = media.video_versions?.length ? media : media.carousel_media?.find((item) => item.video_versions?.length) || media;
  const best = [...(source.video_versions || [])].sort((a, b) => (b.height || 0) - (a.height || 0))[0];
  if (!media.code && !best) return null;
  return {
    url: media.code ? reelUrl(media.code) : null,
    videoUrl: best?.url || null,
    caption: media.caption?.text || '',
    author: media.user?.username || '',
  };
}

function fromCard(card) {
  if (!card || typeof card !== 'object') return null;
  const target = unwrap(card.target_url || card.playable_url || '');
  const code = target.match(REEL_PATH)?.[1];
  if (!code && !card.playable_url) return null;
  return {
    url: code ? reelUrl(code) : null,
    videoUrl: card.playable_url || null,
    caption: [card.title_text, card.subtitle_text, card.caption_body_text].filter(Boolean).join('\n'),
    author: card.header_title_text || '',
  };
}

export function findVideoLink(text) {
  const match = text?.match(VIDEO_LINK)?.[0].replace(/[).,!?]+$/, '');
  return match || null;
}

export function readItem(item) {
  const text = (item.text || item.link?.text || item.clip?.text || '').trim();
  let reel =
    fromMedia(item.clip?.clip || item.clip) ||
    fromMedia(item.media_share) ||
    fromMedia(item.felix_share?.video) ||
    [item.xma_clip, item.xma_media_share, item.xma_reel_share, item.generic_xma].flat().map(fromCard).find(Boolean) ||
    fromMedia(item.media) ||
    null;
  let note = text;
  if (!reel) {
    const link = findVideoLink(text);
    if (link) {
      reel = { url: link, videoUrl: null, caption: '', author: '' };
      note = text.replace(link, '').trim();
    }
  }
  return { id: String(item.item_id), from: String(item.user_id), at: Number(item.timestamp), type: item.item_type, text: note, reel };
}

/** Instagram delivers "reel + comment" as two messages. Join them so the comment guides the reel. */
export function joinNotes(messages) {
  const joined = [];
  for (const message of messages) {
    const previous = joined.at(-1);
    const isNote = message.text && !message.reel && previous?.reel && !previous.text && message.at - previous.at < 20_000_000;
    if (isNote && !readCommand(message.text)) previous.text = message.text;
    else joined.push({ ...message });
  }
  return joined;
}

export function readCommand(text) {
  const clean = text.toLowerCase().replace(/[.!\s]+$/, '').trim();
  if (/^(yes|y|yep|yeah|ok|okay|sure|install|install it|go|do it)$/.test(clean)) return { name: 'yes' };
  if (/^(no|n|nope|cancel|skip|don'?t)$/.test(clean)) return { name: 'no' };
  if (clean === 'all') return { name: 'pick', all: true };
  if (/^\d+(?:[\s,]+\d+)*$/.test(clean)) return { name: 'pick', numbers: clean.split(/[\s,]+/).map(Number) };
  if (/^undo$/.test(clean)) return { name: 'undo' };
  if (/^(skills|list)$/.test(clean)) return { name: 'list' };
  if (/^(new|new chat|reset)$/.test(clean)) return { name: 'new' };
  if (/^(help|\?)$/.test(clean)) return { name: 'help' };
  if (/^(settings|usage)$/.test(clean)) return { name: clean };
  if (/^try harder$/.test(clean)) return { name: 'harder' };
  const setting = clean.match(/^(model|effort)[\s:=]+(\w+)$/);
  if (setting) return { name: 'set', key: setting[1], value: setting[2] };
  return null;
}

/** Split long replies at line or sentence breaks. */
export function splitText(text, limit = 900) {
  const parts = [];
  let rest = text.trim();
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    const cut = Math.max(window.lastIndexOf('\n'), window.lastIndexOf('. ') + 1);
    const at = cut > limit / 2 ? cut : window.lastIndexOf(' ') > limit / 2 ? window.lastIndexOf(' ') : limit;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}
