"""The C++ simulator (lib.cpp) as seen from Python."""
import ctypes as C
import pathlib
import subprocess

import numpy as np

HERE = pathlib.Path(__file__).parent
subprocess.run(["make", "-s"], cwd=HERE, check=True)
lib = C.CDLL(str(HERE / "libmerge.so"))
lib.weight_count.restype = C.c_int64
FEATURES, MAX_ACTIVE, WEIGHTS = lib.feature_count(), lib.max_active(), lib.weight_count()
COLUMNS = ["moves", "best", "score", "hammers", "swaps", "coins", "chain_coins"]


def ptr(a, t):
    return a.ctypes.data_as(C.POINTER(t))


def set_weights(flat):
    flat = np.ascontiguousarray(flat, np.float32)
    assert flat.size == WEIGHTS
    lib.set_weights(ptr(flat, C.c_float))


def evaluate(games, player=0, depth=1, peek=False, hammer=True, swap=True, seed=1_000_000):
    out = np.zeros((games, len(COLUMNS)))
    lib.evaluate(games, C.c_uint32(seed), player, depth, int(peek), int(hammer), int(swap), ptr(out, C.c_double))
    return {name: out[:, i] for i, name in enumerate(COLUMNS)}


def label(exp):
    exp = int(exp)
    units = ["", *"KMGTPEZYRQ"]
    return f"{2 ** (exp % 10)}{units[exp // 10]}" if exp // 10 < len(units) else f"2^{exp}"


def summary(r):
    b = r["best"]
    return (f"drops {r['moves'].mean():6.0f} (median {np.median(r['moves']):.0f})  biggest: median {label(np.median(b))}, "
            f"top {label(b.max())}, >=64M {np.mean(b >= 26):.1%}, unbeaten at 2^100 {np.mean(b >= 100):.1%}  hammers {r['hammers'].mean():.1f} swaps {r['swaps'].mean():.1f}")
