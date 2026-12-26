import copy

import pytest
import torch
import torch.nn as nn

from dw import speed_up


@pytest.mark.parametrize("k,s,h,w", [(3, 1, 9, 12), (3, 2, 10, 12), (5, 1, 10, 7), (3, 2, 9, 11)])
def test_same_as_pytorch(k, s, h, w):
    a = nn.Conv2d(6, 6, k, s, k // 2, groups=6, bias=False)
    b = nn.Conv2d(6, 6, k, s, k // 2, groups=6, bias=False)
    b.load_state_dict(a.state_dict())
    speed_up(nn.Sequential(b))
    x, y = torch.randn(2, 6, h, w, requires_grad=True), None
    y = x.detach().clone().requires_grad_()
    p, q = a(x), b(y)
    g = torch.randn_like(p)
    p.backward(g), q.backward(g)
    for u, v in ((p, q), (x.grad, y.grad), (a.weight.grad, b.weight.grad)):
        assert torch.allclose(u, v, atol=1e-5)


def test_a_copy_uses_its_own_weights():
    a = nn.Conv2d(4, 4, 3, 1, 1, groups=4, bias=False)
    net = speed_up(nn.Sequential(a))
    other = copy.deepcopy(net)
    other[0].weight.data.zero_()
    x = torch.randn(1, 4, 8, 8)
    assert other(x).abs().max() == 0 and net(x).abs().max() > 0
