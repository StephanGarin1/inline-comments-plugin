# inline-comments

Comment a precise passage of Claude's reply instead of mixing every remark into your next prompt.

You select a passage, write a comment on it, and the comment waits in a box above the prompt. It rides along with your next prompt, or you send it at once. Claude receives each comment next to the passage it is about, so a correction or a clarification stays attached to the sentence it concerns.

Works in the Claude desktop app (Mac, Windows) and in the terminal. Not on the phone app.

Instructions d'installation en français : [INSTALLER.md](INSTALLER.md).

## Install

In a terminal, at the prompt of a Claude Code session:

```
/plugin install inline-comments --marketplace StephanGarin1/inline-comments-plugin
```

Answer `y` to add the marketplace, then pick the user scope (the first one, Enter). The mod is active at once in that session, and in every session started after, the desktop app's included.

From a shell instead: `claude plugin install inline-comments --marketplace StephanGarin1/inline-comments-plugin`.

In the desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `StephanGarin1/inline-comments-plugin`, then **Add plugin** and pick **inline-comments**.

To check it loaded: in the desktop app, select a few words of a reply and right-click: **Comment** is in the menu.

To update it to a new version, in a terminal:

```
claude plugin marketplace update inline-comments
claude plugin update inline-comments@inline-comments
```

Then quit the desktop app and open it again (or start a new terminal session).

To remove the mod: `/plugin uninstall inline-comments`.

Install it once only: two copies draw two boxes and mark each passage twice.

## Use

1. In the desktop app, select a passage of a reply, right-click it and pick **Comment**.
2. A box opens above the prompt with the passage and a field of three lines. Click the field, type your comment, press Enter (Shift+Enter starts a new line).
3. The comment joins the list above the prompt, and the passage is marked in the reply.
4. Then either:
   - type your next prompt as usual: every pending comment is attached to it;
   - press **Send** on one comment, or **Send all** under the list, to send them now as a prompt of their own;
   - press **Edit** to change a comment's text, then Enter or **Save**;
   - press **Add a comment** to write another comment on the same passage;
   - press **Delete** to drop a comment, or **Cancel** to drop the one you are writing.

From the keyboard, or outside the desktop app: select a passage and type `/c your comment`.

### Without the right-click menu

- **Quote it in your prompt.** Copy the passage, then write your prompt as `> the passage` on its own line and your comment under it. Several quotes in one prompt make several comments. The prompt goes to Claude as you typed it, and the passage is marked in the reply.
- **Or type `/c`.** A **Comments** pane opens with the last reply cut into sentences: tap the one to comment, type your comment, press **Add**. `/c your comment` keeps the comment and asks only for the passage. The pane lists the pending comments with **Send** and **Delete**.

## Settings

Click the gear **⚙** at the top right of the comment box, or type `/comment-settings`. The settings pane opens; click the gear again to close it. A choice applies at once and is kept for your next sessions.

| Setting | Choices | Default |
| --- | --- | --- |
| Commented passage | **Code style**: bold italic on a shaded background. **Bold italic**: bold italic only, keeping links and code. Each one is previewed on a sample sentence. | Code style |
| Comments | **Above the prompt**, **In the reply** (under the commented paragraph), or **Both**. | Above the prompt |
| Language | **English** or **Français**: the mod's buttons and texts, and what it sends to Claude. | English |

The same three settings also exist as plugin options (`highlight`, `placement`, `language`, for example in `/config` in a terminal). They apply until a choice is made in the settings pane, which then wins.

## How it works

- Comments are kept for the session only. A new session starts with none.
- Claude reads pending comments as hidden context next to your prompt, never as part of what you typed. A comment sent with **Send** reaches Claude as your own message.
- Marking the passage changes only how the reply is drawn. The stored reply is unchanged.

## Limits

- The **Comment** entry exists only in the desktop app's right-click menu. The menu that appears on selection cannot be extended, on the desktop or on the phone.
- The mod works in the terminal and the desktop app only. The phone app, over Remote Control, draws nothing a mod draws: no box, no pane, no marking.
- `/c` leaves blank space in the transcript: the app adds its rows before the mod can hide them. Prefer the right-click.
- A passage that spans several blocks of a reply, or that the mod cannot find in the text, is not marked. Its comment is still sent.
- In `code` style the passage loses its links and inner formatting while it is marked.

## Install from a folder (development)

Only to work on the mod itself; anyone else installs it as above. Copy this folder to `~/.claude/mods/inline-comments`, add it to the `env` block of `~/.claude/settings.json` with the absolute path of your machine, then start a new session:

```json
"CLAUDE_CODE_PLUGIN_DIRS": "/home/<you>/.claude/mods/inline-comments",
"CLAUDE_CODE_PLUGIN_DIR_WATCH": "1"
```

On Windows the path reads `C:/Users/<you>/.claude/mods/inline-comments`. `CLAUDE_CODE_PLUGIN_DIR_WATCH` reloads the mod when its files change. To uninstall, remove both lines.

For one terminal session only: `claude --plugin-dir <folder>`.

In a terminal there is no right-click menu: select the passage in Claude Code's fullscreen mode, then type `/c your comment`.

## Feedback and contributions

Bug reports and ideas are welcome as issues. Pull requests can be proposed, but what goes into the mod is decided by its maintainer: see [CONTRIBUTING.md](CONTRIBUTING.md). This repository holds released versions only, one commit per version.

## License

MIT, see [LICENSE](LICENSE).
