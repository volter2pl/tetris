# A neural network that plays Merge

It learns by trial and error, from its own games: a board is worth the number of drops that still follow it (TD(λ)). One hint about
style is added: a small block buried under a bigger one costs a little on every drop (`--covered`). Without it the
network buried three small blocks in the first few hundred drops and built on them for the rest of the game.

The hint made it stronger too: looking 2 drops ahead without the undo it reached 2^100 in 94% of 200 games, and in 84.5%
without the hint. A cost for every grey block (`--grey 0.1`) keeps the floor just as clean, with 87.5%.

| File | |
|---|---|
| `game.hpp` | The rules, fast. Has to match `src/lib/merge` and `src/store/mergeStore.ts` |
| `net.hpp` | What the network sees (numbers relative to the smallest one dealt) and the network, 128 and 32 neurons |
| `bot.hpp` | Choosing a move: looks 1 to 3 drops ahead and tries the hammer and the swap on every block |
| `lib.cpp`, `sim.py` | Many games at once on all cores, called from Python |
| `train.py` | Training: the games on the CPU, learning on the GPU |
| `analyse.py` | `players`, `tools` or `habits`: how strong it is and what it does |
| `export.py` | Packs the weights into `public/merge-bot.bin` for the game, and records moves for `bot.test.ts` |
| `fixtures.py` | Records games for `src/lib/merge/ai/parity.test.ts`, which replays them in the real store |

The bot never sees the random seed. With `peek` it knows the block after the next one, which a player can learn too:
drop, look, take it back with the free undo.

```bash
uv venv --python 3.12 .venv && uv pip install --python .venv torch numpy
.venv/bin/python train.py --minutes 2.5 --covered 0.05 --out start.npy
.venv/bin/python train.py --minutes 15 --covered 0.05 --seed 2 --lr-end 3e-5 --init start.npy
.venv/bin/python analyse.py players
.venv/bin/python export.py                           # into the game
```

After changing the rules, change `game.hpp` as well, run `fixtures.py`, then `npm test`.
