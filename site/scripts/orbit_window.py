"""Reject incomplete observation windows, including gaps at OEM maneuvers."""
from bisect import bisect_right
from math import isfinite


def covers(rows, now):
    if not rows or len(rows) < 2:
        return False
    for i, row in enumerate(rows):
        if len(row) not in (7, 8) or not all(map(isfinite, row)):
            return False
        if i and row[0] < rows[i-1][0]:
            return False
    i = bisect_right(rows, now, key=lambda row: row[0])
    return (0 < i < len(rows) and rows[i-1][7:] == rows[i][7:]
            and rows[i-1][0] < rows[i][0])
