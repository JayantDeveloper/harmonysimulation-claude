# Environment Generation (Claude)

This project is a Claude-powered variant of the original `environmentgeneration` app.

It sends:
- one room image,
- one JSON input file,
- and a fixed prompt from `src/prompts/threeJsEnvironmentPrompt.js`

to Claude and renders the text output (intended to be Three.js scene code).

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create `.env` in this folder:

```bash
cp .env.example .env
```

3. Fill in your Claude key in `.env`:

```bash
VITE_ANTHROPIC_API_KEY=...
```

Optional:
- `VITE_ANTHROPIC_MODEL` (default: `claude-3-5-sonnet-latest`)
- `VITE_ANTHROPIC_MAX_TOKENS` (default: `4096`)

4. Start the app:

```bash
npm run dev
```

## Notes

- This implementation calls Anthropic directly from the browser.
- Your API key is exposed to the client at runtime. Use this for local testing only unless you add a backend proxy.
