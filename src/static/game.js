import { Connect4Board3D } from "./board3d.js";
import { SoundEngine } from "./audio.js";

const EMPTY = 0;
const AI_RESPONSE_DELAY_MS = 450;
const GAMEOVER_MODAL_DELAY_MS = 550;

const appEl = document.getElementById("app");
const ROWS = Number(appEl.dataset.rows) || 6;
const COLS = Number(appEl.dataset.cols) || 7;

const dom = {
  depthSelect: document.getElementById("depth-select"),
  colorToggle: document.getElementById("color-toggle"),
  rulesBtn: document.getElementById("rules-btn"),
  soundToggleBtn: document.getElementById("sound-toggle-btn"),
  newGameBtn: document.getElementById("new-game-btn"),
  treeToggleBtn: document.getElementById("tree-toggle-btn"),
  treeCountBadge: document.getElementById("tree-count-badge"),
  statusBanner: document.getElementById("status-banner"),
  statusText: document.getElementById("status-text"),
  humanFours: document.getElementById("human-fours"),
  computerFours: document.getElementById("computer-fours"),
  heuristicChip: document.querySelector(".metric-heuristic"),
  heuristicScore: document.getElementById("heuristic-score"),
  nodesCount: document.getElementById("nodes-count"),
  searchTime: document.getElementById("search-time"),
  errorBanner: document.getElementById("error-banner"),
  errorText: document.getElementById("error-text"),
  errorDismiss: document.getElementById("error-dismiss"),
  arena: document.getElementById("arena"),
  boardCanvas: document.getElementById("board-canvas"),
  resetCameraBtn: document.getElementById("reset-camera-btn"),
  treeDrawer: document.getElementById("tree-drawer"),
  treePrevBtn: document.getElementById("tree-prev-btn"),
  treeNextBtn: document.getElementById("tree-next-btn"),
  treeTurnLabel: document.getElementById("tree-turn-label"),
  treeMeta: document.getElementById("tree-meta"),
  treeBody: document.getElementById("tree-body"),
  treeExpandBtn: document.getElementById("tree-expand-btn"),
  copyTraceBtn: document.getElementById("copy-trace-btn"),
  closeTreeBtn: document.getElementById("close-tree-btn"),
  welcomeModal: document.getElementById("welcome-modal"),
  welcomePlayBtn: document.getElementById("welcome-play-btn"),
  welcomeSkipCheck: document.getElementById("welcome-skip-check"),
  gameoverModal: document.getElementById("gameover-modal"),
  gameoverTitle: document.getElementById("gameover-title"),
  gameoverSubtitle: document.getElementById("gameover-subtitle"),
  gameoverHuman: document.getElementById("gameover-human"),
  gameoverComputer: document.getElementById("gameover-computer"),
  gameoverTreeBtn: document.getElementById("gameover-tree-btn"),
  gameoverPlayBtn: document.getElementById("gameover-play-btn"),
};

const state = {
  grid: [],
  heights: new Array(COLS).fill(0),
  started: false,
  full: false,
  busy: false,
  depth: Number(dom.depthSelect.value) || 4,
  humanColor: "red",
  lastMoves: [],
  history: [],
  treeIndex: -1,
  treeExpandedAll: false,
  totalFours: 0,
};

let board3d = null;
const sound = new SoundEngine();

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function init3DBoard() {
  try {
    board3d = new Connect4Board3D({
      canvas: dom.boardCanvas,
      container: dom.arena,
      rows: ROWS,
      cols: COLS,
      onColumnSelect: handleMove,
      onColumnHover: () => sound.playHoverTick(),
      onDiscLand: (info) => sound.playDiscLand(info),
    });
  } catch (err) {
    showError(`Unable to initialize 3D WebGL board: ${err.message}`);
  }
}

function showError(message) {
  dom.errorText.textContent = message;
  dom.errorBanner.hidden = false;
}

function clearError() {
  dom.errorBanner.hidden = true;
  dom.errorText.textContent = "";
}

function setHumanColor(color) {
  state.humanColor = color === "yellow" ? "yellow" : "red";
  appEl.dataset.humanColor = state.humanColor;
  board3d?.setHumanColor(state.humanColor);

  for (const btn of dom.colorToggle.querySelectorAll(".cpick")) {
    const active = btn.dataset.color === state.humanColor;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
}

function updateColorLock() {
  const locked = state.started;
  for (const btn of dom.colorToggle.querySelectorAll(".cpick")) {
    btn.disabled = locked;
    btn.title = locked ? "Finish or reset the game to change disc color" : "";
  }
}

function setBusy(isBusy, statusMessage) {
  state.busy = isBusy;
  dom.newGameBtn.disabled = isBusy;
  dom.depthSelect.disabled = isBusy;
  dom.statusBanner.classList.toggle("is-thinking", isBusy);
  if (statusMessage) {
    dom.statusText.textContent = statusMessage;
  }
  updateColumnStates();
}

function updateColumnStates() {
  const canPlay = !state.busy && !state.full;
  board3d?.setPlayable(canPlay, state.heights);
}

function findConnectedFours(grid) {
  const highlighted = new Set();
  if (!grid.length) return highlighted;

  const directions = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const player = grid[r][c];
      if (player === EMPTY) continue;
      for (const [dr, dc] of directions) {
        const rEnd = r + 3 * dr;
        const cEnd = c + 3 * dc;
        if (rEnd < 0 || rEnd >= ROWS || cEnd < 0 || cEnd >= COLS) continue;
        if (
          grid[r + dr][c + dc] === player &&
          grid[r + 2 * dr][c + 2 * dc] === player &&
          grid[r + 3 * dr][c + 3 * dc] === player
        ) {
          for (let k = 0; k < 4; k += 1) {
            highlighted.add(`${r + k * dr},${c + k * dc}`);
          }
        }
      }
    }
  }
  return highlighted;
}

function parseTraceTree(trace) {
  const roots = [];
  const stack = [];
  let nextId = 0;

  for (const item of trace) {
    const depth = item.depth || 0;
    const text = item.text || "";

    if (text.startsWith("MAX") || text.startsWith("MIN")) {
      const kind = text.slice(0, 3);
      const colMatch = text.match(/column\s+(\d+)/);
      const node = {
        id: `n${nextId++}`,
        type: "branch",
        kind,
        col: colMatch ? `Col ${colMatch[1]}` : "Root",
        depth,
        returnValue: null,
        expanded: depth <= 1,
        children: [],
      };

      while (stack.length && stack[stack.length - 1].depth >= depth) {
        stack.pop();
      }
      if (stack.length) {
        stack[stack.length - 1].children.push(node);
      } else {
        roots.push(node);
      }
      stack.push(node);
    } else if (text.startsWith("→")) {
      const value = text.slice(1).trim();
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].depth === depth && stack[i].returnValue === null) {
          stack[i].returnValue = value;
          break;
        }
      }
    } else if (text.startsWith("value")) {
      const leaf = { id: `n${nextId++}`, type: "leaf", value: text.slice(5).trim(), depth };
      if (stack.length) {
        stack[stack.length - 1].children.push(leaf);
      } else {
        roots.push(leaf);
      }
    } else if (text.startsWith("pruned")) {
      const pruned = { id: `n${nextId++}`, type: "pruned", text: text.slice(6).trim(), depth };
      if (stack.length) {
        stack[stack.length - 1].children.push(pruned);
      } else {
        roots.push(pruned);
      }
    } else {
      const omitted = { id: `n${nextId++}`, type: "omitted", text, depth };
      if (stack.length) {
        stack[stack.length - 1].children.push(omitted);
      } else {
        roots.push(omitted);
      }
    }
  }

  return roots;
}

function setAllExpanded(nodes, expanded) {
  for (const n of nodes) {
    if (n.type === "branch") {
      n.expanded = expanded;
      if (n.children.length) setAllExpanded(n.children, expanded);
    }
  }
}

function renderSvgTree(roots) {
  const SLOT_W = 116;
  const LEVEL_H = 86;
  const PAD_X = 28;
  const PAD_Y = 24;

  let leafIndex = 0;
  let maxDepth = 0;
  const visibleNodes = [];
  const edges = [];

  function layout(node, level) {
    maxDepth = Math.max(maxDepth, level);
    const isBranch = node.type === "branch";
    const w = isBranch ? 104 : 88;
    const h = isBranch ? 44 : 30;
    const visibleChildren = isBranch && node.expanded ? node.children : [];

    let x;
    if (!visibleChildren.length) {
      x = PAD_X + leafIndex * SLOT_W + SLOT_W / 2;
      leafIndex += 1;
    } else {
      const childCoords = visibleChildren.map((c) => layout(c, level + 1));
      x = (childCoords[0].x + childCoords[childCoords.length - 1].x) / 2;
      for (const c of childCoords) {
        edges.push({
          x1: x,
          y1: PAD_Y + level * LEVEL_H + h / 2,
          x2: c.x,
          y2: c.y - c.h / 2,
          pruned: c.node.type === "pruned",
        });
      }
    }

    const y = PAD_Y + level * LEVEL_H;
    const item = { node, x, y, w, h };
    visibleNodes.push(item);
    return item;
  }

  for (const r of roots) {
    layout(r, 0);
  }

  const svgW = Math.max(360, PAD_X * 2 + leafIndex * SLOT_W);
  const svgH = PAD_Y * 2 + maxDepth * LEVEL_H + 56;
  const NS = "http://www.w3.org/2000/svg";

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "tree-svg");
  svg.setAttribute("width", String(svgW));
  svg.setAttribute("height", String(svgH));
  svg.setAttribute("viewBox", `0 0 ${svgW} ${svgH}`);

  for (const e of edges) {
    const midY = (e.y1 + e.y2) / 2;
    const path = document.createElementNS(NS, "path");
    path.setAttribute("class", e.pruned ? "tree-edge tree-edge-pruned" : "tree-edge");
    path.setAttribute("d", `M ${e.x1} ${e.y1} C ${e.x1} ${midY}, ${e.x2} ${midY}, ${e.x2} ${e.y2}`);
    svg.appendChild(path);
  }

  for (const item of visibleNodes) {
    const { node, x, y, w, h } = item;
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "tree-svg-node");

    const rect = document.createElementNS(NS, "rect");
    rect.setAttribute("x", String(x - w / 2));
    rect.setAttribute("y", String(y - h / 2));
    rect.setAttribute("width", String(w));
    rect.setAttribute("height", String(h));
    rect.setAttribute("rx", "8");

    if (node.type === "branch") {
      rect.setAttribute(
        "class",
        node.kind === "MAX" ? "tree-svg-kind-max" : "tree-svg-kind-min"
      );
      g.appendChild(rect);

      const topText = document.createElementNS(NS, "text");
      topText.setAttribute("class", "tree-svg-label");
      topText.setAttribute("x", String(x));
      topText.setAttribute("y", String(y - 8));
      topText.textContent = `${node.kind} · ${node.col}`;
      g.appendChild(topText);

      const botText = document.createElementNS(NS, "text");
      botText.setAttribute("class", "tree-svg-sub");
      botText.setAttribute("x", String(x));
      botText.setAttribute("y", String(y + 10));
      const ret = node.returnValue !== null ? `→ ${node.returnValue}` : "…";
      const suffix = !node.expanded && node.children.length ? ` (+${node.children.length})` : "";
      botText.textContent = `${ret}${suffix}`;
      g.appendChild(botText);

      if (node.children.length) {
        g.addEventListener("click", () => {
          node.expanded = !node.expanded;
          renderActiveTree();
        });
      }
    } else {
      const kindClass =
        node.type === "leaf"
          ? "tree-svg-kind-leaf"
          : node.type === "pruned"
          ? "tree-svg-kind-pruned"
          : "tree-svg-kind-omitted";
      rect.setAttribute("class", kindClass);
      g.appendChild(rect);

      const label = document.createElementNS(NS, "text");
      label.setAttribute("class", "tree-svg-label");
      label.setAttribute("x", String(x));
      label.setAttribute("y", String(y));
      label.textContent =
        node.type === "leaf"
          ? `val ${node.value}`
          : node.type === "pruned"
          ? `✂ ${node.text.replace(/^columns?\s+/, "c")}`
          : "…";
      g.appendChild(label);
    }

    svg.appendChild(g);
  }

  return svg;
}

function renderActiveTree() {
  const total = state.history.length;
  dom.treeCountBadge.textContent = String(total);

  if (!total || state.treeIndex < 0 || state.treeIndex >= total) {
    dom.treeTurnLabel.textContent = "No moves yet";
    dom.treeMeta.textContent = `K=${state.depth} · α-β`;
    dom.treePrevBtn.disabled = true;
    dom.treeNextBtn.disabled = true;
    dom.treeExpandBtn.disabled = true;
    dom.copyTraceBtn.disabled = true;
    dom.treeBody.innerHTML =
      '<p class="tree-empty">Drop a disc to see the AI\'s search.</p>';
    return;
  }

  const entry = state.history[state.treeIndex];
  if (!entry.parsedRoots) {
    entry.parsedRoots = parseTraceTree(entry.trace || []);
  }

  dom.treeTurnLabel.textContent = `Move ${entry.turn} / ${total} · You Col ${entry.humanCol} → AI Col ${entry.computerCol}`;
  dom.treeMeta.textContent = `K=${entry.depth} · ${entry.nodes.toLocaleString()} nodes · ${entry.seconds}s`;

  dom.treePrevBtn.disabled = state.treeIndex <= 0;
  dom.treeNextBtn.disabled = state.treeIndex >= total - 1;
  dom.treeExpandBtn.disabled = entry.trace.length === 0;
  dom.treeExpandBtn.textContent = state.treeExpandedAll ? "Collapse" : "Expand All";
  dom.copyTraceBtn.disabled = entry.trace.length === 0;

  if (!entry.parsedRoots.length) {
    dom.treeBody.innerHTML = '<p class="tree-empty">No search events recorded for this move.</p>';
    return;
  }

  dom.treeBody.innerHTML = "";
  dom.treeBody.appendChild(renderSvgTree(entry.parsedRoots));
}

function formatHeuristic(score) {
  const num = Math.round((Number(score) || 0) * 100) / 100;
  if (num > 0) return `+${num}`;
  return String(num);
}

function announceGameOver(humanFours, computerFours) {
  let title = "It's a Draw!";
  let subtitle = "Both players finished with the same number of Connect-4s.";
  let outcome = "draw";

  if (humanFours > computerFours) {
    title = "You Win!";
    subtitle = `You outscored the AI ${humanFours} to ${computerFours}.`;
    outcome = "win";
  } else if (computerFours > humanFours) {
    title = "Computer Wins";
    subtitle = `The AI outscored you ${computerFours} to ${humanFours}.`;
    outcome = "loss";
  }

  dom.gameoverTitle.textContent = title;
  dom.gameoverSubtitle.textContent = subtitle;
  dom.gameoverHuman.textContent = String(humanFours);
  dom.gameoverComputer.textContent = String(computerFours);

  sound.playGameEnd(outcome);
  dom.gameoverModal.showModal();
}

function applySnapshot(data, isNewGame = false, { skipBoardSync = false } = {}) {
  state.grid = data.grid || [];
  state.heights = data.heights || new Array(COLS).fill(0);
  state.full = Boolean(data.full);
  state.depth = data.depth || state.depth;
  state.lastMoves = data.last_moves || [];

  dom.depthSelect.value = String(state.depth);
  dom.statusText.textContent = state.full
    ? "Game over"
    : state.started
    ? "Your turn"
    : "Choose color · drop a disc";
  dom.statusBanner.classList.toggle("is-complete", state.full);

  const humanFours = Number(data.human_fours ?? 0);
  const computerFours = Number(data.computer_fours ?? 0);
  const nextTotalFours = humanFours + computerFours;
  if (!isNewGame && nextTotalFours > state.totalFours) {
    sound.playConnectFour();
  }
  state.totalFours = nextTotalFours;

  dom.humanFours.textContent = String(humanFours);
  dom.computerFours.textContent = String(computerFours);

  const score = Number(data.score) || 0;
  dom.heuristicScore.textContent = formatHeuristic(score);
  dom.heuristicChip.classList.toggle("is-computer-favored", score > 0);
  dom.heuristicChip.classList.toggle("is-human-favored", score < 0);

  if (isNewGame) {
    dom.nodesCount.textContent = "—";
    dom.searchTime.textContent = "—";
  } else if (typeof data.nodes === "number") {
    dom.nodesCount.textContent = data.nodes.toLocaleString();
    dom.searchTime.textContent = `${data.seconds ?? 0}s`;
  }

  if (!isNewGame && state.lastMoves.length === 2 && data.trace) {
    const [humanMove, computerMove] = state.lastMoves;
    state.history.push({
      turn: state.history.length + 1,
      humanCol: humanMove.column + 1,
      computerCol: computerMove.column + 1,
      depth: state.depth,
      nodes: data.nodes ?? 0,
      seconds: data.seconds ?? 0,
      trace: data.trace,
    });
    state.treeIndex = state.history.length - 1;
  }

  if (!skipBoardSync) {
    const connectedCells = findConnectedFours(state.grid);
    board3d?.syncBoard(state.grid, state.lastMoves, connectedCells);
  }
  renderActiveTree();
  updateColumnStates();

  if (state.full) {
    setTimeout(() => announceGameOver(humanFours, computerFours), GAMEOVER_MODAL_DELAY_MS);
  }
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

function resetToPreGame() {
  clearError();
  state.started = false;
  state.full = false;
  state.totalFours = 0;
  state.grid = Array.from({ length: ROWS }, () => new Array(COLS).fill(EMPTY));
  state.heights = new Array(COLS).fill(0);
  state.lastMoves = [];
  state.history = [];
  state.treeIndex = -1;
  state.treeExpandedAll = false;

  updateColorLock();
  applySnapshot(
    {
      grid: state.grid,
      heights: state.heights,
      full: false,
      depth: Number(dom.depthSelect.value) || 4,
      human_fours: 0,
      computer_fours: 0,
      score: 0,
      trace: [],
    },
    true
  );
}

async function ensureGameStarted() {
  if (state.started) return;
  const depth = parseInt(dom.depthSelect.value, 10);
  if (!Number.isInteger(depth) || depth < 1) {
    throw new Error("Search depth K must be an integer >= 1.");
  }
  await postJson("/new-game", { depth });
  state.started = true;
  updateColorLock();
}

async function handleMove(col) {
  if (state.busy || state.full) return;
  const humanRow = state.heights[col] || 0;
  if (humanRow >= ROWS) {
    showError(`Column ${col + 1} is full. Choose another column.`);
    return;
  }

  clearError();
  setBusy(true, "AI is thinking…");

  // Drop the human disc immediately so high-K AI search doesn't block the player's move.
  const optimisticGrid = state.grid.map((row) => row.slice());
  optimisticGrid[humanRow][col] = 2;
  const humanMove = { row: humanRow, column: col, player: 2 };
  board3d?.syncBoard(
    optimisticGrid,
    [humanMove],
    findConnectedFours(optimisticGrid)
  );
  const droppedAt = performance.now();

  try {
    await ensureGameStarted();
    const data = await postJson("/move", { column: col });
    const moves = data.last_moves || [];

    if (moves.length === 2) {
      const [, computerMove] = moves;
      const elapsed = performance.now() - droppedAt;
      if (elapsed < AI_RESPONSE_DELAY_MS) {
        await delay(AI_RESPONSE_DELAY_MS - elapsed);
      }
      const connectedCells = findConnectedFours(data.grid);
      board3d?.syncBoard(data.grid, [computerMove], connectedCells);
      applySnapshot(data, false, { skipBoardSync: true });
    } else {
      applySnapshot(data, false, { skipBoardSync: true });
    }
  } catch (err) {
    board3d?.syncBoard(
      state.grid,
      state.lastMoves,
      findConnectedFours(state.grid)
    );
    showError(err.message || "Move failed. Please try again.");
    dom.statusText.textContent = state.started ? "Your turn" : "Choose color · drop a disc";
  } finally {
    setBusy(false);
  }
}

function setDrawerOpen(isOpen) {
  dom.treeDrawer.hidden = !isOpen;
  dom.treeToggleBtn.setAttribute("aria-expanded", String(isOpen));
}

function bindEvents() {
  const unlockAudio = () => sound.unlockAndStartMusic();
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  document.addEventListener("keydown", unlockAudio, { once: true });

  dom.rulesBtn.addEventListener("click", () => {
    dom.welcomeModal.showModal();
  });

  dom.welcomePlayBtn.addEventListener("click", () => {
    if (dom.welcomeSkipCheck.checked) {
      localStorage.setItem("connect4_skip_welcome", "1");
    } else {
      localStorage.removeItem("connect4_skip_welcome");
    }
    dom.welcomeModal.close();
    sound.unlockAndStartMusic();
  });

  dom.welcomeModal.addEventListener("click", (event) => {
    if (event.target === dom.welcomeModal) {
      dom.welcomeModal.close();
    }
  });

  dom.gameoverTreeBtn.addEventListener("click", () => {
    dom.gameoverModal.close();
    if (state.history.length) {
      state.treeIndex = 0;
      renderActiveTree();
    }
    setDrawerOpen(true);
  });

  dom.gameoverPlayBtn.addEventListener("click", () => {
    dom.gameoverModal.close();
    sound.playNewGame();
    resetToPreGame();
  });

  dom.soundToggleBtn.addEventListener("click", () => {
    const isMuted = sound.toggleMute();
    dom.soundToggleBtn.classList.toggle("is-muted", isMuted);
    dom.soundToggleBtn.setAttribute("aria-pressed", String(!isMuted));
    dom.soundToggleBtn.setAttribute("aria-label", isMuted ? "Unmute sound" : "Mute sound");
  });

  dom.newGameBtn.addEventListener("click", () => {
    sound.playNewGame();
    resetToPreGame();
  });

  dom.depthSelect.addEventListener("change", () => {
    const parsed = parseInt(dom.depthSelect.value, 10);
    if (!Number.isInteger(parsed) || parsed < 1) {
      dom.depthSelect.value = String(state.depth);
      showError("Search depth K must be an integer >= 1.");
      return;
    }
    clearError();
    if (state.started) {
      resetToPreGame();
    } else {
      state.depth = parsed;
      renderActiveTree();
    }
  });

  dom.errorDismiss.addEventListener("click", clearError);
  dom.resetCameraBtn.addEventListener("click", () => board3d?.resetCamera());

  dom.colorToggle.addEventListener("click", (event) => {
    if (state.started) return;
    const btn = event.target.closest(".cpick");
    if (!btn || btn.disabled) return;
    setHumanColor(btn.dataset.color);
  });

  dom.treeToggleBtn.addEventListener("click", () => {
    setDrawerOpen(dom.treeDrawer.hidden);
  });

  dom.closeTreeBtn.addEventListener("click", () => {
    setDrawerOpen(false);
  });

  dom.treePrevBtn.addEventListener("click", () => {
    if (state.treeIndex > 0) {
      state.treeIndex -= 1;
      renderActiveTree();
    }
  });

  dom.treeNextBtn.addEventListener("click", () => {
    if (state.treeIndex < state.history.length - 1) {
      state.treeIndex += 1;
      renderActiveTree();
    }
  });

  dom.treeExpandBtn.addEventListener("click", () => {
    state.treeExpandedAll = !state.treeExpandedAll;
    const entry = state.history[state.treeIndex];
    if (entry?.parsedRoots) {
      setAllExpanded(entry.parsedRoots, state.treeExpandedAll);
    }
    renderActiveTree();
  });

  dom.copyTraceBtn.addEventListener("click", async () => {
    const entry = state.history[state.treeIndex];
    if (!entry?.trace?.length) return;
    const text = entry.trace
      .map((item) => `${"  ".repeat(item.depth || 0)}${item.text}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      const prev = dom.copyTraceBtn.textContent;
      dom.copyTraceBtn.textContent = "Copied";
      setTimeout(() => {
        dom.copyTraceBtn.textContent = prev;
      }, 1400);
    } catch {
      showError("Clipboard access denied.");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (dom.welcomeModal.open || dom.gameoverModal.open) return;
    if (
      event.target.tagName === "INPUT" ||
      event.target.tagName === "SELECT" ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return;
    }
    const num = Number(event.key);
    if (num >= 1 && num <= COLS) {
      handleMove(num - 1);
    }
  });
}

init3DBoard();
bindEvents();
resetToPreGame();

if (localStorage.getItem("connect4_skip_welcome") !== "1") {
  dom.welcomeModal.showModal();
}
