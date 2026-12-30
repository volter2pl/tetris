# A neural network that plays Merge

It learns only from playing itself. Nobody tells it what a good board looks like: a board is worth the number of drops
that still follow it (TD(λ)), so a stranded grey block is bad only as far as it shortens the game.

| File | |
|---|---|
| `game.hpp` | The rules, fast. Has to match `src/lib/merge` and `src/store/mergeStore.ts` |
| `net.hpp` | What the network sees (numbers relative to the smallest one dealt) and the network, 128 and 32 neurons |
| `bot.hpp` | Choosing a move: looks 1 to 3 drops ahead and tries the hammer and the swap on every block |
| `lib.cpp`, `sim.py` | Many games at once on all cores, called from Python |
| `train.py` | Training: the games on the CPU, learning on the GPU |
| `analyse.py` | `players`, `tools` or `habits`: how strong it is and what it does |
| `fixtures.py` | Records games for `src/lib/merge/ai/parity.test.ts`, which replays them in the real store |

The bot never sees the random seed. With `peek` it knows the block after the next one, which a player can learn too:
drop, look, take it back with the free undo.

```bash
uv venv --python 3.12 .venv && uv pip install --python .venv torch numpy
.venv/bin/python train.py --minutes 2.5              # from nothing
.venv/bin/python train.py --minutes 15 --init weights.npy
.venv/bin/python analyse.py players
```

After changing the rules, change `game.hpp` as well, run `fixtures.py`, then `npm test`.
