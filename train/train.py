"""Train on the CPU with one worker process per core. `python train.py --out sea --rough 0.6 --epochs 45`"""
import argparse
import os
import pathlib
import time

import torch
import torch.distributed as dist
import torch.multiprocessing as mp
import torch.nn.functional as F

from data import TRAIN, VAL, Belt
from dw import speed_up
from net import Net

WEIGHT = [0.6, 1.2, 1.0, 1.0, 1.0, 1.2, 1.5]


def loss_of(out, kind, middle, off, length):
    fish = ((kind > 0) & (kind < 255)).float()[:, None]
    n = fish.sum().clamp(min=1)
    a = F.cross_entropy(out[0], kind, weight=torch.tensor(WEIGHT), ignore_index=255)
    p = out[1].sigmoid()
    peak = (1 + 40 * middle) * (p - middle) ** 2                                # the middles are few, so they count for more
    b = peak.mean() * 5
    c = ((out[2] - off).abs() * fish).sum() / n
    d = ((out[3] - length).abs() * fish).sum() / n
    return a + b + c + 3 * d, torch.stack([a, b, c, d]).detach()


def run(rank, world, args):
    os.environ.update(MASTER_ADDR="127.0.0.1", MASTER_PORT=str(args.port))
    torch.backends.mkldnn.enabled = False                                       # ten times slower on a CPU without AVX2
    torch.set_num_threads(1)
    dist.init_process_group("gloo", rank=rank, world_size=world)
    torch.manual_seed(args.seed)
    net = speed_up(Net(pretrained=True))
    for p in net.body[:Net.FROZEN].parameters():
        p.requires_grad_(False)
    model = torch.nn.parallel.DistributedDataParallel(net)
    data = Belt(TRAIN, args.rough)
    sampler = torch.utils.data.DistributedSampler(data, world, rank, seed=args.seed, drop_last=True)
    loader = torch.utils.data.DataLoader(data, args.batch, sampler=sampler, drop_last=True)
    body = [p for n, p in net.named_parameters() if p.requires_grad and n.startswith("body")]
    rest = [p for n, p in net.named_parameters() if p.requires_grad and not n.startswith("body")]
    opt = torch.optim.AdamW([dict(params=body, lr=args.lr * 0.3), dict(params=rest, lr=args.lr)], weight_decay=1e-3)
    steps = args.epochs * len(loader)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, [args.lr * 0.3, args.lr], total_steps=steps, pct_start=0.1)
    ema = torch.optim.swa_utils.AveragedModel(net, multi_avg_fn=torch.optim.swa_utils.get_ema_multi_avg_fn(0.995), use_buffers=True)
    val = torch.utils.data.DataLoader(Belt(VAL), 5, sampler=list(range(rank * 5, 300, world * 5))) if args.epochs > 1 else None
    out, first = pathlib.Path(__file__).parent / f"{args.out}.pt", 0
    if args.resume and out.exists():
        s = torch.load(out, weights_only=True)
        net.load_state_dict(s["net"]), ema.load_state_dict(s["ema"]), opt.load_state_dict(s["opt"]), sched.load_state_dict(s["sched"])
        first = s["epoch"] + 1
    for epoch in range(first, args.epochs):
        t, total = time.time(), torch.zeros(4)
        sampler.set_epoch(epoch)
        data.epoch = epoch
        model.train()
        for k, (x, *y) in enumerate(loader):
            loss, parts = loss_of(model(x), *y)
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0)
            opt.step(), sched.step()
            ema.update_parameters(net)
            total += parts
            if rank == 0 and epoch == first and k % 10 == 0:
                print(f"  step {k}/{len(loader)} {loss.item():.3f} {time.time() - t:.0f}s", flush=True)
            if args.steps and k >= args.steps:
                break
        line = ""
        if val and (epoch % 5 == 4 or epoch == args.epochs - 1):
            ema.eval()
            v = torch.zeros(5)
            with torch.no_grad():
                for x, *y in val:
                    v[:4] += loss_of(ema(x), *y)[1]
                    v[4] += 1
            dist.all_reduce(v)
            line = " val " + " ".join(f"{a:.3f}" for a in v[:4] / v[4])
        if rank == 0:
            print(f"epoch {epoch} " + " ".join(f"{a:.3f}" for a in total / (k + 1)) + line + f"  {time.time() - t:.0f}s", flush=True)
            torch.save(dict(net=net.state_dict(), ema=ema.state_dict(), opt=opt.state_dict(), sched=sched.state_dict(), epoch=epoch), out)
    dist.destroy_process_group()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="sea"), p.add_argument("--rough", type=float, default=0.6), p.add_argument("--epochs", type=int, default=45)
    p.add_argument("--batch", type=int, default=3), p.add_argument("--lr", type=float, default=3e-3), p.add_argument("--seed", type=int, default=0)
    p.add_argument("--port", type=int, default=29511), p.add_argument("--steps", type=int, default=0), p.add_argument("--resume", action="store_true")
    a = p.parse_args()
    mp.spawn(run, args=(4, a), nprocs=4)
