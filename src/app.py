import os

from flask import Flask, jsonify, render_template, request, session

from board import Board
from config import COLS, COMPUTER, HUMAN, PRINT_DEPTH, ROWS
from evaluation import evaluate
from search import Searcher

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY") or os.urandom(32)


class SearchTrace:
    def __init__(self):
        self.lines = []
        self.omitted = 0

    def add(self, depth, text):
        # print(f"{'  ' * depth}{text}")
        if len(self.lines) < 700:
            self.lines.append({"depth": depth, "text": text})
        else:
            self.omitted += 1

    def enter(self, kind, depth, col, alpha, beta):
        if depth <= PRINT_DEPTH:
            move = "" if col is None else f" · column {col + 1}"
            self.add(depth, f"{kind}{move}")

    def leaf(self, depth, value, board):
        self.add(depth, f"value {value:g}")

    def exit(self, depth, value):
        if depth <= PRINT_DEPTH:
            self.add(depth, f"→ {value:g}")

    def pruned(self, depth, moves):
        if depth <= PRINT_DEPTH and moves:
            self.add(depth, f"pruned columns {', '.join(str(c + 1) for c in moves)}")


def current_board():
    board = Board()
    for col in range(COLS):
        for row in range(session.get("heights", [0] * COLS)[col]):
            board.drop(col, session["grid"][row][col])
    return board


def snapshot(board, depth, trace=None, message="Your turn"):
    human_fours = board.count_fours(HUMAN)
    computer_fours = board.count_fours(COMPUTER)
    full = board.is_full()
    if full:
        message = "Board full · " + ("Draw" if human_fours == computer_fours else "You win" if human_fours > computer_fours else "Computer wins")
    return {
        "grid": board.grid,
        "heights": board.heights,
        "score": evaluate(board),
        "human_fours": human_fours,
        "computer_fours": computer_fours,
        "full": full,
        "message": message,
        "depth": depth,
        "trace": trace or [],
    }


@app.get("/")
def index():
    return render_template("index.html", rows=ROWS, cols=COLS)


@app.post("/new-game")
def new_game():
    data = request.get_json(silent=True) or {}
    try:
        depth = int(data.get("depth", 4))
    except (TypeError, ValueError):
        return jsonify(error="Choose a search depth K >= 1."), 400
    if depth < 1:
        return jsonify(error="Choose a search depth K >= 1."), 400
    board = Board()
    session["grid"] = board.grid
    session["heights"] = board.heights
    session["depth"] = depth
    return jsonify(snapshot(board, depth, message="Your turn · choose a column"))


@app.post("/move")
def move():
    if "grid" not in session:
        return jsonify(error="Start a new game first."), 400
    data = request.get_json(silent=True) or {}
    try:
        col = int(data.get("column"))
    except (TypeError, ValueError):
        return jsonify(error="Choose a valid column."), 400
    board = current_board()
    if not 0 <= col < COLS or col not in board.valid_moves():
        return jsonify(error="That column is full. Choose another."), 400
    human_row = board.heights[col]
    board.drop(col, HUMAN)
    if board.is_full():
        session["grid"], session["heights"] = board.grid, board.heights
        result = snapshot(board, session["depth"], message="Board full")
        result["last_moves"] = [{"row": human_row, "column": col, "player": HUMAN}]
        return jsonify(result)

    trace = SearchTrace()
    computer_col, _, nodes, seconds = Searcher(session["depth"], logger=trace).choose_move(board)
    computer_row = board.heights[computer_col]
    board.drop(computer_col, COMPUTER)
    session["grid"], session["heights"] = board.grid, board.heights
    result = snapshot(board, session["depth"], trace.lines, "Computer moved · your turn")
    if trace.omitted:
        result["trace"].append({"depth": 0, "text": f"{trace.omitted} more search events omitted"})
    result.update(
        nodes=nodes,
        seconds=round(seconds, 3),
        last_moves=[
            {"row": human_row, "column": col, "player": HUMAN},
            {"row": computer_row, "column": computer_col, "player": COMPUTER},
        ],
    )
    return jsonify(result)


if __name__ == "__main__":
    app.run()
