# ONZE public demo

Use the `demo-deployment` branch. Download the [branch ZIP](https://github.com/itsazizlahder-hash/footballe_AI/archive/refs/heads/demo-deployment.zip), extract it and open **`demo/index.html`** in Chrome. Keep the folder together. No installation, login, inference service or network connection is required.

- Play a clip, click a player to edit a temporary label, or switch on **Heatmaps** and **Trajectoires des joueurs**.
- **Sources** opens the three recordings. **Simulation Live** replays the current clip at normal speed. **VAR 10 s** and **Ligne** allow slow review and a visual reference line.
- **Tactique** shows recorded positions and cumulative density. **Étude des tirs** uses a separate match with annotated events. **Rapports** offers HTML, JSON, CSV and the original excerpt.
- New uploads, cameras, model selection and custom film encoding belong to the full application. Screenshots illustrate the original import and compute screens. The demo sends no files. Roster edits remain in memory until reload and appear in the HTML and JSON exports.

## Static publishing

Publish only the contents of `demo/` on a static host that serves MP4 byte ranges. The provided `vercel.json` selects this folder with no install or build. Select `demo-deployment` as the source branch and leave the repository root as the project root. No secrets are required. Keep the original project's `main` branch unchanged.

## Data and verification

The silent, rectified, cropped and compressed excerpts come from [SoccerTrack v2](https://atomscott.github.io/SoccerTrack-v2/) by Atom Scott, Ikuma Uchida, Kento Kuroda, Yufi Kim and Keisuke Fujii (2025), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The clips start at 543.04, 574.40 and 461.44 seconds in match 128058, second half. ONZE generated the tracking samples. The original observation coordinates use 1280 × 720, and the videos use 960 × 540. Signals can be incorrect. The demo suppresses unsupported possession and goal estimates.

The separate review uses [Metrica Sports sample data](https://github.com/metrica-sports/sample-data) for match 2. Conversion intervals are derived from [StatsBomb Open Data](https://github.com/hudl/open-data). The [Hudl StatsBomb mark](https://static.hudl.com/craft/productAssets/statsbomb_icon.svg) is included for attribution. The subset of Google Material Icons uses the [Apache 2.0 license](demo/media/Material-Icons-LICENSE.txt). The ONZE logo and three screenshots come from the original repository.

With Chrome and Playwright installed, run `python tests/check_demo.py` for the browser checks, or pass `--url` to test a hosted copy. The optional `tools/prepare_demo.py --help` describes re-exporting the bundled data from the original recordings with Python 3.11+ and FFmpeg. No regeneration is needed for the demo.
