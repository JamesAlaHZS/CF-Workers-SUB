import unittest, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import sync_vmess as m


class Sync(unittest.TestCase):
    def test_refresh(self):
        s = "https://a\nhttps://b\nhttps://c\nhttps://192.0.2.1:5000/api/v1/client/subscribe?token=test\nvmess://mine"
        a, h = m.merge(s, ["vmess://1", "vmess://mine"], [])
        self.assertEqual(a, s + "\nvmess://1")
        b, k = m.merge(a, ["vmess://2"], h)
        self.assertEqual(b, s + "\nvmess://2")
        self.assertEqual(m.merge(b, ["vmess://2"], k), (b, k))

    def test_invalid(self):
        for data in [b"", b"error code: 1003", b"dm1lc3M6Ly94"]:
            with self.assertRaises(ValueError):
                m.decode(data)


if __name__ == "__main__":
    unittest.main()
