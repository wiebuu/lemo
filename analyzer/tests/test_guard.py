"""guard.py: impostor crawlers refused, floods slowed, the API kept out of search engines."""

import time
import unittest
from unittest import mock

from fastapi.testclient import TestClient

from lemo_analyzer import bots, guard, server

GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"


class GuardTests(unittest.TestCase):
    def setUp(self):
        guard._window.clear()
        guard._verdicts.clear()

    def test_a_flood_from_one_address_is_slowed(self):
        now = time.time()
        self.assertFalse(any(guard.too_many("1.2.3.4", now) for _ in range(guard.PER_MINUTE)))
        self.assertTrue(guard.too_many("1.2.3.4", now))
        self.assertFalse(guard.too_many("5.6.7.8", now))  # others aren't affected
        self.assertFalse(guard.too_many("1.2.3.4", now + 61))  # a new minute

    def test_a_fake_googlebot_is_refused_once_checked_a_real_one_never(self):
        verdicts = {"9.9.9.9": "spoofed_bot", "66.249.66.1": "verified_bot"}
        with mock.patch.object(bots, "classify", side_effect=lambda ua, ip, **kw: {"cls": verdicts[ip]}):
            self.assertFalse(guard.impostor(GOOGLEBOT, "9.9.9.9"))  # not known yet: let through, checked in the background
            self.assertFalse(guard.impostor(GOOGLEBOT, "66.249.66.1"))
            for _ in range(50):
                if all(v != "checking" for v in guard._verdicts.values()):
                    break
                time.sleep(0.02)
            self.assertTrue(guard.impostor(GOOGLEBOT, "9.9.9.9"))
            self.assertFalse(guard.impostor(GOOGLEBOT, "66.249.66.1"))
        self.assertFalse(guard.impostor("Mozilla/5.0 (iPhone)", "9.9.9.9"))  # people are never checked

    def test_the_api_has_its_own_robots_and_safety_headers(self):
        c = TestClient(server.app)
        r = c.get("/robots.txt")
        self.assertEqual(r.text, "User-agent: *\nDisallow: /\n")
        self.assertEqual(r.headers["x-content-type-options"], "nosniff")
        self.assertEqual(r.headers["x-frame-options"], "DENY")
        with mock.patch.object(guard, "impostor", return_value=True):
            self.assertEqual(c.get("/api/health").status_code, 403)
        with mock.patch.object(guard, "too_many", return_value=True):
            self.assertEqual(c.get("/api/health").status_code, 429)


if __name__ == "__main__":
    unittest.main()
