"""Per-user data in local PostgreSQL, tested against a separate lemo_test database
(same server and credentials as DATABASE_URL). Skipped when PostgreSQL isn't running."""

import os
import time
import unittest
from unittest import mock

from fastapi.testclient import TestClient

from lemo_analyzer import auth, server, userdata

TEST_DSN = os.environ.get("DATABASE_URL", "").rsplit("/", 1)[0] + "/lemo_test"


def _reachable() -> bool:
    try:
        import psycopg

        psycopg.connect(TEST_DSN, connect_timeout=3).close()
        return True
    except Exception:
        return False


ALICE = {"uid": "alice", "email": "alice@example.com", "name": "Alice", "exp": time.time() + 3600, "firebase": {"sign_in_provider": "google.com"}}
BOB = {**ALICE, "uid": "bob", "email": "bob@example.com", "name": "Bob"}


@unittest.skipUnless(os.environ.get("DATABASE_URL") and _reachable(), "local PostgreSQL (lemo_test) not available")
class UserDataTests(unittest.TestCase):
    def setUp(self):
        # never real email from a test, whatever analyzer/.env holds (the relay, Gmail)
        no_mail = mock.patch.dict(os.environ, {"MAIL_RELAY_URL": "", "MAIL_RELAY_SECRET": "", "EMAIL_USER": "", "EMAIL_PASS": ""})
        no_mail.start()
        self.addCleanup(no_mail.stop)
        userdata.use(TEST_DSN)
        userdata.status()  # connect + create tables
        userdata._q("TRUNCATE lemo_top_hits, lemo_song_vocal, lemo_tests, lemo_likes, lemo_song_stats, lemo_top, lemo_daily, lemo_requests, lemo_prefs, lemo_songs, lemo_users")
        userdata._sung["at"] = 0.0
        tokens = {"Bearer a": ALICE, "Bearer b": BOB}

        def verify(header):
            if header not in tokens:
                raise auth.AuthError("sign in with Google first")
            return tokens[header]

        self.patch = mock.patch.object(auth, "verify", side_effect=verify)
        self.patch.start()
        self.c = TestClient(server.app)

    def tearDown(self):
        self.patch.stop()
        userdata.use(None)

    def call(self, method, path, who="a", **kw):
        return self.c.request(method, path, headers={"Authorization": f"Bearer {who}"} if who else {}, **kw)

    def test_a_save_before_the_profile_exists_still_works(self):
        r = self.call("PUT", "/api/me/songs/yt-abcdefghijk", json={"title": "First", "addedAt": 1})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.call("GET", "/api/me").json()["songs"][0]["title"], "First")

    def test_needs_sign_in(self):
        self.assertEqual(self.call("GET", "/api/me", who=None).status_code, 401)

    def test_likes_are_per_user_newest_first_and_need_sign_in(self):
        a, b = "yt-abcdefghijk", "yt-bbbbbbbbbbb"
        self.assertEqual(self.call("GET", "/api/me/likes").json(), [])
        self.assertTrue(self.call("PUT", f"/api/me/likes/{a}").json()["liked"])
        time.sleep(0.01)
        self.call("PUT", f"/api/me/likes/{b}")
        self.call("PUT", f"/api/me/likes/{a}")  # liking twice changes nothing
        self.assertEqual(self.call("GET", "/api/me/likes").json(), [b, a])
        self.assertEqual(self.call("GET", "/api/me/likes", who="b").json(), [])  # Bob's are his own
        self.assertFalse(self.call("DELETE", f"/api/me/likes/{b}").json()["liked"])
        self.assertEqual(self.call("GET", "/api/me/likes").json(), [a])
        # a guest is asked to sign in; a made-up id is refused
        self.assertEqual(self.call("PUT", f"/api/me/likes/{a}", who=None).status_code, 401)
        self.assertEqual(self.call("GET", "/api/me/likes", who=None).status_code, 401)
        self.assertEqual(self.call("PUT", "/api/me/likes/../../etc").status_code, 404)
        self.assertEqual(self.call("PUT", "/api/me/likes/nope").status_code, 400)

    def test_tests_started_are_counted_per_song(self):
        sid = "yt-abcdefghijk"
        for _ in range(3):
            self.call("POST", "/api/stats/test", who=None, json={"finished": False, "songId": sid})
        self.call("POST", "/api/stats/test", who=None, json={"finished": True, "seconds": 60, "songId": sid})
        self.call("POST", "/api/stats/test", who=None, json={"finished": False, "songId": "not a song"})  # counted for the day only
        self.assertEqual(userdata.tests_started(max_age=0), {sid: 3})
        self.assertEqual(self.c.get("/api/stats").json()["testsStarted"], 4)

    def test_settings_round_trip_and_newer_wins(self):
        self.assertEqual(self.call("GET", "/api/me").json()["settings"], None)
        self.assertTrue(self.call("PUT", "/api/me/settings", json={"settings": {"theme": "ink"}, "updatedAt": 2000}).json()["saved"])
        # an older write (another device that was offline) doesn't overwrite it
        self.assertFalse(self.call("PUT", "/api/me/settings", json={"settings": {"theme": "sage"}, "updatedAt": 1000}).json()["saved"])
        me = self.call("GET", "/api/me").json()
        self.assertEqual(me["settings"], {"theme": "ink"})
        self.assertEqual(me["settingsUpdatedAt"], 2000)

    def test_each_user_only_sees_their_own_data(self):
        self.call("PUT", "/api/me/prefs/yt-abcdefghijk", json={"prefs": {"offsetMs": 40}, "updatedAt": 1})
        self.call("PUT", "/api/me/songs/yt-abcdefghijk", json={"title": "Song", "artist": "A", "duration": 200, "addedAt": 5})
        self.assertEqual(self.call("GET", "/api/me/prefs/yt-abcdefghijk").json()["prefs"], {"offsetMs": 40})
        self.assertEqual(self.call("GET", "/api/me/prefs/yt-abcdefghijk", who="b").status_code, 404)
        self.assertEqual(len(self.call("GET", "/api/me").json()["songs"]), 1)
        self.assertEqual(self.call("GET", "/api/me", who="b").json()["songs"], [])

    def test_prefs_newer_wins(self):
        self.call("PUT", "/api/me/prefs/demo-kettle-morning", json={"prefs": {"offsetMs": 1}, "updatedAt": 10})
        self.assertFalse(self.call("PUT", "/api/me/prefs/demo-kettle-morning", json={"prefs": {"offsetMs": 2}, "updatedAt": 5}).json()["saved"])
        self.assertEqual(self.call("GET", "/api/me/prefs/demo-kettle-morning").json()["prefs"], {"offsetMs": 1})

    def test_removing_a_song_removes_its_data(self):
        self.call("PUT", "/api/me/songs/up-1234567890abcdef", json={"title": "Mine", "addedAt": 1})
        self.call("PUT", "/api/me/prefs/up-1234567890abcdef", json={"prefs": {"x": 1}, "updatedAt": 1})
        self.call("DELETE", "/api/me/songs/up-1234567890abcdef")
        self.assertEqual(self.call("GET", "/api/me").json()["songs"], [])
        self.assertEqual(self.call("GET", "/api/me/prefs/up-1234567890abcdef").status_code, 404)

    def test_requested_song_reaches_everyone_who_asked_when_ready(self):
        url = "https://www.youtube.com/watch?v=AbCdEfGhIjK"
        with mock.patch.object(server, "_oembed", return_value=("Song", "Singer")):
            r = self.call("POST", "/api/requests", data={"url": url})
            self.call("POST", "/api/requests", who="b", data={"url": url})
        self.assertEqual(r.json()["state"], "requested")
        self.assertEqual([x["songId"] for x in self.call("GET", "/api/requests").json()], ["yt-AbCdEfGhIjK"])
        self.assertEqual(userdata.pending_requests()[0]["people"], 2)
        server.deliver_requests()  # not analysed yet: still waiting
        self.assertEqual(len(self.call("GET", "/api/requests").json()), 1)
        with mock.patch.object(server.remote, "has", return_value=True):
            server.deliver_requests()
        for who in ("a", "b"):
            self.assertEqual(self.call("GET", "/api/requests", who=who).json(), [])
            self.assertEqual([s["songId"] for s in self.call("GET", "/api/me", who=who).json()["songs"]], ["yt-AbCdEfGhIjK"])

    def test_the_owner_is_told_about_each_new_request_once(self):
        url = "https://www.youtube.com/watch?v=AbCdEfGhIjK"
        self.call("GET", "/api/me")  # signed in: their name is known
        self.call("GET", "/api/me", who="b")
        with mock.patch.object(server, "_oembed", return_value=("Song", "Singer")):
            self.call("POST", "/api/requests", data={"url": url})
            self.call("POST", "/api/requests", who="b", data={"url": url})
        with mock.patch.object(server.mailer, "tell_owner", return_value=False) as mail:
            server.tell_owner()  # no mail server here: they wait
        self.assertEqual(len(userdata.untold_requests()), 2)
        with mock.patch.object(server.mailer, "tell_owner", return_value=True) as mail:
            server.tell_owner()
            server.tell_owner()  # already told: no second email
        sent = mail.call_args_list[0].args[0]
        self.assertEqual([(r["name"], r["title"], r["waiting"]) for r in sent], [("Alice", "Song", 2), ("Bob", "Song", 2)])
        self.assertEqual(mail.call_count, 1)
        with mock.patch.object(server, "_oembed", return_value=("Song", "Singer")):
            self.call("POST", "/api/requests", data={"url": url})  # asked again
        self.assertEqual(userdata.untold_requests(), [])

    def test_a_link_from_another_site_is_delivered_as_the_song_picked_for_it(self):
        # asked for before only YouTube links were accepted
        self.call("GET", "/api/me")
        r = {"id": "rq-0123456789abcdef"}
        userdata.request_song("alice", r["id"], "https://open.spotify.com/track/abc123", "Kesariya", None)
        self.assertIsNone(userdata.pending_requests()[0]["target"])  # nothing to add yet
        userdata.set_target(r["id"], "yt-AbCdEfGhIjK")
        with mock.patch.object(server.remote, "has", return_value=True):
            server.deliver_requests()
        self.assertEqual([s["songId"] for s in self.call("GET", "/api/me").json()["songs"]], ["yt-AbCdEfGhIjK"])

    def test_everyone_sees_what_is_coming_and_anyone_can_analyse_it_for_them(self):
        self.call("GET", "/api/me")  # profiles (names shown with the request)
        self.call("GET", "/api/me", who="b")
        r = {"id": "rq-0123456789abcdef"}
        for uid in ("alice", "bob"):
            userdata.request_song(uid, r["id"], "https://open.spotify.com/track/abc123", "Kesariya", "Arijit Singh")
        board = self.call("GET", "/api/requests/all", who="b").json()
        [p] = board["pending"]
        self.assertEqual((p["title"], p["people"], p["names"], p["mine"]), ("Kesariya", 2, ["Alice", "Bob"], True))
        self.assertEqual(p["usernames"], ["alice", "bob"])  # each name links to their profile
        self.assertEqual(board["added"], [])
        # Bob analyses his own copy on his device: it's stored as an upload, then given to everyone who asked
        target = "up-1234567890abcdef"
        self.assertEqual(self.call("POST", f"/api/requests/{r['id']}/fulfil", who="b", json={"target": target}).status_code, 409)  # not stored
        with mock.patch.object(server.remote, "has", return_value=True):
            self.assertEqual(self.call("POST", f"/api/requests/{r['id']}/fulfil", who="b", json={"target": target}).status_code, 200)
            self.assertEqual(self.call("POST", f"/api/requests/{r['id']}/fulfil", json={"target": target}).status_code, 404)  # done already
        for who in ("a", "b"):
            self.assertEqual([s["songId"] for s in self.call("GET", "/api/me", who=who).json()["songs"]], [target])
        board = self.call("GET", "/api/requests/all").json()
        self.assertEqual(board["pending"], [])
        self.assertEqual((board["added"][0]["target"], board["added"][0]["helper"]), (target, "Bob"))

    def test_only_youtube_links_can_be_asked_for(self):
        for url in ("https://open.spotify.com/track/abc123", "https://drive.google.com/file/d/x/view", "https://www.youtube.com/@channel"):
            self.assertEqual(self.call("POST", "/api/requests", data={"url": url}).status_code, 400, url)
        self.assertEqual(userdata.pending_requests(), [])

    def test_a_request_can_be_cancelled(self):
        with mock.patch.object(server, "_oembed", return_value=(None, None)):
            self.call("POST", "/api/requests", data={"url": "https://youtu.be/AbCdEfGhIjK"})
        self.call("DELETE", "/api/requests/yt-AbCdEfGhIjK")
        self.assertEqual(self.call("GET", "/api/requests").json(), [])

    def test_database_down_is_a_clear_error_not_a_crash(self):
        with mock.patch.object(userdata, "pool", side_effect=userdata.Unavailable("database unreachable: test")):
            r = self.call("GET", "/api/me")
        self.assertEqual(r.status_code, 503)
        self.assertIn("unreachable", r.json()["detail"])


    # ---- profiles ----
    def test_a_first_username_comes_from_gmail_and_clashes_get_a_number(self):
        self.call("GET", "/api/me")
        self.assertEqual(self.call("GET", "/api/me/profile").json()["username"], "alice")
        with mock.patch.dict(BOB, {"email": "alice@other.com"}):
            self.call("GET", "/api/me", who="b")
        self.assertEqual(userdata.username_of("bob"), "alice1")

    def test_changing_the_username(self):
        self.call("GET", "/api/me")
        self.call("GET", "/api/me", who="b")
        self.assertEqual(self.call("PUT", "/api/me/username", json={"username": "x"}).status_code, 400)
        self.assertEqual(self.call("PUT", "/api/me/username", json={"username": "BOB"}).json()["detail"], "that name is taken")
        self.assertEqual(self.call("PUT", "/api/me/username", json={"username": "Ali.Sings"}).json()["username"], "Ali.Sings")
        self.assertEqual(self.call("GET", "/api/users/ali.sings", who=None).json()["username"], "Ali.Sings")

    def test_tests_build_the_profile_and_others_see_only_the_days(self):
        self.call("GET", "/api/me")
        self.call("POST", "/api/stats/test", json={"finished": False, "songId": "yt-abcdefghijk", "day": "2026-11-20"})
        self.call("POST", "/api/stats/test", json={"finished": True, "seconds": 90, "songId": "yt-abcdefghijk", "day": "2026-11-20",
                                                   "title": "Song", "artist": "Singer", "score": 0.8, "scores": {"overall": 0.8, "shape": 0.7}})
        self.call("POST", "/api/stats/test", who=None, json={"finished": True, "seconds": 50})  # a guest: not anyone's history
        p = self.call("GET", "/api/me/profile").json()
        self.assertEqual((p["testsStarted"], p["testsFinished"], p["seconds"]), (1, 1, 90))
        self.assertEqual(p["history"][0]["title"], "Song")
        self.assertEqual(p["days"], [{"day": "2026-11-20", "tests": 1, "seconds": 90.0}])
        pub = self.call("GET", "/api/users/alice", who=None).json()
        self.assertEqual(set(pub), {"username", "photo", "joined", "days", "testsStarted", "testsFinished", "seconds", "average", "last10", "topPlaces", "bestPlace", "practiceDays", "bestPracticePlace", "allTimePlace", "bio", "links", "voice"})
        self.assertEqual((pub["testsFinished"], pub["last10"]), (1, 0.8))
        self.assertNotIn("history", pub)
        self.assertEqual(self.call("GET", "/api/users/nobody", who=None).status_code, 404)

    def test_finding_singers(self):
        self.call("GET", "/api/me")
        self.call("GET", "/api/me", who="b")
        self.assertEqual([u["username"] for u in self.call("GET", "/api/users?q=li", who=None).json()], ["alice"])
        self.assertEqual(self.call("GET", "/api/users?q=%25", who=None).json(), [])

    def test_earlier_tests_are_brought_into_the_history_once(self):
        self.call("PUT", "/api/me/prefs/yt-abcdefghijk", json={"prefs": {"attempts": [
            {"id": "1", "at": 1763600000000, "phrase": None, "scores": {"overall": 0.6}, "keyOffset": 0},
            {"id": "2", "at": 1763600100000, "phrase": 3, "scores": {"overall": 0.9}, "keyOffset": 0}]}, "updatedAt": 1})
        self.assertEqual(userdata.backfill_tests(), 1)
        self.assertEqual(userdata.backfill_tests(), 0)


if __name__ == "__main__":
    unittest.main()
