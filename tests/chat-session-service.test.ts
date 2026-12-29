import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Platform } from './mocks/obsidian-module';
import {
  ChatSession,
  ChatSessionService,
  chatLink,
  chatUrl,
  findChatQuery,
  formatAge,
  parseClaudeSession,
  parseCodexIndex,
  searchChats,
} from '../src/services/chat-session-service';

const chat = (over: Partial<ChatSession> = {}): ChatSession => ({
  app: 'claude', id: 'local_1', title: 'Garden plan', updatedAt: 1000, archived: false, folder: '', ...over,
});

const claudeJson = (over: Record<string, unknown> = {}) => JSON.stringify({
  sessionId: 'local_1', title: 'Garden plan', lastActivityAt: 1000, cwd: '/home/me/garden', isArchived: false, ...over,
});

describe('parseClaudeSession', () => {
  it('reads the fields the picker shows', () => {
    expect(parseClaudeSession(claudeJson())).toEqual(chat({ folder: 'garden' }));
  });

  it('takes the folder name from a Windows path', () => {
    expect(parseClaudeSession(claudeJson({ cwd: 'C:\\code\\garden' }))?.folder).toBe('garden');
  });

  it('falls back to the creation time', () => {
    expect(parseClaudeSession(claudeJson({ lastActivityAt: undefined, createdAt: 7 }))?.updatedAt).toBe(7);
  });

  it('skips records with no title, no id, or a broken file', () => {
    expect(parseClaudeSession(claudeJson({ title: ' ' }))).toBeNull();
    expect(parseClaudeSession(claudeJson({ sessionId: undefined }))).toBeNull();
    expect(parseClaudeSession('{"sessionId":')).toBeNull();
    expect(parseClaudeSession('null')).toBeNull();
  });
});

describe('parseCodexIndex', () => {
  const line = (id: string, name: string, at: string) => JSON.stringify({ id, thread_name: name, updated_at: at });

  it('keeps the newest name of a renamed thread, and skips bad lines', () => {
    const chats = parseCodexIndex([
      line('a', 'Old name', '2026-01-01T00:00:00Z'),
      'not json',
      line('b', 'Other', '2026-01-02T00:00:00Z'),
      line('a', 'New name', '2026-01-03T00:00:00Z'),
      '',
    ].join('\n'));
    expect(chats.map(one => [one.id, one.title])).toEqual([['a', 'New name'], ['b', 'Other']]);
    expect(chats[0].updatedAt).toBe(Date.parse('2026-01-03T00:00:00Z'));
  });
});

describe('links', () => {
  it('opens each chat in its own app', () => {
    expect(chatUrl(chat({ id: 'local_ab-1' }))).toBe('claude://claude.ai/epitaxy/local_ab-1');
    expect(chatUrl(chat({ app: 'codex', id: '01a2-c1' }))).toBe('codex://threads/01a2-c1');
  });

  it('escapes brackets and line breaks in the title', () => {
    expect(chatLink(chat({ title: 'Fix [x]\nnow' }))).toBe('[Fix \\[x\\] now](claude://claude.ai/epitaxy/local_1)');
  });
});

describe('findChatQuery', () => {
  it('finds the query after the trigger, spaces included', () => {
    expect(findChatQuery('see @@', '@@')).toEqual({ start: 4, query: '' });
    expect(findChatQuery('see (@@garden pl', '@@')).toEqual({ start: 5, query: 'garden pl' });
  });

  it('stays out of the way otherwise', () => {
    expect(findChatQuery('see @garden', '@@')).toBeNull();
    expect(findChatQuery('me@@garden', '@@')).toBeNull();
    expect(findChatQuery('@@ garden', '@@')).toBeNull();
    expect(findChatQuery(`@@${'x'.repeat(81)}`, '@@')).toBeNull();
  });

  it('is off with an empty trigger', () => {
    expect(findChatQuery('see @@', '')).toBeNull();
  });
});

describe('searchChats', () => {
  const chats = [
    chat({ id: '1', title: 'Garden plan', updatedAt: 1 }),
    chat({ id: '2', title: 'Guitar and drums', updatedAt: 3 }),
    chat({ id: '3', title: 'Garden plan', updatedAt: 2 }),
  ];
  const ids = (query: string) => searchChats(chats, query).map(one => one.chat.id);

  it('lists the newest first before anything is typed', () => {
    expect(ids('')).toEqual(['2', '3', '1']);
  });

  it('puts the best match first, then the newest', () => {
    expect(ids('gard')).toEqual(['3', '1', '2']);
    expect(ids('zzz')).toEqual([]);
  });
});

describe('formatAge', () => {
  it('goes from minutes to a date', () => {
    const now = Date.parse('2026-03-01T00:00:00Z');
    const ago = (minutes: number) => formatAge(now - minutes * 60000, now);
    expect([ago(0), ago(5), ago(120), ago(60 * 48), ago(60 * 24 * 59)])
      .toEqual(['just now', '5m ago', '2h ago', '2d ago', '2026-01-01']);
    expect(formatAge(0, now)).toBe('');
  });
});

describe('ChatSessionService', () => {
  let dir: string;
  const paths = () => ({ claudeSessions: path.join(dir, 'claude'), codexIndex: path.join(dir, 'index.jsonl') });
  const sessionFile = () => path.join(dir, 'claude', 'account', 'org', 'local_1.json');

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-sessions-'));
  });
  afterEach(() => {
    Platform.isDesktop = true;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('lists both apps from disk', async () => {
    fs.mkdirSync(path.dirname(sessionFile()), { recursive: true });
    fs.writeFileSync(sessionFile(), claudeJson());
    fs.writeFileSync(path.join(path.dirname(sessionFile()), 'other.json'), claudeJson({ sessionId: 'no' }));
    fs.writeFileSync(paths().codexIndex, JSON.stringify({ id: 'c', thread_name: 'Codex one', updated_at: '2026-01-01T00:00:00Z' }));

    const chats = await new ChatSessionService(paths()).list();
    expect(chats.map(one => [one.app, one.title])).toEqual([['claude', 'Garden plan'], ['codex', 'Codex one']]);
  });

  it('returns nothing when neither app is there, or on mobile', async () => {
    expect(await new ChatSessionService(paths()).list()).toEqual([]);
    fs.writeFileSync(paths().codexIndex, JSON.stringify({ id: 'c', thread_name: 'Codex one' }));
    Platform.isDesktop = false;
    expect(await new ChatSessionService(paths()).list()).toEqual([]);
  });

  it('picks up a renamed chat on the next listing', async () => {
    fs.mkdirSync(path.dirname(sessionFile()), { recursive: true });
    fs.writeFileSync(sessionFile(), claudeJson());
    const service = new ChatSessionService(paths());
    await service.list();

    fs.writeFileSync(sessionFile(), claudeJson({ title: 'Renamed' }));
    fs.utimesSync(sessionFile(), new Date(), new Date(Date.now() + 5000));
    (service as unknown as { listing: null }).listing = null; // let the short reuse window lapse
    expect((await service.list())[0].title).toBe('Renamed');
  });
});
