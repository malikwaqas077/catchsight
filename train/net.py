"""CatchSight network: MobileNetV2 with a small decoder. For each spot on the belt it says which fish it is, where the middle
of that fish is, and how long the whole fish is, in pixels, even when part of it is hidden."""
import torch
import torch.nn as nn
import torch.nn.functional as F
from torchvision.models import MobileNet_V2_Weights, mobilenet_v2

H, W, STRIDE = 320, 384, 4
CLASSES = ["horse mackerel", "whiting", "haddock", "cod", "hake", "other"]      # as grouped in the AutoFish paper
OFFSET, LENGTH = 32.0, 100.0                                                    # units of the raw outputs, in input pixels


def sep(a, b, k=3):
    return nn.Sequential(nn.Conv2d(a, a, k, padding=k // 2, groups=a, bias=False), nn.BatchNorm2d(a), nn.ReLU6(),
                         nn.Conv2d(a, b, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU6())


def squeeze(a, b):
    return nn.Sequential(nn.Conv2d(a, b, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU6())


class Net(nn.Module):
    FROZEN = 4                                                                  # early layers kept as learnt on ImageNet

    def __init__(self, pretrained=False, c=64):
        super().__init__()
        self.body = mobilenet_v2(weights=MobileNet_V2_Weights.IMAGENET1K_V1 if pretrained else None).features[:17]
        self.top = nn.Sequential(squeeze(160, c), sep(c, c, 5), sep(c, c, 5))
        self.side = nn.ModuleList([squeeze(96, c), squeeze(32, c), squeeze(24, c // 2)])
        self.up = nn.ModuleList([sep(c, c, 5), sep(c, c // 2, 5), sep(c // 2, c // 2, 5)])
        self.head = sep(c // 2, c, 5)
        self.kind, self.middle, self.offset, self.length = (nn.Conv2d(c, n, 1) for n in (len(CLASSES) + 1, 1, 2, 1))
        nn.init.constant_(self.middle.bias, -4.0)
        self.register_buffer("mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1) * 255)
        self.register_buffer("std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1) * 255)

    def train(self, on=True):
        super().train(on)
        self.body[:self.FROZEN].eval()
        return self

    def forward(self, x):                                                       # x: N H W 3, RGB, 0 to 255
        x = (x.permute(0, 3, 1, 2).float() - self.mean) / self.std
        with torch.no_grad():
            x = self.body[:self.FROZEN](x)
        keep = [x]
        for i in range(self.FROZEN, len(self.body)):
            x = self.body[i](x)
            if i in (6, 13):
                keep.append(x)
        x = self.top(x)
        for side, up, k in zip(self.side, self.up, reversed(keep)):
            y = side(k)
            x = F.interpolate(x, scale_factor=2.0, mode="nearest")
            x = up(x + y) if x.shape[1] == y.shape[1] else up(x[:, :y.shape[1]] + y)
        x = self.head(x)
        return self.kind(x), self.middle(x), self.offset(x), self.length(x)
