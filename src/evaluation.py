from config import COMPUTER, HUMAN, TERMINAL_WEIGHT, ROWS, COLS
import board as board_module

def weights(disc_count):
    """Phase-dependent weights. These will be Tuned later."""
    t = disc_count / 42
    w_fours = 100
    w_threes = 8 * (1 - t) + 3 * t
    w_twos = 3 * (1 - t) + 0.5 * t
    w_center = 4 * (1 - t) + 0 * t
    return w_twos, w_threes, w_fours, w_center

def evaluate(board):
    if board.is_full():
        return TERMINAL_WEIGHT * (board.count_fours(COMPUTER) - board.count_fours(HUMAN))
    else:
        w = weights(board.disc_count())

        human_totals, computer_totals = [0,0,0,0], [0,0,0,0] # twos, threes, fours, center
        for window in board_module.WINDOWS:
            human_pieces, computer_pieces = 0,0
            for row, col in window:
                piece = board.grid[row][col]
                if piece == COMPUTER:
                    computer_pieces += 1
                elif piece == HUMAN:
                    human_pieces += 1

            if human_pieces == 0 and computer_pieces > 1:
                computer_totals[computer_pieces - 2] += 1
            if computer_pieces == 0 and human_pieces > 1:
                human_totals[human_pieces - 2] += 1

        for i in range(ROWS):
            mid = COLS // 2
            if board.grid[i][mid] == COMPUTER:
                computer_totals[3] += 1
            elif board.grid[i][mid] == HUMAN:
                human_totals[3] += 1

        score = 0
        for i in range(4):
            score += w[i] * (computer_totals[i] - human_totals[i])

    return score
