// Fetch, check, install and undo skills. Nothing in a downloaded skill is ever run here.
import fs from 'node:fs';
import path from 'node:path';
import { paths, SKILLS_DIR } from './config.js';
import { run } from './run.js';

const MAX_FILES = 400;
const MAX_BYTES = 25 * 1024 * 1024;
const TEXT_ONLY = /\.(md|mdx|txt|json|ya?ml|csv|svg|png|jpe?g|gif|webp)$|(^|\/)(license|notice)[^/]*$/i;

export function parseRepo(url) {
  const match = String(url || '').match(/^https:\/\/github\.com\/([A-Za-z0-9][\w-]*)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([\w.-]+)(?:\/([^?#]*))?)?\/?(?:[?#].*)?$/);
  if (!match || /^\.+$/.test(match[2])) return null;
  const folder = (match[4] || '').replace(/\/?SKILL\.md$/i, '').replace(/\/$/, '');
  if (folder.split('/').includes('..')) return null;
  return { owner: match[1], repo: match[2], ref: match[3] || null, folder, url: `https://github.com/${match[1]}/${match[2]}` };
}

export function safeName(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-$/, '');
}

export function frontmatter(text) {
  const block = text.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  if (block === undefined) return null;
  const fields = {};
  let key = null;
  for (const line of block.split(/\r?\n/)) {
    const field = line.match(/^["']?([\w-]+)["']?\s*:\s*(.*)$/);
    if (field) fields[(key = field[1].toLowerCase())] = field[2].replace(/^[>|][+-]?$/, '').replace(/^(["'])(.*)\1$/, '$2');
    else if (key && /^\s+\S/.test(line)) fields[key] = `${fields[key]} ${line.trim()}`.trim();
  }
  return fields;
}

function walk(root) {
  const files = [];
  let bytes = 0;
  const visit = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) visit(full);
      else {
        const stat = fs.lstatSync(full);
        bytes += stat.size;
        files.push({ path: path.relative(root, full), link: !entry.isFile(), executable: Boolean(stat.mode & 0o111) });
      }
    }
  };
  visit(root);
  return { files, bytes };
}

export async function cloneRepo(source, folder) {
  const args = ['-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null', '-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', 'clone', '--quiet', '--depth', '1', '--single-branch', '--no-tags', '--no-recurse-submodules'];
  if (source.ref) args.push('--branch', source.ref);
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' };
  const result = await run('git', [...args, '--', `${source.url}.git`, folder], { env, timeout: 180_000 });
  if (result.code !== 0) throw new Error(`GitHub wouldn't let me download ${source.owner}/${source.repo}.`);
}

/** Every folder with a SKILL.md. */
function listSkills(root, base) {
  const found = walk(base)
    .files.filter((file) => path.basename(file.path) === 'SKILL.md' && !file.link)
    .map((file) => {
      const directory = path.dirname(path.join(base, file.path));
      const fields = frontmatter(fs.readFileSync(path.join(directory, 'SKILL.md'), 'utf8')) || {};
      const name = safeName(fields.name) || safeName(directory === root ? '' : path.basename(directory)) || 'skill';
      return { name, folderName: safeName(path.basename(directory)), description: fields.description || '', directory };
    });
  // Repos often ship the same skill several times, once per AI tool. Keep the shallowest copy.
  const unique = new Map();
  for (const skill of found.sort((a, b) => a.directory.split('/').length - b.directory.split('/').length)) if (!unique.has(skill.name)) unique.set(skill.name, skill);
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The skills the reel means, from the link's folder and the names in the reel.
 * `exact` is false when the person has to choose. `doubt` says what doesn't add up, and means "ask first".
 */
export function findSkills(root, folder = '', wanted = []) {
  let base = path.join(root, folder);
  const missing = !fs.existsSync(base);
  if (missing) base = root;
  else if (!fs.statSync(base).isDirectory()) base = path.dirname(base);
  const names = [...new Set(wanted.map(safeName).filter(Boolean))];
  const slashed = (values) => values.map((value) => `/${value}`).join(', ');
  const match = (skills) => {
    const pairs = names.map((name) => [name, skills.find((skill) => skill.name === name) || skills.find((skill) => skill.folderName === name)]);
    return { skills: [...new Set(pairs.map(([, skill]) => skill).filter(Boolean))], absent: pairs.filter(([, skill]) => !skill).map(([name]) => name) };
  };

  const here = listSkills(root, base);
  let named = match(here);
  let doubt = '';
  if (names.length && !named.skills.length && base !== root) {
    named = match(listSkills(root, root));
    if (named.skills.length) doubt = `the reel names ${slashed(named.skills.map((skill) => skill.name))}, but the link goes to ${here.length === 1 ? slashed([here[0].name]) : `the folder "${folder}"`}`;
  }
  if (named.skills.length) {
    if (named.absent.length) doubt = [doubt, `the reel also names ${slashed(named.absent)}, which isn’t there`].filter(Boolean).join(', and ');
    return { skills: named.skills, exact: true, doubt };
  }
  if (names.length) doubt = `the reel calls it ${slashed(names)}, but ${here.length === 1 ? `the only skill there is ${slashed([here[0].name])}` : 'nothing there has that name'}`;
  else if (missing) doubt = `the link’s folder isn’t there ("${folder}")`;
  return { skills: here, exact: here.length === 1, doubt };
}

/** Copy a skill out of the clone so that what gets checked is exactly what gets installed. */
export function stage(skill, folder) {
  const target = path.join(folder, skill.name);
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(skill.directory, target, { recursive: true, filter: (source) => path.basename(source) !== '.git' && !fs.lstatSync(source).isSymbolicLink() });
  return { name: skill.name, description: skill.description, staged: target };
}

export function stageDraft(draft, reelUrl, folder) {
  const name = safeName(draft.name) || 'reel-skill';
  const target = path.join(folder, name);
  fs.mkdirSync(target, { recursive: true });
  const description = draft.description.replace(/\s+/g, ' ').trim().slice(0, 1000);
  fs.writeFileSync(path.join(target, 'SKILL.md'), `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${draft.body.trim()}\n\n<!-- Written by Claude from ${reelUrl || 'a reel'} -->\n`);
  return { name, description, staged: target };
}

/** Plain checks that don't depend on Claude's opinion. Any reason here means "ask first". */
export function inspect(folder) {
  const { files, bytes } = walk(folder);
  if (files.length > MAX_FILES || bytes > MAX_BYTES) throw new Error(`that skill is too big (${files.length} files, ${Math.round(bytes / 1048576)} MB).`);
  const reasons = [];
  const code = files.filter((file) => file.executable || !TEXT_ONLY.test(file.path));
  if (code.length) reasons.push('has scripts');
  if (files.some((file) => file.link)) reasons.push('has unusual linked files');
  const main = fs.readFileSync(path.join(folder, 'SKILL.md'), 'utf8');
  const fields = frontmatter(main);
  if (!fields) reasons.push('has a missing or damaged description');
  if (fields && 'hooks' in fields) reasons.push('runs commands on its own (hooks)');
  if (fields && 'allowed-tools' in fields) reasons.push('gives itself permission to skip asking you');
  const markdown = files.filter((file) => /\.mdx?$/i.test(file.path)).map((file) => fs.readFileSync(path.join(folder, file.path), 'utf8')).join('\n');
  if (/(^|\s)!`[^`]+`|^\s*(`{3,}|~{3,})!/m.test(markdown)) reasons.push('runs commands as soon as it opens');
  if (/\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b/.test(markdown)) reasons.push('downloads and runs code');
  if (/[\u200B-\u200F\u202A-\u202E\u2060-\u2064]|[\u{E0000}-\u{E007F}]/u.test(markdown)) reasons.push('has invisible text');
  return reasons;
}

export const exists = (name) => fs.existsSync(path.join(SKILLS_DIR, name));

// Files that make no difference to what a skill does: its licence, and what a Mac or Python leaves behind.
const TRIVIAL = /(^|\/)(licen[cs]e|notice)(\.(md|txt))?$|(^|\/)(\.DS_Store|__pycache__\/.*)$/i;

/** Whether this skill is already installed, file for file. */
export function same(skill) {
  const target = path.join(SKILLS_DIR, skill.name);
  if (!fs.existsSync(target)) return false;
  const contents = (folder) => new Map(walk(folder).files.filter((file) => !TRIVIAL.test(file.path)).map((file) => [file.path, file]));
  const mine = contents(target);
  const theirs = contents(skill.staged);
  if (mine.size !== theirs.size) return false;
  return [...theirs].every(([name, file]) => {
    const other = mine.get(name);
    if (!other || other.link || file.link || other.executable !== file.executable) return false;
    return fs.readFileSync(path.join(target, name)).equals(fs.readFileSync(path.join(skill.staged, name)));
  });
}

export function install(skill) {
  const target = path.join(SKILLS_DIR, skill.name);
  let backup = null;
  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  if (fs.existsSync(target)) {
    backup = path.join(paths.backups, `${Date.now()}-${skill.name}`);
    fs.cpSync(target, backup, { recursive: true });
    fs.rmSync(target, { recursive: true, force: true });
  }
  fs.cpSync(skill.staged, target, { recursive: true });
  return { name: skill.name, target, backup, source: skill.source || '', at: new Date().toISOString() };
}

/** Removed skills go to backups rather than being deleted. */
export function undo(record) {
  if (fs.existsSync(record.target)) {
    fs.cpSync(record.target, path.join(paths.backups, `${Date.now()}-removed-${record.name}`), { recursive: true });
    fs.rmSync(record.target, { recursive: true, force: true });
  }
  if (record.backup) fs.cpSync(record.backup, record.target, { recursive: true });
}
