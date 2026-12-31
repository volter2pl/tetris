"""Packs the weights for the browser: public/merge-bot.bin, read by src/lib/merge/ai/net.ts.

The first layer is nearly all of the file, so its weights become 8-bit numbers with one scale per
input (one per neuron made the bot clearly weaker). Layout: a float32 scale per input, then b1, w2, b2, w3, b3 as float32, then the first layer as int8.
Also records games of the packed network for bot.test.ts, which has to choose the same moves.
"""
import json

from sim import *

H1 = 128
w = np.load(HERE / "weights.npy")
first, rest = w[:FEATURES * H1].reshape(FEATURES, H1), w[FEATURES * H1:]
scale = np.maximum(np.abs(first).max(axis=1, keepdims=True) / 127, 1e-12).astype(np.float32)
packed = np.round(first / scale).astype(np.int8)
unpacked = np.concatenate([(packed * scale).ravel(), rest]).astype(np.float32)

if __name__ == "__main__":
    path = HERE / "../../public/merge-bot.bin"
    path.write_bytes(scale.tobytes() + rest.astype(np.float32).tobytes() + packed.tobytes())
    print(path.stat().st_size, "bytes")
    set_weights(unpacked)
    games = []
    for seed in (11, 12):
        out, board = np.zeros((900, 7)), np.zeros(44, np.int32)
        n = lib.record(C.c_uint32(seed), 0, 2, 0, 900, ptr(out, C.c_double), ptr(board, C.c_int))
        games.append(dict(seed=seed, actions=out[:n, :5].astype(int).tolist()))
        print("game", seed, "actions of each kind", np.bincount(out[:n, 0].astype(int)))
    (HERE / "../../src/lib/merge/ai/fixtures/bot.json").write_text(json.dumps(games, separators=(",", ":")))
