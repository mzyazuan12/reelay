# Reelay

Send a reel to your Claude on Instagram. It watches the reel, finds the skill and installs it on your computer.

```
You      [shares a reel about a frontend design skill]
Claude   On it. Watching the reel now 👀
Claude   Anthropic frontend-design skill: guidance for building distinctive web pages.
         From anthropics/skills.
         Installed ✅ Use /frontend-design in Claude Code on your computer.
```

You can also just talk to it. It uses the Claude Code already signed in on your computer, with your own plan and limits.

## Set it up

You need a Mac with [Claude Code](https://claude.com/claude-code), [Google Chrome](https://google.com/chrome) and [Homebrew](https://brew.sh), plus a **spare Instagram account** for Claude.

```bash
git clone https://github.com/mzyazuan12/reelay && ./reelay/install.sh
```

Setup then walks you through three things:

1. Sign in to the spare account in the Chrome window that opens.
2. From your own Instagram, message that account the pairing code on screen. If it arrives as a request, accept it in that window.
3. Send it a reel.

Reelay starts by itself when you log in. The computer has to be awake to answer; messages sent while it sleeps are handled when it wakes. Its Chrome window stays minimized in the Dock.

## What you can send

| Message | What happens |
| --- | --- |
| A reel | Watches it and installs the skill |
| A reel with a comment, like "only the second one" | Uses your comment as a guide |
| A TikTok or YouTube Shorts link | Same as a reel |
| `undo` | Removes the last install and restores what it replaced |
| `skills` | Lists what it installed |
| `new` | Starts a fresh chat |
| `settings` | Shows the Claude model and effort. Change them with `model sonnet` or `effort medium` |
| `usage` | How much it has used |
| `try harder` | Looks at the last reel again with a stronger model |
| Anything else | A normal chat with Claude |

If no skill has been published but the reel teaches a technique, Claude writes a skill from it. For apps and MCP servers it sends you the link and installs nothing.

## What installs by itself

A skill is a set of instructions your Claude will follow, so a bad one can do harm. Reelay checks every skill twice: once with fixed rules, and once with a separate Claude that can only read files.

It installs without asking only when the skill is plain text, passes both checks and is clearly the one in the reel. It asks for a yes first when the skill contains scripts, can run commands, gives itself permissions, would replace one you have, or looks wrong in any way.

No check catches everything. To approve every install yourself:

```bash
reelay mode ask
```

## How much it uses

Reelay starts on the cheapest setting, Haiku on low effort. On three real videos it found the right skill or technique each time, for about half a cent per reel at API prices. Sonnet found the same ones for 6 to 7 cents. On a Claude plan you aren't billed for this; it counts toward your limits.

Your Claude Code settings don't affect the reel checks, and these settings don't affect Claude Code. When Reelay isn't sure about a reel it says so and asks, and `try harder` spends more on that one reel only.

## Before you use it

- **Instagram's terms don't allow automated use without permission.** Reelay reads and sends messages through a normal signed-in Chrome window, and Instagram could restrict or ban that account. Use a spare account, never your main one. If Instagram asks for a security check, Reelay stops and leaves it to you. If it says there are too many requests, Reelay waits 15 minutes.
- **Why not the official API?** It leaves shared reels blank when an app asks for messages, and live delivery needs a verified business.
- **Instagram can change its website** and break this. Everything that touches Instagram is in [`src/instagram.js`](src/instagram.js).
- **Only you can use it.** It ignores every account except the one you paired. Anyone who gets into your Instagram could message your Claude too.
- **Your sign-ins stay on your computer.** Instagram's lives in `~/.reelay/chrome`. Reelay runs the `claude` program and never touches your Claude login. Reel frames, captions and messages go to Claude to be read.
- **From chat, Claude can** search the web, use your skills and edit files in `~/.reelay/workspace`. It can't run commands.

## Commands

```
reelay status      see if everything is working
reelay try <link>  test a reel without Instagram
reelay mode ask    always ask before installing (or: auto)
reelay model haiku haiku (cheapest), sonnet or opus
reelay effort low  low (cheapest), medium or high
reelay usage       how much it has used
reelay start|stop  turn it on or off
reelay setup       sign in or pair again
reelay uninstall   remove it
```

If something goes wrong, look in `~/.reelay/reelay.log`.

Linux should work with Node 20, ffmpeg, git and Chrome, using `reelay run` to keep it going, but it hasn't been tested.

## Development

```bash
npm install && npm test
```

MIT licensed. Not affiliated with Anthropic or Meta.
