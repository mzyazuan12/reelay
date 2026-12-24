# Reelay

Share a reel to Claude. It watches the reel, finds the skill and installs it on your Mac.

1. On your iPhone, tap **Share** on a reel, then **Share to…**, then **Send to Claude**.
2. Your Mac shows what it found: *"Installed ✅ Use /frontend-design in Claude Code."*

It uses the Claude Code already signed in on your Mac, with your own plan and limits. It never signs in to Instagram.

## Set it up

You need a Mac with [Claude Code](https://claude.com/claude-code) and [Homebrew](https://brew.sh), and an iPhone on the same Apple Account.

```bash
git clone https://github.com/mzyazuan12/reelay && ./reelay/install.sh
```

A "Send to Claude" button opens. Click **Add Shortcut**, and you're done. If macOS asks whether Reelay (node) can use iCloud Drive, click Allow.

The button should reach your iPhone through iCloud. If it doesn't, turn on iCloud sync for Shortcuts on both devices, or open [the button](shortcut/Send%20to%20Claude.shortcut) on your iPhone and add it there.

## Good to know

- It works with public reels, TikToks and YouTube Shorts. Private reels can't be opened.
- You can also copy a link and run the button from the Shortcuts app, on your phone or Mac.
- Links wait in iCloud while your Mac sleeps, and are handled when it wakes.
- When Reelay needs a decision, a window with buttons appears on your Mac.
- If no skill has been published but the reel teaches a technique, Claude writes a skill from it. For apps and MCP servers it shows you the link and installs nothing.
- `reelay undo` removes the last install and restores what it replaced.

## What installs by itself

A skill is a set of instructions your Claude will follow, so a bad one can do harm. Reelay checks every skill twice: once with fixed rules, and once with a separate Claude that can only read files.

It installs without asking only when the skill is plain text, passes both checks and is clearly the one in the reel. It asks for a yes first when the skill contains scripts, can run commands, gives itself permissions, would replace one you have, or looks wrong in any way.

No check catches everything. To approve every install yourself:

```bash
reelay mode ask
```

## How much it uses

Reelay starts on the cheapest setting, Haiku on low effort. On three real videos it found the right skill or technique each time, for about half a cent per reel at API prices. Sonnet found the same ones for 6 to 7 cents. On a Claude plan you aren't billed for this; it counts toward your limits.

Your Claude Code settings don't affect the reel checks, and these settings don't affect Claude Code. When Reelay isn't sure about a reel it says so and asks, and **Try harder** spends more on that one reel only.

Change the setting with `reelay model sonnet` or `reelay effort medium`, and see what you've used with `reelay usage`.

## Privacy

Links travel through your own iCloud. The video is downloaded to your Mac without any account, and its frames, caption and transcript go to Claude to be read. Reelay runs the `claude` program and never touches your Claude login.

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

## Chatting inside Instagram (experimental)

`reelay setup instagram` lets you message Claude in Instagram instead, by running a spare account in a Chrome window on your computer. **Instagram's terms don't allow automated use without permission, so it could restrict or ban that account.** Never use your main one. This mode hasn't been tested end to end on a real account.

## Development

```bash
npm install && npm test
python3 shortcut/build.py   # rebuilds the share button
```

MIT licensed. Not affiliated with Anthropic, Apple or Meta.
