"""The admin's view of a take (private voice, by a key made on the server) and lowering a
score with a reason the singer is told (against lemo_test; skipped without PostgreSQL)."""

import json
import os
import time
import unittest
from unittest import mock

from lemo_analyzer import mailer, top, userdata
from tests import test_top as base
from tests.test_userdata import TEST_DSN, _reachable


@unittest.skipUnless(os.environ.get("DATABASE_URL") and _reachable(), "local PostgreSQL (lemo_test) not available")
class AdminTakeTests(unittest.TestCase):
    def tearDown(self):
        base.TopTests.tearDown(self)

    def setUp(self):
        base.TopTests.setUp(self)
        userdata._q("TRUNCATE lemo_notices")
        self.key = mock.patch.object(top, "_admin_key", return_value=b"k" * 32)
        self.key.start()
        self.addCleanup(self.key.stop)

    def take(self, score=0.8, private=True):
        meta = {"songId": "yt-abcdefghijk", "title": "Song", "artist": "Singer", "score": score, "seconds": 75.0,
                "from": 10.0, "to": 85.0, "start": 9.5, "keyOffset": 0, "scores": {"overall": score, "pitch": 0.9, "timing": None}}
        files = {"frames": ("frames.json", json.dumps({"t": [i / 100 for i in range(50)], "m": [60.0] * 50, "c": [0.9] * 50}), "application/json")}
        tid = self.c.post("/api/top/submit", headers={"Authorization": "Bearer a"}, data={"meta": json.dumps(meta)}, files=files).json()["id"]
        _wav = base._wav
        r = self.c.post(f"/api/top/{tid}/{'private-voice' if private else 'voice'}", headers={"Authorization": "Bearer a"},
                        files={"voice": ("v.wav", _wav(), "audio/wav")})
        self.assertEqual(r.status_code, 200, r.text)
        return tid

    def test_admin_key_opens_a_private_voice_for_that_take_only(self):
        other = self.take()
        self.assertEqual(self.c.get(f"/api/top/{other}/voice", headers={"Authorization": "Bearer b"}).status_code, 404)
        key = top.admin_view_token(other)
        self.assertEqual(self.c.get(f"/api/top/{other}/voice?admin={key}").status_code, 200)
        self.assertTrue(self.c.get(f"/api/top/{other}?admin={key}").json()["hasVoice"])
        self.assertFalse(self.c.get(f"/api/top/{other}").json()["hasVoice"])
        self.assertEqual(self.c.get(f"/api/top/someothertake/voice?admin={key}").status_code, 404)  # another take's key
        self.assertFalse(top.admin_view_ok(other, key, now=time.time() + top.ADMIN_VIEW_SECONDS + 5))  # expired
        self.assertFalse(top.admin_view_ok(other, "garbage"))
        self.assertFalse(top.admin_view_ok(other, key[:-1] + ("0" if key[-1] != "0" else "1")))

    def test_lowering_a_score_moves_it_and_tells_the_singer(self):
        tid = self.take(score=0.8)
        self.c.post("/api/top/submit", headers={"Authorization": "Bearer b"}, data={"meta": json.dumps({
            "songId": "yt-abcdefghijk", "score": 0.6, "seconds": 75.0, "from": 0, "to": 75, "start": 0, "keyOffset": 0})},
            files={"frames": ("f.json", json.dumps({"t": [i / 100 for i in range(50)], "m": [60.0] * 50, "c": [0.9] * 50}), "application/json")})
        with mock.patch.object(mailer, "notify_score_changed", return_value=True) as mail:
            r = top.adjust(tid, 0.5, "Played the original vocals into the mic", {"pitch": 0.4, "timing": 0.3, "bogus": 0.1})
        self.assertEqual((r["score"], r["from"], r["rank"], r["emailed"]), (0.5, 0.8, 2, True))
        mail.assert_called_once()
        self.assertEqual(mail.call_args.args[0], "alice@example.com")
        board = self.c.get("/api/top").json()["entries"]
        self.assertEqual([(e["score"], e["adjusted"]) for e in board], [(0.6, False), (0.5, True)])
        # the singer sees why; others only that it changed
        mine = self.c.get(f"/api/top/{tid}", headers={"Authorization": "Bearer a"}).json()["meta"]
        self.assertEqual(mine["adjusted"]["reason"], "Played the original vocals into the mic")
        self.assertEqual(mine["scores"], {"overall": 0.5, "pitch": 0.4, "timing": 0.3})
        self.assertNotIn("adjustments", mine)
        theirs = self.c.get(f"/api/top/{tid}", headers={"Authorization": "Bearer b"}).json()["meta"]
        self.assertNotIn("reason", theirs["adjusted"])
        self.assertEqual(theirs["adjusted"]["original"], 0.8)
        self.assertEqual(theirs["adjusted"]["parts"], ["pitch", "timing"])
        # the notice, for the singer only
        n = self.c.get("/api/me/notices", headers={"Authorization": "Bearer a"}).json()
        self.assertEqual(len(n), 1)
        self.assertIn("80.00% → 50.00%", n[0]["body"])
        self.assertIn("original vocals", n[0]["body"])
        self.assertEqual(self.c.get("/api/me/notices", headers={"Authorization": "Bearer b"}).json(), [])
        # lowered again: the history keeps both, the original stays the first score
        top.adjust(tid, 0.45, "And a second look", email=False)
        m = userdata.top_get(tid)["meta"]
        self.assertEqual([a["to"] for a in m["adjustments"]], [0.5, 0.45])
        self.assertEqual(m["adjusted"]["original"], 0.8)

    def test_a_change_needs_a_reason_and_a_real_change(self):
        tid = self.take(score=0.8)
        for score, reason, parts, msg in [(0.5, "no", None, "say why"), (0.8, "a fair reason", None, "nothing was changed"),
                                          (0.8, "a fair reason", {"pitch": 0.9}, "nothing was changed"),
                                          (1.5, "a fair reason", None, "0 to 100"), (0.7, "a fair reason", {"pitch": 2}, "pitch: a number")]:
            with self.assertRaises(top.Rejected) as cm:
                top.adjust(tid, score, reason, parts, email=False)
            self.assertIn(msg, str(cm.exception))
        with self.assertRaises(top.Rejected):
            top.adjust("nope", 0.1, "a fair reason")
        self.assertEqual(userdata.top_get(tid)["score"], 0.8)

    def test_a_guest_gets_the_notice_but_no_email(self):
        meta = {"songId": "yt-abcdefghijk", "score": 0.7, "seconds": 75.0, "from": 0, "to": 75, "start": 0, "keyOffset": 0}
        tid = self.c.post("/api/top/submit", data={"meta": json.dumps(meta)},
                          files={"frames": ("f.json", json.dumps({"t": [i / 100 for i in range(50)], "m": [60.0] * 50, "c": [0.9] * 50}), "application/json")}).json()["id"]
        with mock.patch.object(mailer, "notify_score_changed") as mail:
            r = top.adjust(tid, 0.6, "Silence most of the time")
        mail.assert_not_called()
        self.assertTrue(r["guest"])
        self.assertEqual(len(self.c.get("/api/me/notices").json()), 1)  # same address: the same guest



    def test_a_score_can_go_up_too(self):
        tid = self.take(score=0.6)
        with mock.patch.object(mailer, "notify_score_changed", return_value=True):
            r = top.adjust(tid, 0.75, "The pitch detector missed the falsetto notes", {"pitch": 0.95})
        self.assertEqual((r["from"], r["score"]), (0.6, 0.75))
        m = userdata.top_get(tid)["meta"]
        self.assertEqual(m["scores"]["pitch"], 0.95)
        self.assertEqual(m["adjusted"]["parts"], ["pitch"])
        n = self.c.get("/api/me/notices", headers={"Authorization": "Bearer a"}).json()
        self.assertIn("60.00% → 75.00%", n[0]["body"])
