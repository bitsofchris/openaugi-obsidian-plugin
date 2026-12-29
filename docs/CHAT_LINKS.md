---
name: Chat links (the @@ picker)
description: Type @@ in a note to link a Claude or Codex desktop chat by name; clicking the link opens the chat in its app.
---

# Chat links (the `@@` picker)

**When to use:** You want a note to point at the Claude or Codex chat where the
work happened, without hunting for a session ID.

**How to use it:** In any note, type `@@`. Your most recent chats are listed,
newest first. Keep typing to search their titles with Obsidian's own fuzzy
matching, then press Enter. A normal Markdown link is written:

```
[Garden plan](claude://claude.ai/epitaxy/local_<id>)
[Repair the shed](codex://threads/<id>)
```

Clicking it opens the chat in its desktop app. The first time, Obsidian asks
before opening another app; tick the box there to always allow it.

![Typing @@ in a note, picking a chat by name, and getting a link to it](images/chat-links.gif)

**Setting:** *Chat links → Chat picker trigger* changes what you type. Empty
turns the picker off.

## How it works

The picker reads the session lists the two apps already keep on this computer:

| App | Read from | Link |
|---|---|---|
| Claude | `claude-code-sessions/<account>/<org>/local_<id>.json` in the app's data folder | `claude://claude.ai/epitaxy/<id>` |
| Codex | `session_index.jsonl` in `$CODEX_HOME`, else `~/.codex` | `codex://threads/<id>` ([documented](https://developers.openai.com/codex/app/commands)) |

It only reads, and sends nothing anywhere. Only a chat's title, ID, folder
name, last activity and archived flag are used. Listings are reused for two
seconds, and a Claude record is parsed again only when its file changes.

- `src/services/chat-session-service.ts`: reading, searching, building links
- `src/ui/chat-link-suggest.ts`: the popup (Obsidian's `EditorSuggest`)

## Limits

- **Desktop only.** Phones have no session lists to read.
- **Links are local.** They open on the computer that holds the chat.
- **The Claude file format and link are not documented**, so an app update may
  change them. Records the plugin can't read are skipped.
- **A link keeps the title it was made with** if the chat is renamed later. It
  still opens the right chat.
- Terminal-only Claude Code sessions have no desktop record and aren't listed.
