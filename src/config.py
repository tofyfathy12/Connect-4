"""Shared constants"""

ROWS, COLS = 6, 7
EMPTY, COMPUTER, HUMAN = 0, 1, 2

# Trying center first usually prunes far more.
MOVE_ORDER = [3, 2, 4, 1, 5, 0, 6]
# MOVE_ORDER_2 = [3, 4, 2, 5, 1, 6, 0]

TERMINAL_WEIGHT = 1000

INF = float("inf")

PRINT_DEPTH = 3
