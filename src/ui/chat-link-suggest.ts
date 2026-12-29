import {
  App,
  Editor,
  EditorPosition,
  EditorSuggest,
  EditorSuggestContext,
  EditorSuggestTriggerInfo,
  renderMatches,
} from 'obsidian';
import {
  CHAT_APP_NAMES,
  ChatMatch,
  ChatSessionService,
  chatLink,
  findChatQuery,
  formatAge,
  searchChats,
} from '../services/chat-session-service';

/**
 * Type the trigger (`@@` by default) in a note to pick a Claude or Codex chat
 * by name; choosing one writes a Markdown link that opens it in its app.
 */
export class ChatLinkSuggest extends EditorSuggest<ChatMatch> {
  constructor(app: App, private chats: ChatSessionService, private getTrigger: () => string) {
    super(app);
    this.setInstructions([
      { command: '↑↓', purpose: 'to navigate' },
      { command: '↵', purpose: 'to link the chat' },
      { command: 'esc', purpose: 'to dismiss' },
    ]);
  }

  onTrigger(cursor: EditorPosition, editor: Editor): EditorSuggestTriggerInfo | null {
    const found = findChatQuery(editor.getLine(cursor.line).slice(0, cursor.ch), this.getTrigger());
    return found && { start: { line: cursor.line, ch: found.start }, end: cursor, query: found.query };
  }

  async getSuggestions(context: EditorSuggestContext): Promise<ChatMatch[]> {
    return searchChats(await this.chats.list(), context.query);
  }

  renderSuggestion({ chat, matches }: ChatMatch, el: HTMLElement): void {
    el.addClass('mod-complex');
    const content = el.createDiv({ cls: 'suggestion-content' });
    renderMatches(content.createDiv({ cls: 'suggestion-title' }), chat.title, matches);
    const details = [CHAT_APP_NAMES[chat.app], chat.folder, formatAge(chat.updatedAt, Date.now()), chat.archived ? 'archived' : ''];
    content.createDiv({ cls: 'suggestion-note', text: details.filter(Boolean).join(' · ') });
  }

  selectSuggestion({ chat }: ChatMatch): void {
    if (!this.context) return;
    const { editor, start, end } = this.context;
    const link = chatLink(chat);
    editor.replaceRange(link, start, end);
    editor.setCursor({ line: start.line, ch: start.ch + link.length });
  }
}
