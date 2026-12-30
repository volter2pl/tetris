// The rules of Merge, as in src/lib/merge and src/store/mergeStore.ts, made fast for training.
// src/lib/merge/ai/parity.test.ts replays games played here in the real store.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>

constexpr int COLS = 5, ROWS = 8;  // row 0 is the launch row
constexpr uint32_t SEED_STEP = 0x6d2b79f5u;
constexpr uint8_t STILL = 255;

inline double randomAt(uint32_t s) {
  uint32_t t = (s ^ (s >> 15)) * (s | 1u);
  t ^= t + (t ^ (t >> 7)) * (t | 61u);
  return (t ^ (t >> 14)) / 4294967296.0;
}
inline int spawnMax(int best) { return std::max(6, best - 5); }
inline int spawnMin(int best) { return spawnMax(best) - 5; }

struct Prices {
  int hammer[64], swap[64];
  Prices() {
    // Whole numbers only: 202.5 has to round up to 205, and -ffast-math gets that wrong.
    int64_t three = 1, two = 1;
    for (int i = 0; i < 64; i++) {
      auto price = [&](int64_t base) { return (int)std::min<int64_t>(1000000000, (2 * base * three + 5 * two) / (10 * two) * 5); };
      hammer[i] = price(60); swap[i] = price(90);
      if (i < 30) three *= 3, two *= 2;
    }
  }
};
inline const Prices PRICES;

struct State {
  uint8_t b[ROWS][COLS] = {};
  uint8_t cur = 0, next = 0, best = 0, hammers = 0, swaps = 0;
  int coins = 0;
  double score = 0;

  int hammerPrice() const { return PRICES.hammer[hammers]; }
  int swapPrice() const { return PRICES.swap[swaps]; }
  int tiles() const { int n = 0; for (auto& r : b) for (uint8_t v : r) n += v > 0; return n; }
  int landing(int x) const {
    int y = 0;
    while (y + 1 < ROWS && !b[y + 1][x]) y++;
    if (y > 0) return y;
    return b[1][x] == cur ? 0 : -1;
  }
  bool canDrop() const { for (int x = 0; x < COLS; x++) if (landing(x) >= 0) return true; return false; }
  bool canHammer() const { return coins >= hammerPrice() && tiles() >= 1; }
  bool canSwap() const { return coins >= swapPrice() && tiles() >= 2; }
  bool over() const { return !canDrop() && !canHammer() && !canSwap(); }

  // Merging and falling until the board rests. rank: 0 for the block that moved last.
  int resolve(uint8_t rank[ROWS][COLS], bool gravityFirst, bool boosted) {
    int chain = 0;
    bool fall = gravityFirst;
    for (;;) {
      if (fall) {
        uint8_t n = 0, nb[ROWS][COLS] = {}, nr[ROWS][COLS];
        memset(nr, STILL, sizeof nr);
        for (int x = 0; x < COLS; x++) {
          int floor = ROWS - 1;
          for (int y = ROWS - 1; y >= 0; y--) {
            if (!b[y][x]) continue;
            nb[floor][x] = b[y][x];
            if (floor != y) nr[floor][x] = n++;
            else if (rank[y][x] != STILL) nr[floor][x] = 100 + rank[y][x];
            floor--;
          }
        }
        if (n) { memcpy(b, nb, sizeof b); memcpy(rank, nr, sizeof nr); }
      }
      bool seen[ROWS][COLS] = {};
      uint8_t newRank[ROWS][COLS];
      memset(newRank, STILL, sizeof newRank);
      int merges = 0, biggest = 0;
      double points = 0;
      for (int y = ROWS - 1; y >= 0; y--) for (int x = 0; x < COLS; x++) {
        uint8_t e = b[y][x];
        if (!e || seen[y][x]) continue;
        int gy[40], gx[40], n = 1, at = 0;
        gy[0] = y; gx[0] = x; seen[y][x] = true;
        for (int i = 0; i < n; i++) {
          static const int DX[4] = {0, -1, 1, 0}, DY[4] = {1, 0, 0, -1};
          for (int d = 0; d < 4; d++) {
            int yy = gy[i] + DY[d], xx = gx[i] + DX[d];
            if (yy < 0 || yy >= ROWS || xx < 0 || xx >= COLS || seen[yy][xx] || b[yy][xx] != e) continue;
            seen[yy][xx] = true; gy[n] = yy; gx[n++] = xx;
          }
        }
        if (n < 2) continue;
        for (int i = 1; i < n; i++) {
          int r = rank[gy[i]][gx[i]], q = rank[gy[at]][gx[at]];
          if (r < q || (r == q && gy[i] > gy[at])) at = i;
        }
        for (int i = 0; i < n; i++) b[gy[i]][gx[i]] = 0;
        int ne = e + n - 1;
        b[gy[at]][gx[at]] = ne;
        newRank[gy[at]][gx[at]] = merges++;
        biggest = std::max(biggest, ne);
        points += std::ldexp(1.0, ne);
      }
      if (!merges) break;
      chain++;
      score += points * chain;
      memcpy(rank, newRank, sizeof newRank);
      if (biggest > best) {
        coins += std::max(0, biggest - std::max<int>(best, 6)) * 20;
        best = biggest;
      }
      fall = true;
    }
    if (!boosted) coins += std::max(0, chain - 3) * 5;
    return chain;
  }

  // Drops the block; the next one comes in, but the one after it is up to the caller.
  bool drop(int x, int* chain = nullptr) {
    int y = landing(x);
    if (y < 0) return false;
    uint8_t rank[ROWS][COLS];
    memset(rank, STILL, sizeof rank);
    b[y][x] = cur; rank[y][x] = 0;
    int c = resolve(rank, false, false);
    if (chain) *chain = c;
    cur = next; next = 0;
    return true;
  }
  void hammer(int y, int x) {
    coins -= hammerPrice(); hammers++;
    b[y][x] = 0;
    uint8_t rank[ROWS][COLS];
    memset(rank, STILL, sizeof rank);
    resolve(rank, true, true);
  }
  void swap(int y1, int x1, int y2, int x2) {
    coins -= swapPrice(); swaps++;
    std::swap(b[y1][x1], b[y2][x2]);
    uint8_t rank[ROWS][COLS];
    memset(rank, STILL, sizeof rank);
    rank[y1][x1] = 1; rank[y2][x2] = 0;  // the store lists the first picked block first; it now sits at (x2, y2)
    resolve(rank, false, true);
  }
};

struct Game {
  State s;
  uint32_t seed = 0;
  int moves = 0;
  int idxAt(uint32_t k) const { return (int)std::floor(randomAt(seed + SEED_STEP * k) * 6); }
  void start(uint32_t sd) {
    *this = Game(); seed = sd;
    s.cur = spawnMin(0) + idxAt(1);
    s.next = spawnMin(0) + idxAt(2);
    seed += SEED_STEP * 2;
  }
  // What a drop followed by a free undo shows: which of the six numbers comes after `next`.
  int peek() const { return idxAt(1); }
  void drop(int x, int* chain = nullptr) {
    int i = idxAt(1);
    seed += SEED_STEP;
    s.drop(x, chain);
    s.next = spawnMin(s.best) + i;
    moves++;
  }
};
