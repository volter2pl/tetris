// Choosing a move: looks a few known blocks ahead and asks the network about the boards at the end.
// Mirrored by src/lib/merge/ai/bot.ts.
#pragma once
#include <vector>
#include "net.hpp"

struct Options {
  int depth = 1;        // drops looked ahead
  bool peek = false;    // may use drop + undo to learn the block after the next one
  bool hammer = true, swap = true;
  int refine = 6;       // boosters looked at more closely
};
enum Kind { DROP, HAMMER, SWAP, NONE };
struct Action { Kind kind = NONE; int x = 0, y = 0, x2 = 0, y2 = 0; float value = -1e9f; };

struct Handmade {  // the baseline without learning: keep the board empty and neighbours close
  float operator()(const State& s) const {
    float v = 0;
    for (int x = 0; x < COLS; x++) {
      int h = 0;
      for (int y = 1; y < ROWS; y++) {
        int e = s.b[y][x];
        if (!e) continue;
        h++;
        if (y + 1 < ROWS) { int d = s.b[y + 1][x] - e; v -= d < 0 ? 0.6f * -d + 0.6f : 0.15f * d; }
        if (x + 1 < COLS && s.b[y][x + 1]) v -= 0.1f * std::abs(s.b[y][x + 1] - e);
        if (e < spawnMin(s.best)) v -= 1.0f;
      }
      v -= 0.12f * h * h + h;
    }
    return 1.0f + v * 0.01f + s.coins * 0.0004f;
  }
};

constexpr float STEP = 0.01f;

// The value of a settled board whose waiting block is s.cur.
template <class V> float leaf(const V& v, const State& s) { return s.over() ? 0.f : v(s); }

// The best that `depth` drops can lead to. `peeked` is the index of the number after s.next, or -1.
// Blocks nobody has seen yet (s.next is 0) are averaged over.
template <class V> float search(const V& v, const State& s, int depth, int peeked) {
  float best = -1e9f;
  for (int x = 0; x < COLS; x++) {
    State t = s;
    if (!t.drop(x)) continue;
    auto rest = [&] { return depth > 1 ? search(v, t, depth - 1, -1) : leaf(v, t); };
    float q = 0;
    if (s.next) {
      if (peeked >= 0) t.next = spawnMin(t.best) + peeked;
      q = rest();
    } else {
      for (int i = 0; i < 6; i++) { t.cur = spawnMin(t.best) + i; q += rest() / 6; }
    }
    best = std::max(best, STEP + q);
  }
  return best > -1e8f ? best : leaf(v, s);
}

template <class V> Action choose(const V& v, const Game& g, const Options& o) {
  const State& s = g.s;
  // Without a legal drop there is nothing to take back, so nothing to learn from.
  int peeked = o.peek && s.canDrop() ? g.peek() : -1;
  Action best;
  for (int x = 0; x < COLS; x++) {
    State t = s;
    if (!t.drop(x)) continue;
    if (peeked >= 0) t.next = spawnMin(t.best) + peeked;
    float q = STEP + (o.depth > 1 ? search(v, t, o.depth - 1, -1) : leaf(v, t));
    if (q > best.value) best = {DROP, x, 0, 0, 0, q};
  }
  std::vector<Action> found;
  auto consider = [&](Action a) {
    State t = s;
    a.kind == HAMMER ? t.hammer(a.y, a.x) : t.swap(a.y, a.x, a.y2, a.x2);
    a.value = leaf(v, t);
    found.push_back(a);
  };
  bool ham = o.hammer && s.canHammer(), swp = o.swap && s.canSwap();
  if (ham || swp) for (int i = COLS; i < ROWS * COLS; i++) {
    int y = i / COLS, x = i % COLS;
    if (!s.b[y][x]) continue;
    if (ham) consider({HAMMER, x, y});
    if (swp) for (int j = i + 1; j < ROWS * COLS; j++) {
      int yy = j / COLS, xx = j % COLS;
      if (s.b[yy][xx] && s.b[yy][xx] != s.b[y][x]) consider({SWAP, x, y, xx, yy});
    }
  }
  int k = std::min<int>(o.refine, found.size());
  std::partial_sort(found.begin(), found.begin() + k, found.end(), [](const Action& a, const Action& b) { return a.value > b.value; });
  for (int i = 0; i < k; i++) {
    Action a = found[i];
    State t = s;
    a.kind == HAMMER ? t.hammer(a.y, a.x) : t.swap(a.y, a.x, a.y2, a.x2);
    a.value = search(v, t, o.depth, peeked);
    if (a.value > best.value) best = a;
  }
  return best;
}

inline void apply(Game& g, const Action& a, int* chain = nullptr) {
  if (a.kind == DROP) g.drop(a.x, chain);
  else if (a.kind == HAMMER) g.s.hammer(a.y, a.x);
  else if (a.kind == SWAP) g.s.swap(a.y, a.x, a.y2, a.x2);
}
