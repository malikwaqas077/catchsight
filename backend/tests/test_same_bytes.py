from pathlib import Path

from test_api import report


def test_the_browser_test_uses_the_servers_bytes():
    assert (Path(__file__).parents[2] / "frontend/src/core/message.hex").read_text().strip() == report(1).hex()
