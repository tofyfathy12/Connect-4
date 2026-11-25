from config import ROWS, COLS, EMPTY, MOVE_ORDER


def build_windows():
    windows = []
    for row in range(ROWS):
        start = 0
        while start + 4 <= COLS:
            window = []
            for i in range(start, start + 4):
                window.append((row, i))
            start += 1
            windows.append(window)
    for col in range(COLS):
        start = 0
        while start + 4 <= ROWS:
            window = []
            for i in range(start, start + 4):
                window.append((i, col))
            start += 1
            windows.append(window)
    
    for i in range(ROWS - 3):
        for j in range(COLS):
            window = []
            if j + 3 < COLS:
                window = [(i + k, j + k) for k in range(4)]
            else:
                break
            windows.append(window)
    for i in range(ROWS - 3):
        for j in range(COLS - 1, -1, -1):
            window = []
            if j - 3 >= 0:
                window = [(i + k, j - k) for k in range(4)]
            else:
                break
            windows.append(window)
    
    T = min(ROWS, COLS) - 3
    if "__main__" == __name__:
        print("length = " + str(len(windows)))
        print("compared to: " + str((ROWS - 3) * COLS + (COLS - 3) * ROWS + 2 * T * (T + 1)))
    assert len(windows) == (ROWS - 3) * COLS + (COLS - 3) * ROWS + 2 * T * (T + 1) # ROWS = 6, COLS = 7 --> 69
    return windows

WINDOWS = build_windows()


class Board:
    def __init__(self):
        self.grid = [[EMPTY] * COLS for _ in range(ROWS)]  # grid[row][col], row 0 = bottom
        self.heights = [0] * COLS

    def valid_moves(self):
        return [c for c in MOVE_ORDER if self.heights[c] < ROWS]

    def drop(self, col, player):
        row = self.heights[col]
        self.heights[col] += 1
        self.grid[row][col] = player

    def undo(self, col):
        self.heights[col] -= 1
        row = self.heights[col]
        self.grid[row][col] = EMPTY

    def is_full(self):
        return all(h == ROWS for h in self.heights)

    def disc_count(self):
        return sum(self.heights)

    def count_fours(self, player):
        count = 0
        for window in WINDOWS:
            count += all([self.grid[i][j] == player for i, j in window])
        return count

    def __str__(self):
        raise NotImplementedError
    
    

if "__main__" == __name__:
    for window in WINDOWS:
        print(window)
