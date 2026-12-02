# lost-in-the-session-sauce

A Claude Code mod: one color and one ASCII critter per project. `README.md` says what it draws, its commands and its limits; its "For developers" section maps the code.

## Working on it

- Check every change with `claude plugin validate .`, `claude plugin test .` and a type check (`npx -y -p typescript tsc -p . --noEmit`), using the Claude Code the desktop app runs.
- The tests check the wiring, never the paint. Before calling a visual change done, look at it in a real session: desktop and, where it matters, the terminal.
- A sprite change (`hooks/pet/sprite.tsx`, `bubble.tsx`) can lag one hot reload behind the hooks in an open session. Save something again before judging it.
- A hook must be a function literal or a function's name, an event without a matcher can be hooked once, and a surface module imports no code: everything it draws comes in as props.
- Keep it generic: no personal names, machine paths or private project names in code, comments, tests or docs.
- No model call without the person's opt-in (`/critter haiku on`), and nothing kept from prompts beyond what `hooks/pet/memory.ts` describes.
