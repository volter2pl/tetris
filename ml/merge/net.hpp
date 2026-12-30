// What the network sees, and the network itself: sparse inputs, two hidden layers, one number out.
// Mirrored by src/lib/merge/ai/net.ts.
#pragma once
#include "game.hpp"

constexpr int H1 = 128, H2 = 32;
constexpr int CLASSES = 21, DIFFS = 9;
constexpr int F_CELL = 0, F_VERT = F_CELL + 35 * CLASSES, F_HOR = F_VERT + 30 * DIFFS, F_VERT2 = F_HOR + 28 * DIFFS,
              F_HOR2 = F_VERT2 + 25 * DIFFS, F_DIAG = F_HOR2 + 21 * DIFFS, F_HEIGHT = F_DIAG + 48 * DIFFS,
              F_CUR = F_HEIGHT + 5 * 8, F_TOP = F_CUR + CLASSES, F_HAMMERS = F_TOP + 5 * 14, F_SWAPS = F_HAMMERS + 12,
              F_AFFORD_H = F_SWAPS + 12, F_AFFORD_S = F_AFFORD_H + 24, F_BEST = F_AFFORD_S + 24, FEATURES = F_BEST + 12;
constexpr int MAX_ACTIVE = 288;

// Numbers count from the smallest one dealt, so a board looks the same at 4K and at 4M.
inline int features(const State& s, int16_t* out) {
  int n = 0, min = spawnMin(s.best);
  auto cls = [&](int e) { return std::clamp(e - min, -10, 10) + 10; };
  auto diff = [](int a, int b) { return std::clamp(a - b, -4, 4) + 4; };
  auto pairs = [&](int base, int dy, int dx) {
    int k = 0;
    for (int y = 1; y + dy < ROWS; y++) for (int x = std::max(0, -dx); x < COLS - std::max(0, dx); x++, k++)
      if (s.b[y][x] && s.b[y + dy][x + dx]) out[n++] = base + k * DIFFS + diff(s.b[y][x], s.b[y + dy][x + dx]);
  };
  for (int y = 1; y < ROWS; y++) for (int x = 0; x < COLS; x++)
    if (s.b[y][x]) out[n++] = F_CELL + ((y - 1) * COLS + x) * CLASSES + cls(s.b[y][x]);
  pairs(F_VERT, 1, 0);
  pairs(F_HOR, 0, 1);
  pairs(F_VERT2, 2, 0);
  pairs(F_HOR2, 0, 2);
  pairs(F_DIAG, 1, 1);
  pairs(F_DIAG + 24 * DIFFS, 1, -1);
  for (int x = 0; x < COLS; x++) {
    int y = 1;
    while (y < ROWS && !s.b[y][x]) y++;
    out[n++] = F_HEIGHT + x * 8 + (ROWS - y);
    out[n++] = F_TOP + x * 14 + (y == ROWS ? 13 : std::clamp(s.b[y][x] - s.cur, -6, 6) + 6);
  }
  out[n++] = F_CUR + cls(s.cur);
  out[n++] = F_HAMMERS + std::min<int>(s.hammers, 11);
  out[n++] = F_SWAPS + std::min<int>(s.swaps, 11);
  // Eighths of the price saved up, to three times the price.
  for (int i = 0, k = std::min(24, s.coins * 8 / s.hammerPrice()); i < k; i++) out[n++] = F_AFFORD_H + i;
  for (int i = 0, k = std::min(24, s.coins * 8 / s.swapPrice()); i < k; i++) out[n++] = F_AFFORD_S + i;
  out[n++] = F_BEST + std::min<int>(s.best, 11);
  return n;
}

// Flat float32 file: w1[FEATURES][H1], b1, w2[H2][H1], b2, w3[H2], b3. The output is in hundreds of drops.
struct Net {
  alignas(64) float w1[FEATURES][H1], b1[H1], w2[H2][H1], b2[H2], w3[H2], b3;
  static constexpr size_t COUNT = (size_t)FEATURES * H1 + H1 + H2 * H1 + H2 + H2 + 1;
  void load(const float* p) {
    auto take = [&](float* d, size_t n) { memcpy(d, p, n * 4); p += n; };
    take(&w1[0][0], (size_t)FEATURES * H1); take(b1, H1); take(&w2[0][0], H2 * H1); take(b2, H2); take(w3, H2); take(&b3, 1);
  }
  float operator()(const State& s) const {
    int16_t f[MAX_ACTIVE];
    int n = features(s, f);
    alignas(64) float a[H1];
    memcpy(a, b1, sizeof a);
    for (int i = 0; i < n; i++) { const float* w = w1[f[i]]; for (int j = 0; j < H1; j++) a[j] += w[j]; }
    for (int j = 0; j < H1; j++) a[j] = a[j] > 0 ? a[j] : 0;
    float v = b3;
    for (int k = 0; k < H2; k++) {
      float t = 0;
      for (int j = 0; j < H1; j++) t += w2[k][j] * a[j];
      t += b2[k];
      if (t > 0) v += t * w3[k];
    }
    return v;
  }
};
