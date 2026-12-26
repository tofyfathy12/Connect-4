<div align="center">

# Connect 4 AI Agent

**Full-Board Connect 4 with Alpha-Beta Minimax & 3D WebGL UI**

Play Connect 4 against a configurable `K`-ply Minimax AI with Alpha-Beta pruning, a phase-dependent heuristic, and an interactive search tree inspector.

<p>
  <img src="https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.12" />
  <img src="https://img.shields.io/badge/Flask-3.x-000000?style=flat-square&logo=flask&logoColor=white" alt="Flask 3.x" />
  <img src="https://img.shields.io/badge/Three.js-0.170-049EF4?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js 0.170" />
  <img src="https://img.shields.io/badge/Algorithm-Alpha--Beta%20Minimax-16A34A?style=flat-square" alt="Alpha-Beta Minimax" />
</p>

<p>
  <a href="#demo">Demo</a> ·
  <a href="#architecture-and-stack">Architecture</a> ·
  <a href="#algorithms-and-evaluation">Algorithms</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#api-overview">API</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
  <a href="#documentation">Docs</a>
</p>

</div>

Instead of ending on the first four-in-a-row, this variant continues until all 42 cells on the `6 × 7` board are filled; the winner is whoever finishes with more connected-fours. A Flask backend runs `K`-ply Minimax with Alpha-Beta pruning and logs each search decision, while the browser renders an interactive Three.js 3D board, procedural audio, and a collapsible SVG search tree inspector.

## Demo


https://github.com/user-attachments/assets/b768a7b7-9ea7-4c6c-a236-354f2436d8f2


## Architecture and stack

The browser UI talks to a single Flask server over JSON endpoints. The server stores the active board and depth `K` in the Flask session, invokes `Searcher` on each human move, and returns the updated grid, live heuristic score, connected-four counts, node/time stats, and a truncated search trace for the tree inspector.

| Layer | Technology |
| :--- | :--- |
| Backend | Python 3, Flask 3 (`requirements.txt`), session-backed board state |
| Search & AI | Minimax with Alpha-Beta pruning, center-first move ordering, phase-dependent heuristic |
| 3D Frontend | HTML/CSS/JS, Three.js `0.170.0` (loaded via CDN import map), WebGL orbit camera |
| Inspector & Audio | Interactive SVG Minimax tree drawer (`game.js`), procedural Web Audio (`audio.js`) |

<details>
<summary>Repository layout</summary>

```text
connect4/
├── src/
│   ├── app.py             Flask server (/, /new-game, /move) and SearchTrace logger
│   ├── board.py           Board state, O(1) drop/undo, and 69 precomputed 4-cell WINDOWS
│   ├── config.py          Shared constants (ROWS, COLS, MOVE_ORDER, TERMINAL_WEIGHT, PRINT_DEPTH)
│   ├── evaluation.py      Phase-dependent heuristic evaluate(board) and weights(disc_count)
│   ├── search.py          Searcher implementing K-ply Minimax with Alpha-Beta pruning
│   ├── benchmark.py       Benchmark script stub
│   ├── templates/
│   │   └── index.html     Game layout, HUD, welcome/game-over modals, and tree drawer
│   └── static/
│       ├── board3d.js     Three.js 3D board, discs, shadows, and orbit camera
│       ├── game.js        Game controller, API client, and interactive Minimax tree UI
│       ├── audio.js       Procedural sound effects
│       └── style.css      UI styling
├── report_assets/         Screenshots and recorded demo video (demo.mp4)
├── REPORT.md              Full technical report and analysis
└── requirements.txt       Python dependency (Flask>=3.0,<4.0)
```

</details>

## Algorithms and evaluation

### Board representation (`src/board.py`)

- **`grid`**: `6 × 7` list (`grid[row][col]`), where `row = 0` is the bottom row and `row = 5` is the top row.
- **`heights`**: length-7 array tracking the next open row per column, allowing $O(1)$ in-place `drop(col, player)` and `undo(col)` during backtracking with no board copies.
- **`WINDOWS`**: 69 four-cell coordinate tuples precomputed once at import time (24 horizontal, 21 vertical, 24 diagonal).

### Minimax with Alpha-Beta pruning (`src/search.py`)

- Play stops when `board.is_full()` or search hits depth `self.K`, returning `evaluate(board)`.
- `max_value` (Computer) updates `alpha = max(alpha, v)` and prunes when `v >= beta`.
- `min_value` (Human) updates `beta = min(beta, v)` and prunes when `v <= alpha`.
- `valid_moves()` iterates in center-first `MOVE_ORDER = [3, 4, 2, 5, 1, 6, 0]` (`src/config.py`), tightening bounds early. Ties preserve the first valid column (`v > best_v`).

### Heuristic evaluation (`src/evaluation.py`)

- **Terminal (`board.is_full()`):** `1000 * (computer_fours - human_fours)`.
- **Non-terminal:** Scans all 69 windows for unblocked 2s, 3s, and completed 4s plus center-column (`col = 3`) occupancy. Weights interpolate linearly with `t = disc_count / 42`:
  - `w_fours = 100` (constant — completed Connect-4s are permanent points)
  - `w_threes = 8(1 - t) + 3t` (`8.0` early → `3.0` late)
  - `w_twos = 3(1 - t) + 0.5t` (`3.0` early → `0.5` late)
  - `w_center = 4(1 - t)` (`4.0` early → `0.0` late)
- **Fork bonus:** Deduplicated immediately playable 3-in-a-row threat squares (`comp_threats`, `human_threats`) add/subtract `50 * (len(threats) - 1)` when a player holds 2 or more simultaneous threats.

### Complexity

Where $b \le 7$ is the branching factor, $K$ is the search depth, and $W = 69$ is the window count:

| Component | General Time | Fixed `6 × 7` Board | Space |
| :--- | :---: | :---: | :---: |
| Minimax + Alpha-Beta (worst case) | $O(b^K \cdot \text{ROWS} \cdot \text{COLS})$ | $O(7^K)$ | $O(K)$ |
| Minimax + Alpha-Beta (best-case ordering) | $O(b^{K/2} \cdot \text{ROWS} \cdot \text{COLS})$ | $O(7^{K/2})$ | $O(K)$ |
| `evaluate(board)` per leaf | $O(W + \text{ROWS})$ | $O(1)$ | $O(1)$ |
| `Board.drop` / `Board.undo` | $O(1)$ | $O(1)$ | $O(1)$ |

## Quick start

### 1. Create a virtual environment and install dependencies

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Run the Flask server

```bash
python src/app.py
```

### 3. Open in your browser

Navigate to `http://127.0.0.1:5000` (internet access is required for the Three.js CDN `importmap`). Click any 3D column or press keys `1`–`7` to drop a disc, drag to orbit the board, and toggle **Tree** anytime to inspect the AI's search.

## API overview

| Method & Route | Description | Request / Response Notes |
| :--- | :--- | :--- |
| `GET /` | Serves the game UI | Renders `src/templates/index.html` with board dimensions |
| `POST /new-game` | Starts a new session game | JSON body `{ "depth": <int >= 1> }` (default `4`); returns initial board snapshot |
| `POST /move` | Plays a human move and AI reply | JSON body `{ "column": <0..6> }`; returns `grid`, `heights`, `score`, `human_fours`, `computer_fours`, `full`, `message`, `trace`, `nodes`, `seconds`, `last_moves` |

Invalid inputs return `400` with `{ "error": "<message>" }`. The `SearchTrace` logger caps stored events at `700` lines and records `omitted` if a search exceeds that limit.

## Benchmarks

End-to-end full games (42 discs, 21 turns) played against the Flask + Alpha-Beta AI (from [REPORT.md](REPORT.md)):

| Depth `K` | Outcome | Score (Human – AI) | Final Heuristic | Peak Nodes | Total Nodes | Peak Turn Time | Total AI Time |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `1` | Computer Wins | `5 – 11` | `+6000` | 8 | 111 | `0.000s` | `0.000s` |
| `4` | Computer Wins | `3 – 10` | `+7000` | 406 | 2,836 | `0.006s` | `0.045s` |
| `7` | Computer Wins | `4 – 5` | `+1000` | 30,247 | 100,557 | `0.416s` | `1.428s` |
| `8` | Computer Wins | `2 – 3` | `+1000` | 37,751 | 232,243 | `0.540s` | `3.258s` |

Center-first move ordering reduced `K = 8` total nodes from `1,033,059` (`30.776s`) down to `232,243` (`3.258s`) — nearly **9.4× faster**.

## Documentation

| Document | Contents |
| :--- | :--- |
| [Technical report](REPORT.md) | Detailed data structures, heuristic rationale, sample `K = 2` trace, and difficulty analysis |
| [Demo video](report_assets/demo.mp4) | Recorded 1280×720 walkthrough of gameplay, 3D orbit, and search tree inspector |
