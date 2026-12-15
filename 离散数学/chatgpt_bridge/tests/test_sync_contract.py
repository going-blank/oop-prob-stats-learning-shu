import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import server

Q = "EXAM-2020-2021-DM1-Q12"
T = 2000000000000


class Sync(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        p = patch.object(server, "SYNC_DEVICES_DIR", self.root)
        p.start()
        self.addCleanup(p.stop)
        for name, state in [
            ("pc", dict(theme="sage", font="lg", questions={Q: dict(starred=True, attempts=4, updatedAt=T+9)})),
            ("pad7", dict(questions={Q: dict(starred=False, userDraft={"0":"1/8"}, updatedAt=T)}, lessons={"L01_01": dict(manualMastered=True)})),
            ("phone17", dict(flashcards={"fc_001": dict(status="good")})),
        ]:
            (self.root / (name+".json")).write_text(json.dumps(dict(updatedAt=T, state=state)))
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.DiscreteMathHandler)
        self.addCleanup(self.http.server_close)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.shutdown)
        self.url = "http://127.0.0.1:" + str(self.http.server_port)

    def api(self, path, data=None):
        req = Request(self.url+"/api/"+path, None if data is None else json.dumps(data).encode(),
                      {"Content-Type": "application/json"})
        with urlopen(req, timeout=10) as res:
            self.assertEqual(res.status, 200)
            return json.load(res)

    def send(self, data):
        return self.api("chatgpt/merge_delta", data)

    def test_four_devices(self):
        self.assertTrue(self.api("info")["ok"])
        self.assertEqual(len(self.api("progress")["devices"]), 3)
        self.send(dict(lessons={"L04_02": dict(manualMastered=True, completed=True)},
                       chatSession=dict(id="a", title="A", summary="first")))
        r = self.send(dict(questions={Q: dict(done=True, attempts=2)}, notes={Q: "test"},
                           chatSession=dict(id="b", title="B", summary="second")))
        self.assertEqual(len(r["devices"]), 4)
        s = r["merged"]
        self.assertEqual((s["theme"], s["font"]), ("sage", "lg"))
        self.assertEqual(s["questions"][Q]["userDraft"], {"0":"1/8"})
        self.assertTrue(s["questions"][Q]["starred"])
        self.assertEqual(s["questions"][Q]["attempts"], 4)
        self.assertEqual(s["notes"][Q], dict(text="test", updatedAt=T+11))
        raw = json.loads((self.root/"chatgpt.json").read_text(encoding="utf8"))["state"]
        self.assertFalse({"theme", "font", "prefsUpdatedAt"} & raw.keys())
        overview = self.api("chatgpt/summary")
        self.assertEqual(overview["totals"]["lessonsDone"], 2)
        self.assertEqual(overview["totals"]["flashcardsMastered"], 1)
        self.assertEqual([x["id"] for x in overview["recentChatSessions"]], ["b", "a"])

    def test_checks_and_overlapping_sessions(self):
        stages, db = server.local.catalog()
        lid = stages[0]["lessons"][0]["id"]
        answers = {str(i): c["correct"] for i, c in enumerate(db["lessons"][lid]["checks"])}
        data = self.send(dict(lessons={lid: dict(checks=answers)},
                              chatSessions={"abc": dict(title="new", summary="latest")}))
        self.assertTrue(data["merged"]["lessons"][lid]["completed"])
        self.api("progress", dict(deviceId="other", updatedAt=T+100, state=dict(
            updatedAt=T+100, prefsUpdatedAt=T-1, theme="paper", font="sm",
            chatSessions={"abc":dict(title="old", summary="old", updatedAt=T)})))
        state = self.api("progress")["merged"]
        self.assertEqual(state["chatSessions"]["abc"]["title"], "new")
        self.assertEqual((state["theme"], state["font"]), ("sage", "lg"))

    def test_explicit_draft_reset(self):
        for i, text in enumerate(["计算过程", ""]):
            self.api("progress", dict(deviceId="phone17", updatedAt=T+20+i*10, state=dict(
                questions={Q:dict(userDraft=text, updatedAt=T+20+i*10)})))
            self.assertEqual(self.send(dict(questions={Q:dict(starred=True)}))["merged"]["questions"][Q]["userDraft"], text)

    def test_invalid(self):
        for data in [{"questions":{Q:{"userDraft":"x"}}},{"chatSession":dict(id="s", title="x", summary="y", stages=["00"])},{}, {"theme":"warm"}, {"questions":{Q:{"updatedAt":1}}},
                     {"lessons":{"fake":{"completed":True}}}, {"notes":{Q:1}},
                     {"chatSession":{"id":"__proto__", "title":"x", "summary":"y"}}]:
            with self.assertRaises(HTTPError) as exc:
                self.send(data)
            self.assertEqual(exc.exception.code, 400)
        with self.assertRaises(HTTPError):
            self.api("progress", {"deviceId":"ChatGPT"})
        path = self.root/"chatgpt.json"
        self.assertFalse(path.exists())
        path.write_text("{")
        with self.assertRaises(HTTPError):
            self.send({"notes":{Q:"test"}})
        self.assertEqual(path.read_text(encoding="utf8"), "{")
