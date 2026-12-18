# NeuroLens project page

Static GitHub Pages site for the NeuroLens paper, served from the `main` branch root at
https://yzhang511.github.io/neurolens/ . There is no build step: edit, commit, push, and the
page redeploys in about a minute. `.nojekyll` keeps Pages from running Jekyll on it.

## Files

- `index.html` — the whole page (title, authors, links, abstract, explainer video, FALCON
  panel, leaderboard, BibTeX).
- `static/style.css` — all styles.
- `static/model_diagram.js` — the interactive "How NeuroLens works" diagram (inline SVG in
  `index.html`, redrawn from the paper's Figure 1; the script fills the procedural insets and
  drives the click-to-highlight component descriptions). The section is two labelled parts, "1 · The problem" and
  "2 · The model" (the diagram). The problem part is `static/problem_anim.js`: two small canvas plots in the DREDge position-vs-time style,
  scrolling across days, drawn from REAL spikes in `static/problem_data.json` (built by `LATTE/analysis/neurolens_video/build_problem_data.py`):
  IBL mouse MM008 Neuropixels units (kept/lost/new by depth+amplitude matching to the neighbouring day) and FALCON M2
  Utah-array threshold crossings with a per-channel session-rate strip. `static/utah_array.png` is the public-domain
  Utah-array drawing from US patent 5,215,088 (Normann, via Wikimedia Commons); the Neuropixels glyph is hand-drawn SVG.
  Clicking a lane, or one of the two option chips in panel B's header
("Neurons" / "Channels · FiLM"), flips panels B/C between the two adaptation mechanisms: neuron signatures + cross-attention
  (Neuropixels units) and per-day FiLM + MLP encoder (Utah-array channels).
- `static/falcon_task.js` — the animated FALCON finger-movement task panel. It loads
  `static/falcon_m2_clip.json` (a short real decoding clip) at runtime.
- `static/leaderboard.js` — the FALCON M2 leaderboard. The numbers are typed in by hand from
  Table 1 of the paper (arXiv:2610.02864); nothing is fetched from EvalAI. To change a row,
  edit the `ROWS` array in that file.
- `static/neurolens_video.mp4` + `static/images/video_poster.jpg` — the explainer video and its
  poster frame (see below).
- `static/images/overview.png` — the overview figure (one-off export; keep PNG/JPG under ~1 MB,
  PDF→PNG at 2x).

## Conventions

- Static asset links in `index.html` carry a cache-buster (`style.css?v=32`,
  `leaderboard.js?v=23`, ...). Bump the number whenever you change that file, or returning
  visitors keep the old copy.
- Commit messages describe the visible change (see `git log`).
- Each video version is a separate ~5 MB commit, which is why `.git` is large. Clones work,
  they are just slow.

## Explainer video

The video is NOT built from this repo. It is rendered from real recordings by
`analysis/neurolens_video/render_video.py` in the LATTE repository (private, Delta cluster):

- `extract_data.py` writes `data.npz` (three sessions of one mouse, movement-aligned spikes,
  pooled-model latents, PCA) plus a brain mesh and a pre-rendered brain-view cache under
  `/work/hdd/bfsx/yzhang39/analysis/neurolens_video/`.
- `render_video.py --stills` writes review frames; `--video --fps 30 --workers 12` writes the
  mp4 (matplotlib frames → ffmpeg, libx264 crf 18). Needs the `ibl-fm` conda env, ffmpeg from
  the `sable` env, and the Inter font in `~/.fonts`.
- Deploy = copy the mp4 to `static/neurolens_video.mp4`, export a still as
  `static/images/video_poster.jpg`, commit, push.

Text-only changes to the page need none of this.
