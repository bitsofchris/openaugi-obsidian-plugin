import { Platform, prepareFuzzySearch, SearchMatches } from 'obsidian';

export type ChatApp = 'claude' | 'codex';

/** One chat in the Claude or Codex desktop app, as the picker shows it. */
export interface ChatSession {
  app: ChatApp;
  id: string;
  title: string;
  /** Last activity, in epoch milliseconds. */
  updatedAt: number;
  archived: boolean;
  /** Name of the folder the chat works in, or '' when the app doesn't say. */
  folder: string;
}

export interface ChatMatch {
  chat: ChatSession;
  matches: SearchMatches;
}

export const CHAT_APP_NAMES: Record<ChatApp, string> = { claude: 'Claude', codex: 'Codex' };

/** Longest text after the trigger that still counts as a search. */
const MAX_QUERY_LENGTH = 80;

/** How long a listing is reused, so fast typing doesn't re-scan the disk. */
const LIST_TTL_MS = 2000;

function asRecord(json: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === 'object' && value !== null ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Parse one of the Claude desktop app's `local_<id>.json` session records. */
export function parseClaudeSession(json: string): ChatSession | null {
  const record = asRecord(json);
  if (!record) return null;
  const { sessionId, title, lastActivityAt, createdAt, isArchived, cwd } = record;
  if (typeof sessionId !== 'string' || typeof title !== 'string' || !title.trim()) return null;

  const updatedAt = [lastActivityAt, createdAt].find((at): at is number => typeof at === 'number') ?? 0;
  const folder = typeof cwd === 'string' ? cwd.split(/[\\/]/).filter(Boolean).pop() ?? '' : '';
  return { app: 'claude', id: sessionId, title: title.trim(), updatedAt, archived: isArchived === true, folder };
}

/**
 * Parse Codex's `session_index.jsonl`. The file is appended to, so a renamed
 * thread has several lines; the newest one wins.
 */
export function parseCodexIndex(jsonl: string): ChatSession[] {
  const byId = new Map<string, ChatSession>();
  for (const line of jsonl.split('\n')) {
    const record = asRecord(line);
    if (!record) continue;
    const { id, thread_name: title, updated_at: updated } = record;
    if (typeof id !== 'string' || typeof title !== 'string' || !title.trim()) continue;

    const parsed = typeof updated === 'string' ? Date.parse(updated) : NaN;
    const updatedAt = Number.isNaN(parsed) ? 0 : parsed;
    const known = byId.get(id);
    if (known && known.updatedAt > updatedAt) continue;
    byId.set(id, { app: 'codex', id, title: title.trim(), updatedAt, archived: false, folder: '' });
  }
  return Array.from(byId.values());
}

/** The URL that opens a chat in its own desktop app. */
export function chatUrl(chat: ChatSession): string {
  const id = encodeURIComponent(chat.id);
  return chat.app === 'claude' ? `claude://claude.ai/epitaxy/${id}` : `codex://threads/${id}`;
}

/** A Markdown link to a chat, with its title as the text. */
export function chatLink(chat: ChatSession): string {
  const text = chat.title.replace(/\s+/g, ' ').replace(/[\\[\]]/g, '\\$&');
  return `[${text}](${chatUrl(chat)})`;
}

/**
 * Find a chat search being typed: the trigger, then the query up to the cursor.
 * The trigger must not follow a word character, so `a@@b` is left alone.
 * @param beforeCursor The current line up to the cursor
 */
export function findChatQuery(beforeCursor: string, trigger: string): { start: number; query: string } | null {
  if (!trigger) return null;
  const start = beforeCursor.lastIndexOf(trigger);
  if (start < 0 || /[\p{L}\p{N}_]/u.test(beforeCursor.charAt(start - 1))) return null;

  const query = beforeCursor.slice(start + trigger.length);
  if (query.length > MAX_QUERY_LENGTH || /^\s/.test(query)) return null;
  return { start, query };
}

/** Every chat, newest first, for an empty query; else the best title matches first. */
export function searchChats(chats: ChatSession[], query: string): ChatMatch[] {
  const newestFirst = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
  if (!query.trim()) return newestFirst.map(chat => ({ chat, matches: [] }));

  const match = prepareFuzzySearch(query.trim());
  const found: (ChatMatch & { score: number })[] = [];
  for (const chat of newestFirst) {
    const result = match(chat.title);
    if (result) found.push({ chat, matches: result.matches, score: result.score });
  }
  // The sort is stable, so equal scores stay newest first.
  return found.sort((a, b) => b.score - a.score);
}

/** How long ago a chat was active, e.g. `5m ago`; a date once over 30 days. */
export function formatAge(updatedAt: number, now: number): string {
  if (!updatedAt) return '';
  const minutes = Math.max(0, Math.floor((now - updatedAt) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days <= 30 ? `${days}d ago` : new Date(updatedAt).toISOString().slice(0, 10);
}

/** Where the two desktop apps keep their session lists. */
export interface ChatPaths {
  /** Holds `<account>/<org>/local_<id>.json` files. */
  claudeSessions: string;
  codexIndex: string;
}

async function defaultPaths(): Promise<ChatPaths> {
  const [os, path, { env }] = await Promise.all([
    import('node:os'),
    import('node:path'),
    import('node:process'),
  ]);
  const home = os.homedir();
  const appData = Platform.isMacOS
    ? path.join(home, 'Library', 'Application Support')
    : Platform.isWin
      ? env.APPDATA || path.join(home, 'AppData', 'Roaming')
      : env.XDG_CONFIG_HOME || path.join(home, '.config');
  return {
    claudeSessions: path.join(appData, 'Claude', 'claude-code-sessions'),
    codexIndex: path.join(env.CODEX_HOME || path.join(home, '.codex'), 'session_index.jsonl'),
  };
}

/**
 * Lists the chats on this computer by reading the session lists the Claude and
 * Codex desktop apps keep. Read-only, desktop only, no network. An app that is
 * not installed, or a record in a shape we don't know, just adds no chats.
 */
export class ChatSessionService {
  private claudeCache = new Map<string, { mtimeMs: number; chat: ChatSession | null }>();
  private listing: { at: number; chats: Promise<ChatSession[]> } | null = null;

  /** @param paths Overrides the apps' own locations (used by tests) */
  constructor(private paths?: ChatPaths) {}

  list(): Promise<ChatSession[]> {
    if (!Platform.isDesktop) return Promise.resolve([]);
    const now = Date.now();
    if (!this.listing || now - this.listing.at > LIST_TTL_MS) {
      this.listing = { at: now, chats: this.read() };
    }
    return this.listing.chats;
  }

  private async read(): Promise<ChatSession[]> {
    const paths = this.paths ?? await defaultPaths();
    const [claude, codex] = await Promise.all([
      this.readClaude(paths.claudeSessions).catch(() => []),
      this.readCodex(paths.codexIndex).catch(() => []),
    ]);
    return [...claude, ...codex];
  }

  private async readCodex(file: string): Promise<ChatSession[]> {
    const { promises: fs } = await import('node:fs');
    return parseCodexIndex(await fs.readFile(file, 'utf8'));
  }

  private async readClaude(root: string): Promise<ChatSession[]> {
    const [{ promises: fs }, path] = await Promise.all([import('node:fs'), import('node:path')]);
    const subfolders = async (dir: string): Promise<string[]> =>
      (await fs.readdir(dir, { withFileTypes: true }))
        .filter(entry => entry.isDirectory())
        .map(entry => path.join(dir, entry.name));

    const accounts = await subfolders(root);
    const orgs = (await Promise.all(accounts.map(subfolders))).flat();
    const files = (await Promise.all(orgs.map(async dir =>
      (await fs.readdir(dir))
        .filter(name => name.startsWith('local_') && name.endsWith('.json'))
        .map(name => path.join(dir, name))
    ))).flat();

    const chats = await Promise.all(files.map(async file => {
      try {
        const { mtimeMs } = await fs.stat(file);
        const cached = this.claudeCache.get(file);
        if (cached?.mtimeMs === mtimeMs) return cached.chat;
        const chat = parseClaudeSession(await fs.readFile(file, 'utf8'));
        this.claudeCache.set(file, { mtimeMs, chat });
        return chat;
      } catch {
        return null; // deleted or being rewritten while we read
      }
    }));
    return chats.filter((chat): chat is ChatSession => chat !== null);
  }
}
