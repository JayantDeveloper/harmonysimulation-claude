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
- Harmony scorer/optimizer: favors connected open space, corridor clearance, pathing to bed/desk/wardrobe/sofa, wall-hugging + correct facing, and functional zone separation. It also rewards natural adjacencies (bed+nightstand/dresser, sofa+ottoman/coffee/side table, desk+chair) and uses anchors.door if provided. Optimizer now tries wall-adjacent slots for large pieces with sensible yaw.
- Heatmap overlay: toggleable “Show/Hide Heatmap” button next to Harmony badge; displays occupancy (red), tight clearance (amber), clear (green), and unreachable-from-door areas (purple) above the preview.
