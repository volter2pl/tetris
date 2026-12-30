"""Records games for src/lib/merge/ai/parity.test.ts, which replays them in the real store."""
import json

from sim import *

games = []
# Depth 1 without the peek plays worse, so these games are short and still use every booster.
for seed, depth, peek in [(1, 1, 0), (2, 1, 0), (3, 1, 1), (4, 2, 0), (5, 2, 1), (6, 1, 0)]:
    out, board = np.zeros((20000, 7)), np.zeros(44, np.int32)
    n = lib.record(C.c_uint32(seed), 1, depth, peek, 20000, ptr(out, C.c_double), ptr(board, C.c_int))
    b = board.tolist()
    games.append(dict(seed=seed, actions=out[:n, :5].astype(int).tolist(), scores=out[:n, 5].tolist(), coins=out[:n, 6].astype(int).tolist(),
                      board=[b[i * 5:i * 5 + 5] for i in range(8)], current=b[40], next=b[41], best=b[42], over=bool(b[43])))
path = HERE / "../../src/lib/merge/ai/fixtures/games.json"
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps(games, separators=(",", ":")))
print([len(g["actions"]) for g in games], path.stat().st_size, [sum(a[0] == k for g in games for a in g["actions"]) for k in range(3)])
