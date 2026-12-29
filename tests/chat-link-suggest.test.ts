import { describe, expect, it, vi } from 'vitest';
import { ChatLinkSuggest } from '../src/ui/chat-link-suggest';
import { ChatSession, ChatSessionService } from '../src/services/chat-session-service';

const chats: ChatSession[] = [
  { app: 'claude', id: 'local_1', title: 'Garden plan', updatedAt: 1, archived: false, folder: '' },
  { app: 'codex', id: 'c-2', title: 'Repair the shed', updatedAt: 2, archived: false, folder: '' },
];

/** A one-line editor, enough for the suggester. */
function makeEditor(line: string) {
  const editor = {
    line,
    getLine: () => editor.line,
    replaceRange: (text: string, from: { ch: number }, to: { ch: number }) => {
      editor.line = editor.line.slice(0, from.ch) + text + editor.line.slice(to.ch);
    },
    setCursor: vi.fn(),
  };
  return editor;
}

function makeSuggest(trigger = '@@') {
  const service = { list: () => Promise.resolve(chats) } as unknown as ChatSessionService;
  return new ChatLinkSuggest({} as never, service, () => trigger);
}

describe('ChatLinkSuggest', () => {
  it('replaces what was typed with a link and leaves the text around it', async () => {
    const suggest = makeSuggest();
    const editor = makeEditor('see @@shed today');
    const info = suggest.onTrigger({ line: 0, ch: 10 }, editor as never);
    expect(info?.query).toBe('shed');

    const context = { ...info!, editor, file: null } as never;
    const found = await suggest.getSuggestions(context);
    expect(found.map(one => one.chat.id)).toEqual(['c-2']);

    suggest.context = context;
    suggest.selectSuggestion(found[0]);
    const link = '[Repair the shed](codex://threads/c-2)';
    expect(editor.line).toBe(`see ${link} today`);
    expect(editor.setCursor).toHaveBeenCalledWith({ line: 0, ch: 4 + link.length });
  });

  it('follows the trigger setting', () => {
    const editor = makeEditor('see @@');
    expect(makeSuggest('').onTrigger({ line: 0, ch: 6 }, editor as never)).toBeNull();
    expect(makeSuggest(';;').onTrigger({ line: 0, ch: 6 }, editor as never)).toBeNull();
  });
});
