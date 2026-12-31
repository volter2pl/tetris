"""Teaches the network by trial and error, from its own games: every board is worth the drops that still follow it."""
import argparse
import time

import torch
from torch import nn

from sim import *

p = argparse.ArgumentParser()
p.add_argument("--minutes", type=float, default=1)
p.add_argument("--envs", type=int, default=4096)
p.add_argument("--steps", type=int, default=32)
p.add_argument("--lam", type=float, default=0.9)
p.add_argument("--lr", type=float, default=1e-3)
p.add_argument("--lr-end", type=float, default=5e-5)
p.add_argument("--batch", type=int, default=4096)
p.add_argument("--depth", type=int, default=1)
p.add_argument("--peek", type=int, default=0)
p.add_argument("--seed", type=int, default=1)
p.add_argument("--grey", type=float, default=0, help="cost of a grey block, in drops per drop")
p.add_argument("--covered", type=float, default=0, help="cost of a small block under a bigger one")
p.add_argument("--init")
p.add_argument("--out", default="weights.npy")
a = p.parse_args()
torch.manual_seed(a.seed)
lib.set_style(C.c_float(a.grey), C.c_float(a.covered))


class Net(nn.Module):
    def __init__(self, h1=128, h2=32):
        super().__init__()
        self.w1 = nn.EmbeddingBag(FEATURES + 1, h1, mode="sum", padding_idx=FEATURES)
        nn.init.normal_(self.w1.weight, std=0.03)
        with torch.no_grad():
            self.w1.weight[FEATURES] = 0
        self.b1 = nn.Parameter(torch.zeros(h1))
        self.l2, self.l3 = nn.Linear(h1, h2), nn.Linear(h2, 1)

    def forward(self, x):
        return self.l3(torch.relu(self.l2(torch.relu(self.w1(x) + self.b1)))).squeeze(-1)

    def parts(self):
        return [self.w1.weight[:FEATURES], self.b1, self.l2.weight, self.l2.bias, self.l3.weight, self.l3.bias]

    def flat(self):
        return torch.cat([t.detach().flatten() for t in self.parts()]).cpu().numpy()

    def load_flat(self, v):
        v, i = torch.tensor(v), 0
        with torch.no_grad():
            for t in self.parts():
                t.copy_(v[i:i + t.numel()].view(t.shape))
                i += t.numel()


net, ema = Net().cuda(), Net().cuda()
if a.init:
    net.load_flat(np.load(a.init))
ema.load_state_dict(net.state_dict())
opt = torch.optim.Adam(net.parameters(), lr=a.lr)
lib.reset_envs(a.envs, C.c_uint32(a.seed * 1_000_003))
N = a.envs * a.steps
feats, targets, stats = np.zeros((N, MAX_ACTIVE), np.int16), np.zeros(N, np.float32), np.zeros(3)
start, last, it, seen, tp = time.time(), 0.0, 0, 0, 0.0
total = np.zeros(3)
while (now := time.time() - start) < a.minutes * 60:
    for g in opt.param_groups:
        g["lr"] = a.lr * (a.lr_end / a.lr) ** (now / (a.minutes * 60))
    set_weights(ema.flat())
    t = time.time()
    lib.play(a.steps, C.c_float(a.lam), a.depth, a.peek, ptr(feats, C.c_int16), ptr(targets, C.c_float), ptr(stats, C.c_double))
    tp += time.time() - t
    total += stats
    x, y = torch.from_numpy(feats).cuda(), torch.from_numpy(targets).cuda()
    keep = torch.nonzero(y >= 0).squeeze(1)
    order, losses = keep[torch.randperm(len(keep), device="cuda")], []
    for idx in order.split(a.batch):
        loss = nn.functional.smooth_l1_loss(net(x[idx].int()), y[idx], beta=1.0)
        opt.zero_grad(set_to_none=True)
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        losses.append(loss.detach())
        with torch.no_grad():
            for q, r in zip(ema.parameters(), net.parameters()):
                q.lerp_(r, 0.01)
    it += 1
    seen += N
    if now - last > a.minutes * 60 / 12:
        last = now
        np.save(a.out, ema.flat())
        g = max(1, total[0])
        print(f"{now:5.0f}s it {it} actions {seen / 1e6:.0f}M playing {tp / now:.0%} loss {torch.stack(losses).mean():.4f} "
              f"finished {total[0]:.0f}: drops {total[1] / g:.0f}, biggest 2^{total[2] / g:.1f}", flush=True)
        total[:] = 0
np.save(a.out, ema.flat())
set_weights(ema.flat())
for kw in [dict(depth=1), dict(depth=2, peek=True)]:
    print(kw, summary(evaluate(400, **kw)), flush=True)
