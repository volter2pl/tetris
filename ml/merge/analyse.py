"""What has the network learnt? Compares it with other players, takes its tools away, and counts its habits."""
import sys

from sim import *

part, weights = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "weights.npy"
set_weights(np.load(weights))
if part == "players":
    for name, games, kw in [
        ("random", 2000, dict(player=2)), ("handmade, 2 ahead + undo", 2000, dict(player=1, depth=2, peek=True)),
        ("handmade, 3 ahead + undo", 1000, dict(player=1, depth=3, peek=True)), ("network, 1 ahead", 2000, dict()),
        ("network, 2 ahead + undo", 400, dict(depth=2, peek=True)), ("network, 3 ahead + undo", 40, dict(depth=3, peek=True))]:
        r = evaluate(games, **kw)
        print(f"{name:26} n={games} score median {np.median(r['score']):.3g}, beats 2573461012: {np.mean(r['score'] > 2573461012):.1%}\n   {summary(r)}", flush=True)
if part == "tools":
    for name, kw in [("everything", {}), ("no undo", dict(peek=False)), ("no hammer", dict(hammer=False)), ("no swap", dict(swap=False)), ("no hammer, no swap", dict(hammer=False, swap=False))]:
        r = evaluate(200, **{**dict(depth=2, peek=True), **kw})
        print(f"{name:20} {summary(r)}\n   coins from chains {r['chain_coins'].mean():.0f}, left at the end {r['coins'].mean():.0f}", flush=True)
if part == "habits":
    h = np.zeros(128)
    lib.analyse(150, C.c_uint32(5_000_000), 2, ptr(h, C.c_double))
    late = h[1]
    print("where the biggest block lies (% of drops, top row first)\n", np.round(100 * h[10:45].reshape(7, 5) / late, 1))
    print("drops per column %", np.round(100 * h[50:55] / late, 1), " mean height", np.round(h[60:65] / late, 2))
    print(f"blocks on the board {h[3] / late:.1f}, grey ones {h[2] / late:.2f}; the third known block changes {h[5] / h[4]:.1%} of drops")
    print("chains of 0, 1, 2... %", np.round(100 * h[70:80] / h[0], 2))
    for name, b in [("hammer", 80), ("swap", 100)]:
        n = h[b]
        print(f"{name}: {n:.0f} uses, when stuck {h[b+1]/n:.0%}, grey target {h[b+2]/n:.0%}, buried {h[b+4]/n:.0%}, board {h[b+3]/n:.1f} blocks, "
              f"coins/price {h[b+5]/n:.2f}, clears {h[b+6]/n:.1f} blocks, makes a new biggest {h[b+7]/n:.0%}")
