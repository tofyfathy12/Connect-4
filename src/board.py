from config import ROWS, COLS, EMPTY

def build_windows():
    raise NotImplementedError

WINDOWS = build_windows()


class Board:
    def __init__(self):
        self.grid = [[EMPTY] * COLS for _ in range(ROWS)]  # grid[row][col], row 0 = bottom
        self.heights = [0] * COLS

    def valid_moves(self):
        return [i for i in self.heights if self.heights[i] < ROWS]

    def drop(self, col, player):
        row = self.heights[col]
        self.heights[col] += 1
        self.grid[row][col] = player

    def undo(self, col):
        row = self.heights[col]
        self.heights[col] -= 1
        self.grid[row][col] = EMPTY

    def is_full(self):
        return len([i for i in self.heights if self.heights[i] == ROWS]) == COLS

    def disc_count(self):
        return sum(self.heights)

    def count_fours(self, player):
        raise NotImplementedError

    def __str__(self):
        raise NotImplementedError
