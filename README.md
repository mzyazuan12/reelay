<div align="center">

<img src="docs/logo.svg" alt="Reelay logo: a triangle pointing down onto a bar" width="180">

# Reelay

**Send a reel. Get the skill.**

Send Claude a reel on Instagram, like you would to a friend. It watches the video,<br />
finds the real skill, checks it, and installs it on your Mac.

[![Tests](https://img.shields.io/github/actions/workflow/status/mzyazuan12/reelay/test.yml?style=flat-square&label=tests)](https://github.com/mzyazuan12/reelay/actions/workflows/test.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-f4c430?style=flat-square)](LICENSE)
[![Runs on macOS](https://img.shields.io/badge/runs%20on-macOS-8b949e?style=flat-square&logo=apple)](#get-started)
[![Needs Claude Code](https://img.shields.io/badge/needs-Claude%20Code-D97757?style=flat-square)](https://claude.com/claude-code)

<a href="#get-started"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-D97757?style=for-the-badge" height="40"></a> <a href="docs/setup.mp4"><img alt="Watch the video" src="https://img.shields.io/badge/Watch%20the%20video-30363D?style=for-the-badge" height="40"></a>

<br />

<a href="docs/setup.mp4"><img src="docs/setup.webp" alt="A reel is shared to Claude on Instagram. Claude replies as it watches the reel, checks the skill and installs it on the Mac" width="1000" /></a>

<sub>The start of the 45-second video. Claude answers in the chat while it works.</sub>

</div>

## What Reelay does

You save a reel about a Claude skill and never get round to installing it. With Reelay you share the reel to Claude instead. It reads the picture and the speech, finds where the skill is published, checks that it's safe, and puts it in Claude Code on your Mac. If anything looks off, it asks you first.

It uses the Claude Code already signed in on your Mac, with your own plan and limits.

## Get started

There are two ways to send reels. The Instagram chat is the one in the video.

| | Chat in Instagram | Share button |
|---|---|---|
| **Send a reel** | Share, tap Claude, send | Share, Share to…, Send to Claude |
| **You get the answer** | In the chat, on your phone | On your Mac |
| **You need** | A spare Instagram account and Google Chrome | An iPhone on the same Apple Account |
| **Risk** | **Instagram could restrict or ban the spare account** | None to your Instagram account |

Both need a Mac with [Claude Code](https://claude.com/claude-code) (signed in) and [Homebrew](https://brew.sh). You can switch at any time by running the other setup.

### Set up the Instagram chat

> [!WARNING]
> Instagram's terms don't allow automated use without permission. Use a spare account, never your main one. This mode is new and has been tested on one real account.

**1. Run one command**

```bash
git clone https://github.com/mzyazuan12/reelay && ./reelay/install.sh instagram
```

It installs the tools it needs and checks that everything is ready. If a line shows ✗, it tells you how to fix it.

**2. Sign in with a spare account**

A Chrome window opens. Sign in there with the spare Instagram account, which becomes Claude's. Back in Terminal, check the name it shows and type `y`. If it's the wrong account, type `n` to sign in again.

**3. Text it the code**

Terminal shows a code such as `pair 482913`. Send it to Claude's account from your own. If the Chrome window lists it under Requests, click **Accept**. Then press Return in Terminal.

**4. Send any reel**

Claude replies "Connected!" and gives its account the Claude picture, and the nickname Claude in your chat. From then on it answers only you. It checks for new messages about every 40 seconds.

You can also just talk to it, or say `undo`, `skills`, `usage`, `settings` or `help`.

### Set up the share button

```bash
git clone https://github.com/mzyazuan12/reelay && ./reelay/install.sh
```

A "Send to Claude" button opens. Click **Add Shortcut**, and you're done. If macOS asks whether Reelay (node) can use iCloud Drive, click Allow.

To use it, tap **Share** on a reel, then **Share to…**, then **Send to Claude**.

The button should reach your iPhone through iCloud. If it doesn't, turn on iCloud sync for Shortcuts on both devices, or open [the button](shortcut/Send%20to%20Claude.shortcut) on your iPhone and add it there. You can also copy a link and run the button from the Shortcuts app.

## Good to know

- It works with public reels, TikToks and YouTube Shorts. Private reels can't be opened.
- Reels wait while your Mac sleeps, and are handled when it wakes.
- If your Claude limit runs out, Reelay keeps the reel and does it after the reset. You don't need to send it again.
- It tells you how it's going: watched, found, checking, done.
- You can send several reels in a row. If more than one needs a decision, Reelay asks about them one at a time, and an answer only counts for a question you've already been asked.
- If you already have a skill, file for file, Reelay says so and leaves it alone. From a pack, it installs only the ones you're missing.
- When Reelay needs a decision, it asks in the chat, or in a window on your Mac if you use the share button.
- If no skill has been published but the reel teaches a technique, Claude writes a skill from it. For apps and MCP servers it shows you the link and installs nothing.
- `reelay undo` removes the last install and restores what it replaced.

## What installs by itself

A skill is a set of instructions your Claude will follow, so a bad one can do harm. Reelay checks every skill twice: once with fixed rules, and once with a separate Claude that can only read files.

It installs without asking only when the skill is plain text, passes both checks and is clearly the one in the reel. It asks for a yes first when the skill contains scripts, can run commands, gives itself permissions, would replace one you have, or looks wrong in any way, such as a link and a name that don't match.

No check catches everything. To approve every install yourself:

```bash
reelay mode ask
```

## How much it uses

Reelay starts on the cheapest setting, Haiku on low effort. On three real videos it found the right skill or technique each time, for about half a cent per reel at API prices. Sonnet found the same ones for 6 to 7 cents. On a Claude plan you aren't billed for this; it counts toward your limits.

Your Claude Code settings don't affect the reel checks, and these settings don't affect Claude Code. When Reelay isn't sure about a reel it says so and asks, and **Try harder** spends more on that one reel only.

Change the setting with `reelay model sonnet` or `reelay effort medium`, and see what you've used with `reelay usage`.

## Privacy

With the share button, links travel through your own iCloud and Reelay never signs in to Instagram. With the Instagram chat, the spare account stays signed in, in a Chrome profile kept in `~/.reelay` on your Mac.

Either way, the video is downloaded to your Mac, and its frames, caption and transcript go to Claude to be read. Reelay runs the `claude` program and never touches your Claude login.

## Commands

```
reelay status              see if everything is working
reelay try <link>          try a reel in the terminal
reelay try --check <link>  the same, but install nothing
reelay undo                remove the last install
reelay mode ask            always ask before installing (or: auto)
reelay model haiku         haiku (cheapest), sonnet or opus
reelay effort low          low (cheapest), medium or high
reelay usage               how much it has used
reelay start|stop          turn it on or off
reelay uninstall           remove it
```

If something goes wrong, look in `~/.reelay/reelay.log`.

## Development

```bash
npm install && npm test
python3 shortcut/build.py   # rebuilds the share button
```

The video is drawn by code in [`film/`](film). Its music is "MTA" by Kevin MacLeod (incompetech.com), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The sound effects, voices and fonts are listed in [the credits](film/CREDITS.md).

## License

[MIT](LICENSE). Not affiliated with Anthropic, Apple or Meta. The Claude name and logo belong to Anthropic.
