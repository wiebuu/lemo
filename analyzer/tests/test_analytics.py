"""Visitor analytics: crawler detection, networks, the GeoIP reader, sources, and (with the
local lemo_test PostgreSQL) collecting visits and the dashboard's numbers."""

import ipaddress
import os
import struct
import time
import unittest
from datetime import date, timedelta
from unittest import mock

from fastapi.testclient import TestClient

from lemo_analyzer import analytics, bots, geoip, server, userdata

REAL_TIDY = analytics.tidy
CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-A146B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
GOOGLEBOT = "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
BINGBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/131.0.0.0 Safari/537.36"
FB = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"
CUBOT = "Mozilla/5.0 (Linux; Android 12; CUBOT KingKong 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"


class CrawlerTests(unittest.TestCase):
    def test_user_agents(self):
        self.assertEqual(bots.match(GOOGLEBOT), ("Googlebot", "google"))
        self.assertEqual(bots.match(BINGBOT), ("Bingbot", "bing"))
        self.assertEqual(bots.match(FB), ("facebookexternalhit", "meta"))
        self.assertEqual(bots.match("Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)")[1], "other")
        self.assertEqual(bots.match("curl/8.4.0")[1], "automation")
        self.assertEqual(bots.match("Mozilla/5.0 HeadlessChrome/120.0")[1], "automation")
        self.assertEqual(bots.match("")[0], "Other bot")
        for ua in (CHROME_ANDROID, CHROME_MAC, IPHONE, CUBOT):
            self.assertIsNone(bots.match(ua), ua)

    def test_verified_only_with_proof(self):
        rng = bots.Ranges({"google": ["66.249.64.0/27", "2001:4860:4801:10::/64"], "bing": ["157.55.39.0/24"]})
        never = lambda ip: (True, None)  # noqa: E731  (DNS answered: no matching name)
        self.assertEqual(bots.classify(GOOGLEBOT, "66.249.64.5", rng=rng, dns=never)["cls"], "verified_bot")
        self.assertEqual(bots.classify(GOOGLEBOT, "2001:4860:4801:10::9", rng=rng, dns=never)["verify"], "ranges")
        # says Googlebot, from somewhere else: spoofed (once DNS has answered), pending before
        self.assertEqual(bots.classify(GOOGLEBOT, "5.6.7.8", rng=rng, dns=never)["cls"], "spoofed_bot")
        self.assertEqual(bots.classify(GOOGLEBOT, "5.6.7.8", rng=rng, dns=lambda ip: (False, None))["verify"], "pending")
        # forward-confirmed reverse DNS
        g = bots.classify(GOOGLEBOT, "66.249.90.1", rng=rng, dns=lambda ip: (True, "crawl-66-249-90-1.googlebot.com"))
        self.assertEqual((g["cls"], g["verify"]), ("verified_bot", "dns"))
        self.assertEqual(bots.classify(GOOGLEBOT, "1.1.1.1", rng=rng, dns=lambda ip: (True, "googlebot.com.evil.example"))["cls"], "spoofed_bot")
        # Meta: its own network
        self.assertEqual(bots.classify(FB, "31.13.1.1", asn=32934, rng=rng, dns=never)["cls"], "verified_bot")
        self.assertEqual(bots.classify(FB, "9.9.9.9", asn=16509, rng=rng, dns=never)["cls"], "spoofed_bot")
        # unverifiable crawlers are only "declared"
        self.assertEqual(bots.classify("AhrefsBot/7.0", "1.2.3.4", rng=rng, dns=never)["cls"], "declared_bot")

    def test_a_cloud_network_never_makes_a_bot(self):
        rng = bots.Ranges({})
        v = bots.classify(CHROME_MAC, "3.4.5.6", asn=16509, rng=rng, dns=lambda ip: (True, None))
        self.assertEqual(v["cls"], "human")
        self.assertEqual(bots.network_type(16509, "AMAZON-02"), "hosting")
        self.assertEqual(bots.network_type(64512, "Example Cloud Hosting Ltd"), "hosting")
        self.assertEqual(bots.network_type(55836, "Reliance Jio Infocomm Limited"), "isp")
        self.assertEqual(bots.network_type(36183, "Akamai Technologies"), "relay")
        self.assertEqual(bots.network_type(None, None), "unknown")

    def test_ranges_merge_and_reject_neighbours(self):
        r = bots.Ranges({"x": ["10.0.0.0/8", "10.1.0.0/16", "11.0.0.0/24", "11.0.1.0/24"]})
        self.assertTrue(r.contains("x", "10.200.0.1"))
        self.assertTrue(r.contains("x", "11.0.1.255"))
        self.assertFalse(r.contains("x", "11.0.2.0"))
        self.assertFalse(r.contains("x", "9.255.255.255"))
        self.assertFalse(r.contains("y", "10.0.0.1"))
        self.assertFalse(r.contains("x", "not an ip"))
        self.assertEqual(bots.parse_prefixes({"prefixes": [{"ipv4Prefix": "1.2.3.0/24"}, {"ipv6Prefix": "::/0"}, "junk"]}), ["1.2.3.0/24", "::/0"])

    def test_dns_names(self):
        self.assertTrue(bots.host_matches("msnbot-157-55-39-1.search.msn.com", bots.RDNS["bing"]))
        self.assertFalse(bots.host_matches("search.msn.com.example.org", bots.RDNS["bing"]))
        self.assertFalse(bots.host_matches(None, bots.RDNS["google"]))

    def test_device_os_browser(self):
        self.assertEqual(bots.device(CHROME_ANDROID), "mobile")
        self.assertEqual(bots.device(IPHONE), "mobile")
        self.assertEqual(bots.device(CHROME_MAC), "desktop")
        self.assertEqual(bots.device(CHROME_MAC, touch_points=5), "tablet")  # iPadOS
        self.assertEqual(bots.os_name(CHROME_ANDROID), "Android")
        self.assertEqual(bots.browser(IPHONE), "Safari")
        self.assertEqual(bots.browser(IPHONE + " [FBAN/FBIOS;FBAV/400.0]"), "In-app (Meta)")


class SourceTests(unittest.TestCase):
    def test_sources(self):
        s = analytics.source_of
        h = analytics.ref_host
        self.assertEqual(s(h("https://www.google.co.in/")), "search")
        self.assertEqual(s(h("https://l.facebook.com/l.php?u=x")), "social")
        self.assertEqual(s(h("https://m.youtube.com/watch?v=1")), "social")
        self.assertEqual(s(h("https://chatgpt.com/")), "ai")
        self.assertEqual(s(h("https://lemodysounds.online/help")), "internal")
        self.assertEqual(s(h("https://someblog.example/post")), "referral")
        self.assertEqual(s(None), "direct")
        self.assertEqual(s(None, in_app=True), "social")
        self.assertEqual(s(None, "instagram_bio"), "social")
        self.assertEqual(s(None, "newsletter"), "campaign")
        self.assertIsNone(h("not a url"))


# ---- a tiny MaxMind DB writer, for the reader's tests ------------------------------------------


def _enc(v) -> bytes:
    def head(kind, size):
        ext = b"" if size < 29 else bytes([size - 29])
        assert size < 285
        s = size if size < 29 else 29
        return (bytes([(kind << 5) | s]) if kind <= 7 else bytes([s, kind - 7])) + ext

    if isinstance(v, str):
        b = v.encode()
        return head(2, len(b)) + b
    if isinstance(v, bool):
        return head(14, int(v))
    if isinstance(v, int):
        b = v.to_bytes(max(1, (v.bit_length() + 7) // 8), "big") if v else b""
        return head(6 if v < 2 ** 32 else 9, len(b)) + b
    if isinstance(v, dict):
        return head(7, len(v)) + b"".join(_enc(k) + _enc(x) for k, x in v.items())
    if isinstance(v, list):
        return head(11, len(v)) + b"".join(_enc(x) for x in v)
    raise TypeError(v)


def make_mmdb(nets: dict[str, dict], record_size: int = 24, v6: bool = False) -> bytes:
    nodes = [[None, None]]
    datas: list[bytes] = []
    for cidr, rec in nets.items():
        n = ipaddress.ip_network(cidr)
        bits = int(n.network_address) + ((0xFFFF << 32) * 0 if not v6 or n.version == 6 else 0)
        width = 128 if v6 else 32
        plen = n.prefixlen + (96 if v6 and n.version == 4 else 0)
        node = 0
        for i in range(plen):
            bit = (bits >> (width - 1 - i)) & 1
            if i == plen - 1:
                nodes[node][bit] = ("d", len(datas))
            else:
                if not isinstance(nodes[node][bit], int):
                    nodes.append([None, None])
                    nodes[node][bit] = len(nodes) - 1
                node = nodes[node][bit]
        datas.append(_enc(rec))
    count = len(nodes)
    offs, o = [], 0
    for d in datas:
        offs.append(o)
        o += len(d)

    def val(r):
        if r is None:
            return count
        if isinstance(r, tuple):
            return count + 16 + offs[r[1]]
        return r

    tree = bytearray()
    for left, right in nodes:
        a, b = val(left), val(right)
        if record_size == 24:
            tree += a.to_bytes(3, "big") + b.to_bytes(3, "big")
        elif record_size == 28:
            tree += (a & 0xFFFFFF).to_bytes(3, "big") + bytes([((a >> 24) << 4) | (b >> 24)]) + (b & 0xFFFFFF).to_bytes(3, "big")
        else:
            tree += struct.pack(">II", a, b)
    meta = {"node_count": count, "record_size": record_size, "ip_version": 6 if v6 else 4, "database_type": "test",
            "binary_format_major_version": 2, "binary_format_minor_version": 0, "languages": ["en"]}
    return bytes(tree) + b"\x00" * 16 + b"".join(datas) + b"\xab\xcd\xefMaxMind.com" + _enc(meta)


class GeoIPTests(unittest.TestCase):
    def test_reader(self):
        for rs in (24, 28, 32):
            db = geoip.MMDB(data=make_mmdb({"1.2.3.0/24": {"country": {"iso_code": "IN"}},
                                             "8.0.0.0/8": {"autonomous_system_number": 16509, "autonomous_system_organization": "AMAZON-02"}},
                                            record_size=rs))
            self.assertEqual(db.lookup("1.2.3.200"), {"country": {"iso_code": "IN"}}, rs)
            self.assertEqual(db.lookup("8.8.8.8")["autonomous_system_number"], 16509)
            self.assertIsNone(db.lookup("1.2.4.1"))
            self.assertIsNone(db.lookup("::1"))
            self.assertIsNone(db.lookup("garbage"))

    def test_ipv6_database_answers_ipv4(self):
        db = geoip.MMDB(data=make_mmdb({"1.2.3.0/24": {"country": {"iso_code": "JP"}}, "2400:cb00::/32": {"country": {"iso_code": "US"}}}, v6=True))
        self.assertEqual(db.lookup("1.2.3.4")["country"]["iso_code"], "JP")
        self.assertEqual(db.lookup("::ffff:1.2.3.4")["country"]["iso_code"], "JP")
        self.assertEqual(db.lookup("2400:cb00:1::1")["country"]["iso_code"], "US")
        self.assertIsNone(db.lookup("2400:cb01::1"))


# ---- collecting and reporting (local PostgreSQL) ---------------------------------------------

TEST_DSN = os.environ.get("DATABASE_URL", "").rsplit("/", 1)[0] + "/lemo_test"


def _reachable() -> bool:
    try:
        import psycopg

        psycopg.connect(TEST_DSN, connect_timeout=3).close()
        return True
    except Exception:
        return False


GEO = {
    "1.1.1.1": {"country": "IN", "asn": 55836, "org": "Reliance Jio Infocomm Limited"},
    "2.2.2.2": {"country": "JP", "asn": 2516, "org": "KDDI"},
    "3.3.3.3": {"country": "US", "asn": 16509, "org": "AMAZON-02"},
    "66.249.66.1": {"country": "US", "asn": 15169, "org": "GOOGLE"},
    "6.6.6.6": {"country": "DE", "asn": 64500, "org": "Some ISP"},
}


@unittest.skipUnless(os.environ.get("DATABASE_URL") and _reachable(), "local PostgreSQL (lemo_test) not available")
class CollectTests(unittest.TestCase):
    def setUp(self):
        userdata.use(TEST_DSN)
        userdata.status()
        analytics._ready["ok"] = False
        analytics._q("SELECT 1")
        analytics._q("TRUNCATE lemo_sessions, lemo_pageviews, lemo_visitors, lemo_salts, lemo_excluded")
        analytics._excl["at"] = 0.0
        analytics._salts.clear()
        analytics._rate.clear()
        p = [mock.patch.object(geoip, "lookup", side_effect=lambda ip: GEO.get(ip, {"country": None, "asn": None, "org": None})),
             mock.patch.object(bots, "ranges", return_value=bots.Ranges({"google": ["66.249.64.0/19"]})),
             mock.patch.object(bots, "dns_check_later"),
             mock.patch.object(analytics, "tidy"),
             mock.patch.object(geoip, "refresh_later")]
        for x in p:
            x.start()
            self.addCleanup(x.stop)
        self.day = analytics.today()
        self.t0 = time.time()

    def tearDown(self):
        userdata.use(None)

    def pv(self, vid, sid, ip="1.1.1.1", ua=CHROME_ANDROID, at=None, **kw):
        return analytics.collect({"t": "pv", "v": vid, "s": sid, "p": kw.pop("p", "/"), **kw}, ip, ua, now=at or self.t0)

    def test_visitors_sessions_duration_and_no_raw_ip(self):
        self.pv("visitor-aaaaaaaa", "session-11111111", r="https://www.google.com/", p="/help")
        self.pv("visitor-aaaaaaaa", "session-11111111", at=self.t0 + 30, p="/about")
        analytics.collect({"t": "ping", "s": "session-11111111"}, "1.1.1.1", CHROME_ANDROID, now=self.t0 + 90)
        self.pv("visitor-bbbbbbbb", "session-22222222", ip="2.2.2.2", ua=IPHONE)
        # one address, two people (carrier NAT): two visitors
        self.pv("visitor-cccccccc", "session-33333333", ip="2.2.2.2", ua=IPHONE)
        r = analytics.report()
        t = r["totals"]
        self.assertEqual((t["visitors"], t["sessions"], t["pageviews"]), (3, 3, 4))
        self.assertEqual(t["new"], 3)
        self.assertEqual((t["dau"], t["wau"], t["mau"]), (3, 3, 3))
        self.assertAlmostEqual(t["avgDuration"], 30.0, places=0)  # (90 + 0 + 0) / 3
        self.assertAlmostEqual(t["pagesPerSession"], 4 / 3, places=2)
        self.assertEqual({c["key"]: c["visitors"] for c in r["countries"]}, {"IN": 1, "JP": 2})
        self.assertEqual({c["key"] for c in r["sources"]}, {"search", "direct"})
        self.assertEqual(r["pages"][0]["path"], "/")
        # no address stored anywhere, nor the browser's own ids
        dump = str(analytics._q("SELECT * FROM lemo_sessions")) + str(analytics._q("SELECT * FROM lemo_visitors"))
        for secret in ("1.1.1.1", "2.2.2.2", "visitor-aaaaaaaa", "session-11111111"):
            self.assertNotIn(secret, dump)

    def test_returning_visitors_and_rolling_actives(self):
        old = self.t0 - 10 * 86400
        self.pv("visitor-aaaaaaaa", "session-old11111", at=old)
        self.pv("visitor-aaaaaaaa", "session-new11111")
        self.pv("visitor-bbbbbbbb", "session-new22222")
        r = analytics.report(frm=self.day.isoformat(), to=self.day.isoformat())
        self.assertEqual((r["totals"]["new"], r["totals"]["returning"]), (1, 1))
        self.assertEqual(r["series"][-1]["returning"], 1)
        r = analytics.report(frm=(self.day - timedelta(days=12)).isoformat(), to=self.day.isoformat())
        last = r["series"][-1]
        self.assertEqual((last["dau"], last["wau"], last["mau"]), (2, 2, 2))
        ten_days_ago = next(x for x in r["series"] if x["day"] == analytics.today(old).isoformat())
        self.assertEqual((ten_days_ago["dau"], ten_days_ago["mau"]), (1, 1))

    def test_came_back_counts_even_when_the_first_visit_is_in_the_range(self):
        # counting started inside the range (the bug: "returning" was always 0 then)
        self.pv("visitor-aaaaaaaa", "session-a1111111", at=self.t0 - 3 * 86400)
        self.pv("visitor-aaaaaaaa", "session-a2222222")  # back today
        self.pv("visitor-bbbbbbbb", "session-b1111111")
        self.pv("visitor-bbbbbbbb", "session-b2222222", at=self.t0 + 3600)  # back the same day, a new visit
        self.pv("visitor-cccccccc", "session-c1111111")  # once
        t = analytics.report(frm=(self.day - timedelta(days=10)).isoformat())["totals"]
        self.assertEqual((t["visitors"], t["new"], t["returning"], t["returnVisits"]), (3, 3, 2, 2))
        today = analytics.report(frm=self.day.isoformat())
        self.assertEqual(today["series"][-1]["returning"], 2)

    def test_the_visits_behind_a_row(self):
        self.pv("visitor-aaaaaaaa", "session-a1111111", r="https://www.google.com/", p="/help")
        self.pv("visitor-aaaaaaaa", "session-a1111111", p="/top", at=self.t0 + 20)
        self.pv("visitor-bbbbbbbb", "session-b1111111", ip="2.2.2.2", ua=IPHONE, at=self.t0 + 5)
        self.pv("visitor-aaaaaaaa", "session-a2222222", at=self.t0 + 7200)
        v = analytics.visits("country", "IN")
        self.assertEqual((v["summary"]["visits"], v["summary"]["visitors"], v["summary"]["returnVisits"]), (2, 1, 1))
        first = v["items"][-1]
        self.assertEqual((first["site"], first["source"], first["entry"], first["visitNo"]), ("google.com", "search", "/help", 1))
        self.assertEqual([p[1] for p in first["pages"]], ["/help", "/top"])
        self.assertTrue(v["items"][0]["returning"])
        self.assertEqual(v["items"][0]["visitor"], first["visitor"])  # the same visitor, recognisable
        self.assertEqual(analytics.visits("page", "/top")["summary"]["visits"], 1)
        self.assertEqual(analytics.visits("ref_host", "google.com")["summary"]["visits"], 1)
        self.assertEqual(analytics.visits("device", "mobile", country="JP")["summary"]["visits"], 1)
        self.assertEqual(analytics.visits("kind", "returning")["summary"]["visits"], 1)
        self.assertEqual(analytics.visits("day", self.day.isoformat())["summary"]["visits"], 3)
        p = analytics.visits("all", per=5)
        self.assertEqual((p["pages"], len(p["items"])), (1, 3))
        with self.assertRaises(ValueError):
            analytics.visits("secret_column", "x")
        self.assertNotIn("1.1.1.1", str(analytics.visits("all")))  # still no address anywhere

    def test_crawlers_are_kept_apart_and_verified(self):
        self.pv("visitor-aaaaaaaa", "session-11111111")
        self.pv(None, "session-g1111111", ip="66.249.66.1", ua=GOOGLEBOT)  # renders JS: a beacon
        analytics.crawler_hit("66.249.66.1", GOOGLEBOT, "/api/catalog")
        analytics.crawler_hit("66.249.66.1", GOOGLEBOT, "/api/featured")
        analytics.crawler_hit("6.6.6.6", GOOGLEBOT, "/api/catalog")  # a fake one (DNS pending)
        analytics.crawler_hit("3.3.3.3", "python-requests/2.31", "/api/catalog")
        analytics.crawler_hit("1.1.1.1", CHROME_ANDROID, "/api/catalog")  # a person: not a crawler hit
        r = analytics.report()
        self.assertEqual(r["totals"]["visitors"], 1)
        by = {(c["operator"], c["cls"]): c["hits"] for c in r["crawlers"]}
        self.assertEqual(by[("google", "verified_bot")], 3)
        self.assertEqual(by[("google", "declared_bot")], 1)
        self.assertEqual(by[("automation", "declared_bot")], 1)
        self.assertNotIn(("automation", "human"), by)
        pending = next(c for c in r["crawlers"] if c["verify"] == "pending")
        self.assertEqual(pending["operator"], "google")
        self.assertEqual(analytics._q("SELECT COUNT(*) AS n FROM lemo_visitors", one=True)["n"], 1)

    def test_cloud_visitors_are_people_flagged_not_bots(self):
        self.pv("visitor-aaaaaaaa", "session-11111111", ip="3.3.3.3", ua=CHROME_MAC)
        self.pv("visitor-bbbbbbbb", "session-22222222", wd=True)
        self.pv("visitor-cccccccc", "session-33333333")
        r = analytics.report()
        self.assertEqual(r["totals"]["visitors"], 3)
        self.assertEqual(r["flags"]["flagged"], 2)
        self.assertEqual(analytics.report(quality="clean")["totals"]["visitors"], 1)
        self.assertEqual(analytics.report(quality="flagged")["totals"]["visitors"], 2)
        self.assertEqual(r["networks"][0]["org"], "AMAZON-02")

    def test_filters(self):
        self.pv("visitor-aaaaaaaa", "session-11111111", r="https://l.instagram.com/")
        self.pv("visitor-bbbbbbbb", "session-22222222", ip="2.2.2.2", ua=CHROME_MAC)
        self.assertEqual(analytics.report(country="JP")["totals"]["visitors"], 1)
        self.assertEqual(analytics.report(country="in")["totals"]["visitors"], 1)
        self.assertEqual(analytics.report(source="social")["totals"]["visitors"], 1)
        self.assertEqual(analytics.report(device="desktop")["totals"]["visitors"], 1)
        self.assertEqual(analytics.report(device="tablet")["totals"]["visitors"], 0)
        self.assertEqual(analytics.report(source="bogus")["totals"]["visitors"], 2)  # unknown filter values ignored

    def test_no_stored_id_falls_back_to_a_daily_hash(self):
        self.pv(None, None)
        self.pv(None, None, at=self.t0 + 5)
        self.pv(None, None, ip="2.2.2.2")
        t = analytics.report()["totals"]
        self.assertEqual((t["visitors"], t["withoutId"]), (2, 2))
        self.assertEqual(analytics._q("SELECT COUNT(*) AS n FROM lemo_visitors", one=True)["n"], 0)

    def test_rate_limit_and_bad_input(self):
        self.assertEqual(analytics.collect("nope", "1.1.1.1", CHROME_MAC), "ignored")
        self.assertEqual(analytics.collect({"t": "x"}, "1.1.1.1", CHROME_MAC), "ignored")
        for _ in range(analytics.RATE_PER_MIN - 1):
            analytics.collect({"t": "ping", "s": "session-11111111"}, "9.9.9.9", CHROME_MAC, now=self.t0)
        self.assertEqual(analytics.collect({"t": "ping"}, "9.9.9.9", CHROME_MAC, now=self.t0), "ping")
        self.assertEqual(analytics.collect({"t": "ping"}, "9.9.9.9", CHROME_MAC, now=self.t0), "rate-limited")
        self.assertEqual(analytics.collect({"t": "ping"}, "9.9.9.9", CHROME_MAC, now=self.t0 + 61), "ping")

    def test_endpoint_takes_a_text_plain_beacon(self):
        c = TestClient(server.app)
        with mock.patch.object(server, "_ip", return_value="1.1.1.1"):
            r = c.post("/api/a/hit", content=b'{"t":"pv","v":"visitor-aaaaaaaa","s":"session-11111111","p":"/"}',
                       headers={"Content-Type": "text/plain", "User-Agent": CHROME_ANDROID})
            self.assertEqual(r.status_code, 204)
            self.assertEqual(c.post("/api/a/hit", content=b"not json", headers={"Content-Type": "text/plain"}).status_code, 204)
            self.assertEqual(c.post("/api/a/edge", json={"ip": "1.2.3.4", "ua": GOOGLEBOT, "path": "/"}).status_code, 404)
        self.assertEqual(analytics.report()["totals"]["visitors"], 1)

    def test_a_browser_that_opts_out_is_forgotten_and_never_counted(self):
        old = self.t0 - 3 * 86400
        self.pv("owner-browser-01", "session-own11111", at=old)
        self.pv("owner-browser-01", "session-own22222", p="/top")
        self.pv("visitor-bbbbbbbb", "session-22222222")
        self.assertEqual(analytics.report(frm=(self.day - timedelta(days=5)).isoformat())["totals"]["visitors"], 2)
        self.assertEqual(analytics.collect({"t": "optout", "v": "owner-browser-01"}, "1.1.1.1", CHROME_MAC, now=self.t0), "optout")
        r = analytics.report(frm=(self.day - timedelta(days=5)).isoformat())
        self.assertEqual((r["totals"]["visitors"], r["totals"]["pageviews"]), (1, 1))  # its past visits are gone too
        self.assertEqual(r["excluded"]["browsers"], 1)
        self.assertEqual(self.pv("owner-browser-01", "session-own33333"), "excluded")
        self.assertEqual(analytics._q("SELECT COUNT(*) AS n FROM lemo_pageviews p JOIN lemo_sessions s ON s.sid = p.sid WHERE s.vid = %s",
                                      ("v:" + analytics._h("v", "owner-browser-01"),), one=True)["n"], 0)
        # and back in
        analytics.collect({"t": "optin", "v": "owner-browser-01"}, "1.1.1.1", CHROME_MAC, now=self.t0)
        self.assertEqual(self.pv("owner-browser-01", "session-own44444"), "pv")
        self.assertEqual(analytics.collect({"t": "optout"}, "1.1.1.1", CHROME_MAC), "ignored")  # no id: nothing to opt out

    def test_an_excluded_address_is_not_counted(self):
        self.pv("visitor-aaaaaaaa", "session-11111111")  # 1.1.1.1, before it's excluded
        self.pv("visitor-bbbbbbbb", "session-22222222", ip="2.2.2.2")
        with mock.patch.dict(os.environ, {"LEMO_ANALYTICS_EXCLUDE_IPS": "1.1.1.1, 10.0.0.0/8, not-an-ip"}):
            self.assertTrue(analytics.ip_excluded("1.1.1.1"))
            self.assertTrue(analytics.ip_excluded("::ffff:10.2.3.4"))
            self.assertFalse(analytics.ip_excluded("2.2.2.2"))
            self.assertEqual(self.pv("visitor-cccccccc", "session-33333333"), "excluded")
            self.assertEqual(analytics.forget_ip("1.1.1.1", now=self.t0), 1)  # today's visit from it, deleted
            r = analytics.report()
        self.assertEqual(r["totals"]["visitors"], 1)
        self.assertEqual(r["excluded"]["ips"], 3 - 1)

    def test_today_against_the_same_time_on_other_days(self):
        from datetime import datetime
        now = analytics._ist_midnight(analytics.today(self.t0)) + 15 * 3600 + 30 * 60  # 3:30 pm India time, today
        day = lambda n: analytics._ist_midnight(analytics.today(now) - timedelta(days=n))  # noqa: E731
        # 3 earlier days (counting started 3 days ago): 2 / 4 / 6 visitors before 3:30 pm, plus 1 more each after it
        for n, people in ((3, 2), (2, 4), (1, 6)):
            for i in range(people):
                self.pv(f"visitor-d{n}p{i:03d}", f"session-d{n}p{i:04d}", at=day(n) + 10 * 3600 + i * 60)
            self.pv(f"visitor-late{n:03d}", f"session-late{n:04d}", at=day(n) + 20 * 3600)
        for i in range(3):  # today so far
            self.pv(f"visitor-t{i:06d}", f"session-t{i:07d}", at=day(0) + 9 * 3600 + i * 60)
        self.pv("visitor-t000000", "session-t0000009", at=day(0) + 15 * 3600, p="/top")
        self.pv(None, None, at=now + 3600, ip="2.2.2.2")  # a later visit today: not yet "now"
        r = analytics.rhythm(now=now)
        self.assertEqual((r["nowLabel"], r["today"]["visitors"], r["today"]["visits"], r["today"]["pageviews"]), ("3:30 pm", 3, 4, 4))
        w = {x["key"]: x for x in r["windows"]}
        self.assertEqual(w["yesterday"]["atNow"]["visitors"], 6.0)
        self.assertEqual(w["week"]["days"], 3)  # only the days since counting started
        self.assertEqual(w["week"]["atNow"]["visitors"], 4.0)  # (2 + 4 + 6) / 3
        self.assertEqual(w["week"]["fullDay"]["visitors"], 5.0)  # each day's late visitor too
        self.assertEqual(w["weekday"]["days"], 0 if analytics.today(now).weekday() else 0)
        self.assertEqual(r["tomorrow"]["weekday"], (analytics.today(now) + timedelta(days=1)).strftime("%A"))
        h10 = r["hours"][10]
        self.assertEqual((h10["week"]["visitors"], h10["today"]["visitors"]), (4.0, 0))
        self.assertEqual(r["hours"][9]["today"]["visitors"], 3)
        self.assertIsNone(r["hours"][20]["today"])  # the hours still to come
        self.assertEqual(r["hours"][20]["week"]["visitors"], 1.0)
        self.assertEqual(r["thisHour"]["hour"], 15)
        # filters apply: nobody on a tablet
        self.assertEqual(analytics.rhythm(device="tablet", now=now)["windows"], [])

    def test_rhythm_with_no_visits(self):
        r = analytics.rhythm()
        self.assertEqual((r["days"], r["windows"], r["hours"]), (0, [], []))

    def test_tidy_forgets_old_days(self):
        old = self.t0 - (analytics.RETENTION_DAYS + 3) * 86400
        self.pv("visitor-aaaaaaaa", "session-old11111", at=old)
        self.pv("visitor-bbbbbbbb", "session-new11111")
        REAL_TIDY()
        self.assertEqual(analytics._q("SELECT COUNT(*) AS n FROM lemo_sessions", one=True)["n"], 1)
        self.assertEqual(analytics._q("SELECT COUNT(*) AS n FROM lemo_visitors", one=True)["n"], 1)
        self.assertEqual(analytics._q("SELECT COUNT(*) AS n FROM lemo_salts WHERE day < %s", (date.today() - timedelta(days=3),), one=True)["n"], 0)


if __name__ == "__main__":
    unittest.main()
