// The part Python calls: many games at once on all cores.
#include <omp.h>
#include <memory>
#include "bot.hpp"

static std::unique_ptr<Net> net = std::make_unique<Net>();
// Matters of style, taken off the reward for every drop. grey: per block too small to be dealt any more.
// covered: per small block with a bigger one somewhere above it, in full for the smallest number dealt
// and less for the next two. Never the whole reward, or losing quickly would pay.
static float greyCost = 0, coveredCost = 0;
static float untidiness(const State& s) {
  int min = spawnMin(s.best);
  float cost = 0;
  for (int x = 0; x < COLS; x++) {
    int above = 0;
    for (int y = 1; y < ROWS; y++) {
      int e = s.b[y][x];
      if (!e) continue;
      if (e < min) cost += greyCost;
      if (above > e && e < min + 3) cost += coveredCost * (1 - std::max(0, e - min) / 3.f);
      above = std::max(above, e);
    }
  }
  return std::min(cost, 0.9f);
}
struct Env { Game g; State last; bool hasLast = false; };
static std::vector<Env> envs;
static uint32_t seedCounter = 1;
// Numbers are kept in 8 bits, so games have to stop well before 2^255. Training restarts them there
// without calling it a loss; measured games stop at LIMIT and count as unbeaten.
constexpr int RESTART = 200, LIMIT = 100;
static uint32_t newSeed() { return (uint32_t)(randomAt(__atomic_fetch_add(&seedCounter, 1, __ATOMIC_RELAXED) * 2654435761u) * 4294967296.0); }

extern "C" {
int feature_count() { return FEATURES; }
int max_active() { return MAX_ACTIVE; }
int64_t weight_count() { return Net::COUNT; }
void set_style(float grey, float covered) { greyCost = grey; coveredCost = covered; }
void set_weights(const float* p) { net->load(p); }
void reset_envs(int n, uint32_t seed) {
  seedCounter = seed; envs.assign(n, Env());
  for (auto& e : envs) e.g.start(newSeed());
}

// Plays `steps` actions in every game. For each: the board it left, and the TD(lambda) target for it.
// Unused inputs are padded with FEATURES. Rows that carry no lesson (finished games) have target -1.
void play(int steps, float lambda, int depth, int peek, int16_t* feats, float* targets, double* stats) {
  double games = 0, moves = 0, best = 0;
#pragma omp parallel for schedule(dynamic, 4) reduction(+ : games, moves, best)
  for (int e = 0; e < (int)envs.size(); e++) {
    Env& env = envs[e];
    Options o; o.depth = depth; o.peek = peek;
    std::vector<State> st(steps + 1);
    std::vector<float> reward(steps + 1, 0);
    std::vector<char> end(steps + 1, 0);  // 1: lost here, 2: cut off here
    if (env.hasLast) st[0] = env.last; else { st[0] = env.g.s; st[0].next = 0; }
    for (int t = 1; t <= steps; t++) {
      if (bool over = env.g.s.over(); over || env.g.s.best >= RESTART) {
        end[t - 1] = over ? 1 : 2;
        games++; moves += env.g.moves; best += env.g.s.best;
        env.g.start(newSeed());
        st[t] = env.g.s;
        continue;
      }
      Action a = choose(*net, env.g, o);
      apply(env.g, a);
      // Charged to the board the drop starts from, so that its own value tells of it.
      reward[t] = a.kind == DROP ? STEP * (1 - untidiness(st[t - 1])) : 0;
      st[t] = env.g.s;
    }
    env.last = st[steps]; env.hasLast = true;
    float G = leaf(*net, st[steps]);
    for (int t = steps - 1; t >= 0; t--) {
      float vnext = leaf(*net, st[t + 1]);
      G = end[t] == 1 ? 0 : end[t] == 2 ? leaf(*net, st[t]) : reward[t + 1] + (1 - lambda) * vnext + lambda * G;
      int16_t* f = feats + ((size_t)e * steps + t) * MAX_ACTIVE;
      int n = features(st[t], f);
      std::fill(f + n, f + MAX_ACTIVE, (int16_t)FEATURES);
      targets[(size_t)e * steps + t] = end[t] ? -1 : G;
    }
  }
  stats[0] = games; stats[1] = moves; stats[2] = best;
}

// Whole games from fixed seeds. Per game: moves, best, score, hammers, swaps, coins left, coins from chains,
// drops the peek changed. player 0 is the network, 1 the handmade baseline, 2 random drops.
void evaluate(int games, uint32_t seed0, int player, int depth, int peek, int hammer, int swap, double* out) {
#pragma omp parallel for schedule(dynamic, 1)
  for (int i = 0; i < games; i++) {
    Game g; g.start(seed0 + i * 7919u);
    static Handmade handmade;
    Options o; o.depth = depth; o.peek = peek; o.hammer = hammer; o.swap = swap;
    double chainCoins = 0;
    while (!g.s.over() && g.s.best < LIMIT) {
      Action a;
      if (player == 0) a = choose(*net, g, o);
      else if (player == 1) a = choose(handmade, g, o);
      else { int x = (int)(randomAt(g.seed * 31u + 7) * 5); for (int k = 0; k < 5; k++, x = (x + 1) % 5) if (g.s.landing(x) >= 0) { a = {DROP, x}; break; } }
      if (a.kind == NONE) break;
      int chain = 0;
      apply(g, a, &chain);
      if (a.kind == DROP) chainCoins += std::max(0, chain - 3) * 5;
    }
    double r[7] = {(double)g.moves, (double)g.s.best, g.s.score, (double)g.s.hammers, (double)g.s.swaps, (double)g.s.coins, chainCoins};
    memcpy(out + i * 7, r, sizeof r);
  }
}

// One whole game as numbers, for the parity test: per action kind, x, y, x2, y2, and the score and coins after it.
int record(uint32_t seed, int player, int depth, int peek, int limit, double* out, int* board) {
  Game g; g.start(seed);
  Options o; o.depth = depth; o.peek = peek;
  int n = 0;
  for (; n < limit && !g.s.over() && g.s.best < LIMIT; n++) {
    Action a = player == 0 ? choose(*net, g, o) : choose(Handmade(), g, o);
    apply(g, a);
    double r[7] = {(double)a.kind, (double)a.x, (double)a.y, (double)a.x2, (double)a.y2, g.s.score, (double)g.s.coins};
    memcpy(out + n * 7, r, sizeof r);
  }
  for (int i = 0; i < ROWS * COLS; i++) board[i] = g.s.b[i / COLS][i % COLS];
  board[40] = g.s.cur; board[41] = g.s.next; board[42] = g.s.best; board[43] = g.s.over();
  return n;
}

// What the network does in whole games, added up. Offsets into `out` are named in analyse.py.
void analyse(int games, uint32_t seed0, int depth, double* out) {
  constexpr int SIZE = 128;
  std::fill(out, out + SIZE, 0.0);
#pragma omp parallel for schedule(dynamic, 1)
  for (int i = 0; i < games; i++) {
    double h[SIZE] = {};
    Game g; g.start(seed0 + i * 7919u);
    Options o; o.depth = depth; o.peek = true;
    Options blind = o; blind.peek = false; blind.depth = std::min(depth, 2);
    while (!g.s.over() && g.s.best < LIMIT) {
      const State& s = g.s;
      Action a = choose(*net, g, o);
      if (a.kind == NONE) break;
      bool late = s.best >= 16;  // past the opening
      if (a.kind == DROP) {
        h[0]++;
        if (late) {
          h[1]++;
          int by = 0, bx = 0, top = 0;
          for (int y = 1; y < ROWS; y++) for (int x = 0; x < COLS; x++) {
            if (s.b[y][x] >= top) top = s.b[y][x], by = y, bx = x;
            if (s.b[y][x]) { h[60 + x]++; if (s.b[y][x] < spawnMin(s.best)) h[2]++; }
          }
          h[10 + (by - 1) * COLS + bx]++;
          h[50 + a.x]++;
          h[3] += s.tiles();
          if (g.moves % 8 == 0) { h[4]++; Action b = choose(*net, g, blind); h[5] += b.kind != DROP || b.x != a.x; }
        }
        int chain = 0;
        apply(g, a, &chain);
        h[70 + std::min(chain, 9)]++;
        continue;
      }
      int base = a.kind == HAMMER ? 80 : 100, e = s.b[a.y][a.x], y = a.y, x = a.x;
      if (a.kind == SWAP && s.b[a.y2][a.x2] < e) e = s.b[a.y2][a.x2], y = a.y2, x = a.x2;
      h[base]++;
      h[base + 1] += !s.canDrop();
      h[base + 2] += e < spawnMin(s.best);                     // the (smaller) block is one no longer dealt
      h[base + 3] += s.tiles();
      h[base + 4] += y > 1 && s.b[y - 1][x];                   // it is buried
      h[base + 5] += (double)s.coins / (a.kind == HAMMER ? s.hammerPrice() : s.swapPrice());
      int before = s.tiles(), top = s.best;
      apply(g, a);
      h[base + 6] += before - g.s.tiles();                     // blocks gone at once
      h[base + 7] += g.s.best > top;
    }
#pragma omp critical
    for (int k = 0; k < SIZE; k++) out[k] += h[k];
  }
}
}
