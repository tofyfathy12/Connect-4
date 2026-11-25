# Connect 4 AI Agent

Yousef Walid - 23011017 <br>
Mostafa Fathy - 23010849
---

## How to Run

1. **Create/activate a virtual environment and install dependencies** (`Flask>=3.0,<4.0` from `requirements.txt`):
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
2. **Start the Flask server:**
   ```bash
   python src/app.py
   ```
3. **Open in browser:** Navigate to `http://127.0.0.1:5000` (requires internet access for the Three.js CDN `importmap`; console Minimax trees print directly in the terminal where `src/app.py` is running).

---

## 1. Data Structures & Architecture

| File | Responsibility |
|---|---|
| `src/config.py` | Shared constants: `ROWS = 6`, `COLS = 7`, `EMPTY = 0`, `COMPUTER = 1`, `HUMAN = 2`, `TERMINAL_WEIGHT = 1000`, `PRINT_DEPTH = 3`. |
| `src/board.py` | `Board` state & precomputed 4-cell `WINDOWS` (`69` windows total). |
| `src/evaluation.py` | Phase-dependent heuristic `evaluate(board)` and `weights(disc_count)`. |
| `src/search.py` | `Searcher` implementing Minimax with Alpha-Beta pruning and `K`-ply depth truncation. |
| `src/app.py` | Flask server (`/`, `/new-game`, `/move`) and `SearchTrace` (console + JSON tree logger). |
| `src/templates/index.html`, `src/static/*` | 3D WebGL board (`board3d.js`), interactive SVG Minimax tree & game controller (`game.js`), procedural audio (`audio.js`), and styling (`style.css`). |

### Board Representation (`Board`)
- **`grid`**: `6 × 7` 2D list (`grid[row][col]`), where `row = 0` is the bottom row and `row = 5` is the top row.
- **`heights`**: length-7 integer array tracking the next free row index in each column (`0..6`). Enables $O(1)$ `drop(col, player)` and `undo(col)` during backtracking without copying the board.
- **`WINDOWS`**: precomputed once at module load by `build_windows()` containing all `69` four-in-a-row coordinate tuples:
  - Horizontal: `(7 - 3) * 6 = 24`
  - Vertical: `(6 - 3) * 7 = 21`
  - Main & anti-diagonals: `2 * T * (T + 1) = 24` where `T = min(6, 7) - 3 = 3`

---

## 2. Algorithms

### 2.1 Minimax with Alpha-Beta Pruning (`Searcher`)
- **Full-board rule:** Play continues until `board.is_full()` (all 42 cells occupied). The winner is the player with more connected-fours (`count_fours(COMPUTER)` vs `count_fours(HUMAN)`).
- **Depth truncation:** Search stops when `board.is_full()` or `depth == self.K`, returning `evaluate(board)`.
- **Alpha-Beta cutoffs:**
  - `max_value` (Computer) updates `alpha = max(alpha, v)` and prunes remaining moves when `v >= beta`.
  - `min_value` (Human) updates `beta = min(beta, v)` and prunes remaining moves when `v <= alpha`.
  - `choose_move` uses strict `v > best_v` so ties preserve the first valid column.

### 2.2 Heuristic Evaluation (`evaluate(board)`)
- **Terminal state (`board.is_full()`):**
  - Score = 1000 * (COMPUTER - HUMAN)
- **Non-terminal state:** Evaluates all `69` windows in `WINDOWS`. Any unblocked window (containing only one player's discs and at least 2 discs) contributes to `twos`, `threes`, or `fours`, plus center-column (`col = 3`) occupancy.
- **Phase-dependent weights** (`t = disc_count / 42`, linearly interpolating from `0.0` at empty board to `1.0` at full board):
  - `TERMINAL_WEIGHT = 1000` (when `board.is_full()`): Anchors true end-of-game Connect-4s `10×` higher than any non-terminal estimate (`w_fours = 100`) so the AI never trades a guaranteed full-board win for speculative threats.
  - `w_fours = 100` (constant): Because the game continues until all 42 slots are filled and the winner is decided by total connected-fours, an already-completed Connect-4 is a permanent point. Keeping it `100` ensures `1` completed 4 outweighs even `12+` uncompleted 3-in-a-row threats (`12 × 8 = 96 < 100`).
  - `w_threes = 8(1 - t) + 3t` (`8.0` early → `3.0` late): Early in the game, an unblocked 3-in-a-row threatens an immediate 4 or creates forks; late in the game (`t → 1`), fewer empty cells remain and many 3s are trapped or blocked, so their expected conversion drops to `3.0`.
  - `w_twos = 3(1 - t) + 0.5t` (`3.0` early → `0.5` late): Two-in-a-row windows represent long-term building potential in the opening (`3.0`), but by endgame (`t → 1`) they rarely have 2 free cells left to complete a 4, so they taper to `0.5` (roughly `6×` weaker than a 3).
  - `w_center = 4(1 - t)` (`4.0` early → `0.0` late): Column `3` (the center column) intersects the highest number of 4-cell windows across horizontal, vertical, and diagonal directions. Weighting it at `4.0` early breaks opening symmetry toward the center, and tapering it to `0.0` by endgame prevents the AI from overvaluing center occupancy once lines are already decided.
  - **Fork / double-threat bonus (`w_fork = 50`):** During the same `WINDOWS` scan, `comp_threats` and `human_threats` collect distinct immediately playable empty cells (`empty_row == board.heights[empty_col]`) from unblocked 3-of-4 windows. When a player has `>= 2` simultaneous playable threat squares, the opponent can block at most one, guaranteeing a Connect-4; `50 * (len(threats) - 1)` (half of `w_fours = 100`) rewards/penalizes forks without outranking an already-completed 4.
- **Key modeling assumptions:**
  - **Symmetry:** Threats and forks are scored symmetrically (`computer - human`), assuming both players benefit equally from unblocked windows and simultaneous playable threats.
  - **Window independence:** Non-fork window counts are summed independently across the `69` windows, while simultaneous playable 3-in-a-row targets are deduplicated into `set`s (`comp_threats`, `human_threats`) so two windows sharing the same empty cell don't falsely count as a fork.
  - **Positive favors AI:** Positive scores favor Computer; negative scores favor Human.

### 2.3 Time & Space Complexity
Where $b \le \text{COLS} = 7$ is the branching factor, $K$ is the search depth, and $W = 69$ is the number of 4-cell windows:

| Component | Time Complexity (General) | Fixed $6 \times 7$ Board | Space Complexity |
|---|---|---|---|
| **Minimax + Alpha-Beta (Worst Case)** | $O(b^K \cdot \text{ROWS} \cdot \text{COLS})$ | $O(7^K)$ | $O(K)$ |
| **Minimax + Alpha-Beta (Best Case / Optimal Ordering)** | $O(b^{K/2} \cdot \text{ROWS} \cdot \text{COLS})$ | $O(7^{K/2})$ | $O(K)$ |
| **`evaluate(board)` (per leaf)** | $O(W + \text{ROWS}) = O(\text{ROWS} \cdot \text{COLS})$ | $O(1)$ | $O(1)$ |
| **`Board.drop` / `Board.undo`** | $O(1)$ | $O(1)$ | $O(1)$ |

- In-place `drop()` and `undo()` avoid copying `grid` at each node, keeping recursion space $O(K)$.

---

## 3. Sample Run & Minimax Tree (`K = 2`)

**Turn 1:** Human drops in **Column 4** (`0`-indexed `3`). Computer responds with **Column 4** (`nodes = 21`, `time = 0.000s`, post-move board heuristic `score = 0.0`). With center-first `MOVE_ORDER` (`[3, 2, 4, 1, 5, 0, 6]`), Column 4 establishes a tight bound immediately, pruning every remaining branch after 1 child:

```text
MAX
  MIN · column 4
    MAX · column 4
    value -3.71429
    MAX · column 5
    value -8.46429
    MAX · column 3
    value -8.46429
    MAX · column 6
    value -5.64286
    MAX · column 2
    value -5.64286
    MAX · column 7
    value -2.82143
    MAX · column 1
    value -2.82143
  → -8.46429
  MIN · column 5
    MAX · column 4
    value -10.25
  pruned columns 5, 3, 6, 2, 7, 1
  → -10.25
  MIN · column 3
    MAX · column 4
    value -10.25
  pruned columns 5, 3, 6, 2, 7, 1
  → -10.25
  MIN · column 6
    MAX · column 4
    value -10.25
  pruned columns 5, 3, 6, 2, 7, 1
  → -10.25
  MIN · column 2
    MAX · column 4
    value -10.25
  pruned columns 5, 3, 6, 2, 7, 1
  → -10.25
  MIN · column 7
    MAX · column 4
    value -10.25
  pruned columns 5, 3, 6, 2, 7, 1
  → -10.25
  MIN · column 1
    MAX · column 4
    value -10.25
  pruned columns 5, 3, 6, 2, 7, 1
  → -10.25
→ -8.46429
```

---

## 4. Performance & Difficulty Analysis Across `K`

### 4.1 Live Browser Full Games (42 Discs, `K = 1, 4, 7, 8`)
Played end-to-end against the Flask + Alpha-Beta AI (`http://127.0.0.1:5000`, 21 turns per game):

| Depth `K` | Outcome | Score (Human – AI) | Final Heuristic | Peak Nodes | Total Nodes | Peak Turn Time | Total AI Time |
|---:|---|---:|---:|---:|---:|---:|---:|
| `1` | Computer Wins | `5 – 11` | `+6000` | 8 | 111 | 0.000s | 0.000s |
| `4` | Computer Wins | `3 – 10` | `+7000` | 406 | 2,836 | 0.006s | 0.045s |
| `7` | Computer Wins | `4 – 5` | `+1000` | 30,247 | 100,557 | 0.416s | 1.428s |
| `8` | Computer Wins | `2 – 3` | `+1000` | 37,751 | 232,243 | 0.540s | 3.258s |


### 4.3 Observations
- **Center-first move ordering impact:** Searching `MOVE_ORDER` (`[3, 2, 4, 1, 5, 0, 6]`) cut `K=8` total nodes from `1,033,059` (`30.776s`) down to `232,243` (`3.258s`), nearly **9.4× faster**.
- **Exponential growth:** Even with Alpha-Beta + `MOVE_ORDER`, total nodes still scale ~`3–4×` per ply (`2,836` at `K=4` → `100,557` at `K=7` → `232,243` at `K=8`).

---

## 6. Screenshots

### Welcome & Modified Rules Modal
![Welcome Modal](report_assets/welcome_modal.png)

### Mid-Game 3D Board (`K = 4`, Move 6)
![Mid-Game 3D Board](report_assets/midgame_k4.png)

### Minimax Search Tree Inspector (`K = 4`, Move 6)
![Minimax Search Tree Inspector](report_assets/tree_inspector_k4.png)

### Game Over Modal (`K = 4`, Full 42-Disc Board)
![Game Over Modal](report_assets/gameover_k4.png)
