import time
from config import COMPUTER, HUMAN, INF
from evaluation import evaluate


class Searcher:
    def __init__(self, K, use_pruning=True, logger=None):
        self.K = K
        self.use_pruning = use_pruning
        self.logger = logger
        self.nodes = 0

    def _is_leaf(self, board, depth):
        return board.is_full() or depth == self.K

    def max_value(self, board, depth, alpha, beta, col=None):
        self.nodes += 1
        if self.logger:
            self.logger.enter("MAX", depth, col, alpha, beta)

        if self._is_leaf(board, depth):
            v = evaluate(board)
            if self.logger:
                self.logger.leaf(depth, v, board)
            return v

        v = -INF
        moves = board.valid_moves()
        for i, c in enumerate(moves):
            board.drop(c, COMPUTER)
            v = max(v, self.min_value(board, depth + 1, alpha, beta, c))
            board.undo(c)
            alpha = max(alpha, v)
            if self.use_pruning and v >= beta:
                if self.logger:
                    self.logger.pruned(depth, moves[i + 1:])
                break
        if self.logger:
            self.logger.exit(depth, v)
        return v

    def min_value(self, board, depth, alpha, beta, col=None):
        self.nodes += 1
        if self.logger:
            self.logger.enter("MIN", depth, col, alpha, beta)

        if self._is_leaf(board, depth):
            v = evaluate(board)
            if self.logger:
                self.logger.leaf(depth, v, board)
            return v

        v = INF
        moves = board.valid_moves()
        for i, c in enumerate(moves):
            board.drop(c, HUMAN)
            v = min(v, self.max_value(board, depth + 1, alpha, beta, c))
            board.undo(c)
            beta = min(beta, v)
            if self.use_pruning and v <= alpha:
                if self.logger:
                    self.logger.pruned(depth, moves[i + 1:])
                break
        if self.logger:
            self.logger.exit(depth, v)
        return v

    def choose_move(self, board):
        self.nodes = 1
        start = time.perf_counter()
        if self.logger:
            self.logger.enter("MAX", 0, None, -INF, INF)

        alpha, beta = -INF, INF
        best_col, best_v = None, -INF
        for c in board.valid_moves():
            board.drop(c, COMPUTER)
            v = self.min_value(board, 1, alpha, beta, c)
            board.undo(c)
            if v > best_v: # strict > keeps the first on ties
                best_col, best_v = c, v
            alpha = max(alpha, best_v)

        if self.logger:
            self.logger.exit(0, best_v)
        return best_col, best_v, self.nodes, time.perf_counter() - start
