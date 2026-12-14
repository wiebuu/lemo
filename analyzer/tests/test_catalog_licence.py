import unittest

from lemo_analyzer import catalog


class LicenceTest(unittest.TestCase):
    def test_defaults(self):
        self.assertEqual(catalog.licence_of("yt-abc", {}), "unlicensed")
        self.assertEqual(catalog.licence_of("up-abc", {}), "user-upload")

    def test_listed_licence_wins(self):
        t = {"yt-abc": {"licence": "public-domain"}}
        self.assertEqual(catalog.licence_of("yt-abc", t), "public-domain")
        self.assertIn("public-domain", catalog.SAFE)

    def test_unlicensed_and_uploads_are_not_safe(self):
        self.assertNotIn("unlicensed", catalog.SAFE)
        self.assertNotIn("user-upload", catalog.SAFE)


if __name__ == "__main__":
    unittest.main()
