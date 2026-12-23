# lost-in-the-session-sauce

A Claude Code mod that gives every project its own color and its own ASCII critter, so sessions are easy to tell apart at a glance, most of all in split view.

- A **band** above the prompt in the project's color, with a context meter.
- A **look**: your messages tinted, tool rows carded, a rail down Claude's replies.
- **Panes**, opt-in with `/panes on` (the desktop app on Windows): in split view, each pane gets its own project color behind it. A faint tint, a thin line and glow along its edges that brighten near the pointer, and a pointer glow and click rings in that pane's color.
- **Weather** over those panes: gentle snow, rain, leaves, pollen or fireflies, by the season, or live for where you are with `/weather on`.
- A **critter** beside the message box. It starts as an egg, hatches when you triple-click it, and is yours for that project: it blinks, glances around, watches Claude work, likes being petted, talks, and laughs at your typos.

![A project's band above the prompt, and its critter beside the message box, just petted: happy eyes, hearts and a speech bubble](assets/critter.png)

A real session, just after a pet: the band and context meter in the project's color, and the project's critter (an octopus in a bow) saying its piece.

![A session outside any project: a gray band, and a cat in a crown that has just hatched, announcing itself in a speech bubble](assets/hatched.png)

Another, just hatched. Sessions outside any project share a gray band and one critter of their own.

## Install

At the prompt of a terminal session, add the marketplace, then install from it:

```
/plugin marketplace add heyitsnak/lost-in-the-session-sauce
/plugin install lost-in-the-session-sauce@lost-in-the-session-sauce
```

Pick a scope, then restart Claude so every session picks it up. Naming the marketplace after the `@` makes sure you get this copy, not another plugin of the same name. From a shell it is `claude plugin marketplace add heyitsnak/lost-in-the-session-sauce`, then `claude plugin install lost-in-the-session-sauce@lost-in-the-session-sauce`.

## What it needs

- **Claude Code 2.1.331 or newer** for the critter. On an older build the band, the rail and the look still work, and the mod says so once.
- **The desktop app or the terminal.** The critter is not drawn in VS Code or on mobile.
- Built and looked at on Windows. Nothing in it is Windows-only except `/panes`, but it has not been run on macOS or Linux.
- For `/panes`, animations on: Windows' **Animation effects** and the app's **Motion** setting. With reduced motion the app runs no backdrop shader, and the panes show a plain dark ground.

## Projects and colors

A project is the git repository a session runs in, named by its folder: `~/src/atlas/packages/api` is `atlas`, and a worktree counts as its repository. A folder right after `GitHub` or `dev` is a project even without a repository (`~/dev/atlas/...`). Any other session is gray and its band says **NO PROJECT**.

![Another project in violet: its band, and its critter, a beaver with a flower, looking over at Claude's work](assets/project-purple.png)

The same mod in another project: a violet band and that project's own critter, glancing over at the work.

<img src="assets/message-purple.png" alt="Your message in a violet project: tinted violet, with a violet strip down its right edge" height="110"> <img src="assets/message-green.png" alt="Your message in a mint project: tinted green, with a green strip down its right edge" height="110">

Your own messages take the project's color too.

The first time a project opens on your machine it takes the next palette color no other project uses, so every project looks different. There are thirty colors; after that they repeat. Colors are saved in the mod's own storage on your machine.

## The critter

**Hatching.** Each project's egg has its own markings. Click it three times within 1.2 seconds: it cracks, cracks more, the lid lifts, eyes peek out, and the critter stands there. `/critter hatch` does the same without clicking.

**No two alike.** There are twelve species, six kinds of eyes, eight hats and nine personalities. On one machine every species is used before one repeats, and a repeat must differ in eyes, hat and personality from every critter of that species already there. Each machine shuffles its own order at its first hatch, so two people get different lists.

**What it does**

- Blinks, and every 4 to 10 seconds does a small action: a glance up, down, left or right, a head turn, a head bob, or a little jump.
- While Claude works it turns its head toward the transcript, looks between it and up, and nods along.
- With the window out of focus for five seconds it sleeps, and wakes when the window is back.
- Now and then it makes its species' sound in a small bubble: `*glub*`, `*quack*`, `*ribbit*`.
- Pet it with a click, or by rubbing the pointer back and forth over it: happy eyes, hearts, a jump, and a line of its own.
- It says a line of its personality's when it hatches and at about one prompt in four. Personalities run from an endlessly positive yes-critter to a witheringly snarky one.
- It laughs at typos in your prompts.

**Where it stands.** Right of the message box where the pane has room. In a narrow split pane it floats onto the band's right end, or shrinks to a one-line face there if you prefer: `/critter narrow face`.

**Hats.** `/critter hat <name>`: hardhat, crown, tophat, bow, beanie, flower, party, or none.

**Starting over.** `/critter reset` lets it go and puts the egg back. The next hatch is always someone else: none of the project's last twelve comes back.

### What it remembers, and what leaves your machine

The critter keeps a small notebook per project in the mod's storage **on your machine**: up to 24 short quotes cut from your prompts, the last 10 typos it laughed at, words your project keeps using, and a few counts. It never keeps Claude's replies, tool output or whole prompts. An egg hears nothing.

The notebook **dissolves by itself**: a quote or a typo is gone a week after it was kept, and a word a month after it was last typed. `/critter memory` shows everything in it, and `/critter forget` empties it at once.

Typos are found on your machine, with a word list and no model call: a word nobody knows that is one slip away from a common English word.

**Nothing is sent to a model unless you opt in.** By default the laughs and the quotes it says back are canned lines. `/critter haiku on` lets Claude Haiku write each one in character, which costs one small call on your account each time and sends the typo or the short quote. It also lets Haiku answer that a word is no typo, and the critter then learns it. `/critter haiku off` stops it.

## Weather

With `/panes on`, something drifts over the backdrop, in front of the panes' colors. It keeps its own colors and falls across the whole window, splits and all.

- **By the season** (the default): snow in winter, pollen in spring, pollen by day and fireflies by night in summer, leaves in autumn. It goes by the date and your computer's time zone, which says which hemisphere you are in, or that you are in the tropics, where it is always summer. Nothing is sent.
- **Live** with `/weather on`: rain or snow when it rains or snows in your time zone's city, as hard as it does there, blown by the wind there. In dry weather it is the season's leaves, pollen or fireflies, and a dry winter day has none. If that city is far from you, name a nearer place: `/weather Portland, Maine`.
- `/weather show snow` (or `rain`, `leaves`, `pollen`, `fireflies`) keeps one, and `/weather off` has none.

The live weather is from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0; free for non-commercial use, no key).

## Commands

They run with no Claude turn, even mid-turn. Their answer is for you alone; Claude never reads it.

| Command | What it does |
| --- | --- |
| `/critter` | This project's critter: who it is and what it remembers |
| `/critter hatch` | Hatches the egg without clicking |
| `/critter hat <name>` | Changes its hat |
| `/critter narrow float` / `face` | What critters do in a pane with no room: float whole (default) or shrink to a face |
| `/critter haiku on` / `off` | Lets Haiku write the typo laughs and quotes, or stops it (off by default) |
| `/critter memory` / `forget` | Shows its notebook, or empties it |
| `/critter list` | Every critter on this machine |
| `/critter reset` | Puts the egg back. The critter is let go, and the next hatch is a different one |
| `/panes project <name>` / `none` | Gives the project page open in split view that project's color, or takes it away. Once per page. A new name takes the next free color, and `none` frees it again if no session of that project has opened |
| `/look` / `/look on` / `/look off` | This project's look: message tint, tool cards and its chord |
| `/panes` / `/panes on` / `/panes off` | Each split pane's own color behind it, for every session (off by default; the desktop app on Windows) |
| `/weather` / `season` / `on` / `<place>` / `off` | What drifts over the `/panes` backdrop: by the season (default), live for your time zone's city or a place you name, or nothing |
| `/weather show <kind>` | Keeps one: `snow`, `rain`, `leaves`, `pollen` or `fireflies` |
| `/next-color` | Moves this project to the next free palette color |
| `/project-color [name\|#RRGGBB\|none]` | Shows the palette, or sets or forgets this project's color |
| `/sauce` | What this session shows, and these commands |
| `/sauce project <name>` / `none` | Names this chat's project, for a chat that is in no project folder, or takes the name away |
| `/refresh-color` | Sets the look again and says which version is running |

You can also ask Claude: "make this project teal", or "set harbor to #F4900C and nimbus to #55ACEE". It uses the mod's `set_project_color` tool.

## What it runs and sends

lost-in-the-session-sauce is a mod: TypeScript that Claude Code loads and runs inside itself. In short, it draws, it keeps a little state on your machine, and with your opt-in it makes one small Haiku call or asks for the weather.

**It runs no commands and no other tools**, unless you turn on `/panes` or the chat is a project's (both below). It starts no shell, program or script, calls no agent and no other tool, and makes no network request unless you turn on live weather. Its two ways out are the opt-in Haiku call and the opt-in weather, both below.

**With `/panes on`.** The desktop app draws one backdrop for the whole window, from the session in the first pane. So that session paints every pane, and every 1.5 s, while it is the first pane, it:

- calls the desktop app's own window tool, `get_window_layout`, for the panes, the session in each, and whether the sidebar is collapsed;
- reads the app's saved pane layout (`claude_desktop_config.json`: the row split, column widths and the ids of open project pages) and its saved sidebar width (`config.json`), under `%LOCALAPPDATA%\Claude-Data` or `%APPDATA%\Claude`;
- reads each pane's session record there for its folder, and the last 64 KB of that session's transcript under `~/.claude/projects` for the folder it is in now, which it reads only for the `cwd` field;
- runs a short PowerShell command that finds the Claude window among the running processes (their ids, parents and names) and reads its size and DPI from Windows, only when the window, the sidebar or the panes change, and at most every 30 s otherwise.

The other sessions only check where they show, and set their own project's color for a pop-out window. Sessions outside the desktop app do none of this. None of this leaves your machine, and `/panes off` stops it in every session.

**In a project page's chat.** That chat is a cloud session with no repository, so nothing on its machine names the project. There, and in any cloud session outside a project, the mod asks the session's own `Projects` tool which project it belongs to (`project_info`), at most three times. It uses the name alone and keeps nothing else from the answer. The name is not stored, unless you give one yourself with `/sauce project <name>`.

**What it reads:** the session's folder and git repository (to name the project), how full the context is (for the band's meter), the date and the computer's time zone (for the season), Claude Code's version (to know whether the critter can be drawn), the prompts you submit (see the notebook above), its own `.claude-plugin/plugin.json` (so `/refresh-color` can say which version is on disk), and two environment variables: `CLAUDE_CODE_PLUGIN_DIR_WATCH`, only so `/refresh-color` can say whether a saved edit reloads it, and `CLAUDE_CODE_REMOTE`, only to tell a cloud session. For `/panes` it also reads `LOCALAPPDATA`, `APPDATA` and `USERPROFILE`, only to find the folders above. It reads no keys, tokens or other settings.

**What it writes:** its own storage on your machine (project colors, critters, the notebook, critters let go, which project a project page is, the names you gave chats, the last live weather, your `/look`, `/weather`, `/critter haiku` and `/critter narrow` choices) and the session's theme.

**What it sends, and where:** nothing, unless you run `/critter haiku on` or turn on live weather.

With `/critter haiku on`, each laugh or quote is one call to Claude Haiku through Claude Code, on your account. That call holds:

- A system prompt with the critter's name, species and personality, asking for one in-character line of at most 60 characters.
- For a laugh: the typo and the word it probably meant, and a request to answer `NO` if it is not really a typo.
- For a quote: one short quote from an earlier prompt, already in the notebook.

Nothing else from your prompts, Claude's replies, tool output or files is sent. The mod never submits a prompt to your session.

With `/weather on` or `/weather <place>`, it asks Open-Meteo two things: where that place is (`geocoding-api.open-meteo.com`, by the name of your time zone's city or the place you typed), and the weather there (`api.open-meteo.com`, by coordinates rounded to about 10 km). It asks when you run the command, and then about every half hour while the backdrop shows. Like any web request, it shows Open-Meteo your IP address. `/weather season` or `/weather off` stops it.

**Its tool.** It adds one tool, `set_project_color`, which Claude calls when you ask for a project's color ("make this project teal"). It only changes saved project colors and the session's look.

**Its hooks, and what each does or changes:**

| Hook | What it does | What it changes |
| --- | --- | --- |
| `session.start` | Picks the project's color, sets the look, adds the commands and the tool, and with `/panes on` starts the panes' 1.5 s check | The session's theme |
| `session.attach` | When the desktop app joins the session, sets the look again and, with `/panes on`, starts the same check | The session's theme |
| `prompt.submit` | Same as above if the session moved folders. Reads the prompt text for typos and short quotes (see the notebook above) | Nothing in the prompt: it goes through as typed, and a failure never holds it up |
| `ui.render` `AbovePrompt` | Draws the band and context meter | The space above the prompt |
| `ui.render` `BesidePrompt` | Draws the critter and its bubble | The space beside the message box |
| `ui.render` `AssistantMessage`, `ToolUse`, `ToolGroup`, `ToolResult`, `CommandOutput` | Adds the colored rail | How those rows look, never their content |
| `ui.render` `Backdrop` | With `/panes on`, draws the per-pane backdrop (a shader over a plain still) | The space behind the conversation |
| `ui.message` | Hears a click on the critter: a hatch or a pet | The critter's saved state |
| `turn.start`, `turn.complete`, `session.measure` | Redraws the critter and the meter | Nothing |
| `command.run` | Runs its own slash commands (see Commands) | Its own storage and the theme |
| `tool.call` `set_project_color` | Runs its own tool | Saved project colors |

It needs no other plugin.

## Limits

- **One theme per session.** The look is the session's theme, so it replaces another mod's theme, and another mod's replaces it. `/look off` for a project that should keep another look.
- **Only one copy of the mod may load.** If an older copy is turned on elsewhere (an organization library, say), turn it off.
- **Another open session of the same project** shows a hatch or a new hat at its next redraw, not at once.
- **Two sessions saving at the same instant** can overwrite each other's notebook entry. It is rare, and costs one quote or one count.
- **The typo finder is small on purpose.** It misses typos two slips away and words under five letters, and now and then it laughs at a real word it does not know. A word you type twice becomes the project's own and is left alone.
- **No critter in cloud sessions.** A cloud session's page loads no mod's surface modules, so the critter and its bubble can't draw there; the mod leaves the spot empty. The band, the look and the commands still work. Use the desktop app or the terminal for the critter.
- **Cloud sessions keep their own colors.** A cloud session can't see the colors saved on your machine, and its storage ends with its machine. So a project's first color there comes from its name: the same each time, but not always the one it has on your computer. `/project-color` changes it until that machine ends. A name given with `/sauce project` lasts as long.
- **Weather needs `/panes on`**, so the desktop app on Windows, and is drawn only where that backdrop shows: not on the app's own pages, such as a new session's before it starts. With reduced motion there is none.
- WSL sessions have their own `~/.claude`, so they need the mod installed inside WSL and keep their own colors and critters.
- **`/panes`: one backdrop a window.** The app draws the first pane's session's backdrop under every pane, so that session's look must be on (`/look on`). A pop-out window has its own, in its session's color. If a pop-out is larger than the main window, the borders in the main window can be off, since the largest window is the one measured.
- **A project page (the app's Projects) has two halves.** Its chat is a cloud session: if the mod is on there, it draws the band, the rail and your messages in the project's color, but no critter, as in any cloud session. The pane behind it is drawn by a session on your machine, which the app does not tell the page's name, so for `/panes` link it once with `/panes project <name>`. A page you have just opened may need a moment: until the app has saved it, the command says so and changes nothing. A session must be in the main pane, since that session paints: the pane you open from the sidebar, wherever it stands. With a page there instead, no pane has a color.
- **`/panes` is for the desktop app on Windows**, up to 4 columns of 2 panes. It assumes the app's own title bar (45 px at 100%) and reads the sidebar's width as the app last saved it, so a sidebar dragged wider shows after the app saves it. A pane outside a project, or a session in a folder that is not under `GitHub`, `dev` or a worktree, stays neutral.

## For developers

```
lost-in-the-session-sauce/
├── .claude-plugin/
│   ├── plugin.json          manifest
│   └── marketplace.json     makes this repository installable
├── hooks/
│   ├── register.tsx         wiring only: which part runs on which event
│   ├── project.ts           which project a session is in, its color, the palette
│   ├── band.tsx  rail.tsx   the band with its context meter; the rail
│   ├── chat.ts              the project of a chat in no project folder (a project page's)
│   ├── look.ts  paint.ts    the session's theme; color math
│   ├── panes.tsx            /panes: reads the split layout, sends it to the shader
│   ├── panes-shader.ts      the per-pane backdrop and the weather, drawn on the GPU
│   ├── weather.ts           /weather: the season or the live weather, for the shader to draw
│   ├── beside.tsx           places the critter and its bubble; saves a hatch; picks the words
│   ├── commands.ts tool.ts  the slash commands; set_project_color
│   └── pet/
│       ├── species.ts       bodies, eyes, hats, eggs, frames
│       ├── seed.ts          who hatches what: the no-twins rules and the machine's salt
│       ├── sprite.tsx       draws the critter; clicks, petting and its actions
│       ├── bubble.tsx       the speech bubble and idle sounds
│       ├── voice.ts         lines and sounds by personality and species
│       ├── memory.ts        the notebook that dissolves
│       ├── typos.ts         the typo finder
│       └── words.ts         the word list (SCOWL)
└── tests/                   run with `claude plugin test .`
```

Run it from a local folder with `enable-global.ps1` (PowerShell 7), which adds the folder to `CLAUDE_CODE_PLUGIN_DIRS` and sets `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` in `~/.claude/settings.json`, so a saved edit reloads the mod in sessions started after that. Check a change with `claude plugin validate .` and `claude plugin test .`, using the Claude Code your app runs. The tests check the wiring, never the paint: look at a real session before calling a visual change done.

Things the app does that the code works around:

- The desktop draws the band inside a gray rounded card of its own, which no hook can restyle. `band.tsx` covers it with a fill placed on the card's edges.
- Wrapping the desktop's user-message row in boxes of your own moves and narrows the bubble. The rail never touches your messages.
- The cell beside the prompt is not redrawn when Claude starts or stops working, so the mod redraws it at each turn's start and end.
- A hot reload keeps a sprite's state but drops its timers, so the sprite restarts them when a new copy of its module first sees it.
- A row of only spaces gets no height, and neither does a box a quarter row high. Rows sit in one-row boxes, and a bob or jump is a fractional offset.
- In split view the window draws one backdrop, the first pane's session's, under every pane. `panes.tsx` paints it per pane: the layout as fractions of the window, each pane's color as a swatch in a strip along the top of the still Svg (under the title bar, so it never shows), which `panes-shader.ts` reads with `scene.sample`. A ninth swatch carries the weather, since a shader takes at most 8 values and eases between them.
- A backdrop shader's `size` is the window scaled to a fixed area (about 1512 x 945 points), so its points are not pixels, and the shader can't tell the window's size. Hence fractions of the window, and the window's size from Windows.
- `config.json`'s `bootFrameLayout` is saved for the app's next start, not as the sidebar changes. The live layout and the sidebar's state come from the app's `get_window_layout` tool, which a mod can call with `$.mcp.call`.

## License and credit

MIT, copyright (c) 2026 [heyitsnak](https://github.com/heyitsnak): use it, change it and share it, with that notice kept. See `LICENSE`.

`hooks/pet/words.ts` is about 39,000 common English words from [SCOWL](https://github.com/en-wl/wordlist) (sizes 10, 20 and 35), Copyright 2000-2018 by Kevin Atkinson, whose license allows copying and redistribution with its notice kept. That notice is in `THIRD-PARTY-NOTICES.md`.
