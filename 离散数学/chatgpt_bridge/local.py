"""Local fallback for the fourth device. No network or filesystem writes here."""
import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data"
FIELDS = {
    "questions": {"done", "userAns", "isRight", "wrong", "partial", "mastery", "attempts", "wrongCount", "starred"},
    "lessons": {"manualMastered", "completed", "checks"},
    "flashcards": {"status", "count"},
    "notes": {"text"},
    "chatSessions": {"title", "summary", "topics", "stages", "masteredPoints", "weakPoints",
                     "nextRecommendation", "linkedLessons", "linkedQuestions"},
}


def require(condition):
    if not condition:
        raise ValueError("请检查同步字段、记录 ID 和数据类型")


def catalog():
    def read(name):
        return json.loads((DATA / (name + ".json")).read_text(encoding="utf8"))
    stages = read("curriculum")["stages"]
    return stages, {
        "lessons": {l["id"]: l for s in stages for l in s["lessons"]},
        "questions": {q["id"]: q for q in read("questions")["questions"]},
        "flashcards": {c["id"]: c for c in read("flashcards")["cards"]},
    }


def mastered(lesson, rec):
    checks = lesson.get("checks") or ([lesson["mini_check"]] if lesson.get("mini_check") else [])
    answers = rec.get("checks", {})
    return bool(rec.get("manualMastered") or checks and all(
        str(answers.get(str(i), rec.get("miniChoice") if i == 0 else None)) == str(c["correct"])
        for i, c in enumerate(checks)))


def summary(state, devices):
    stages, db = catalog()
    rows, todo = [], []
    q = state["questions"]
    for stage in stages:
        lessons = []
        for l in stage["lessons"]:
            done = mastered(l, state["lessons"].get(l["id"], {}))
            lessons.append(dict(id=l["id"], title=l["title"], mastered=done))
            if not done:
                todo.append(l["id"])
        records = [q.get(k, {}) for k, v in db["questions"].items() if v["stage"] == stage["code"]]
        rows.append(dict(code=stage["code"], title=stage["title"], lessons=lessons,
                         qTotal=len(records), qDone=sum(bool(r.get("done")) for r in records),
                         qRight=sum(r.get("isRight") is True for r in records),
                         qWrong=sum(bool(r.get("wrong")) for r in records)))
    totals = {"questions"+k: sum(r["q"+k] for r in rows) for k in ("Total", "Done", "Right", "Wrong")}
    totals.update(lessonsDone=len(db["lessons"])-len(todo), lessonsTotal=len(db["lessons"]),
                  flashcardsTotal=len(db["flashcards"]), flashcardsMastered=sum(
                      state["flashcards"].get(k, {}).get("status") == "good" for k in db["flashcards"]))

    def recent(bucket):
        return sorted(state[bucket], key=lambda k: state[bucket][k].get("updatedAt", 0), reverse=True)
    sessions = []
    for k in recent("chatSessions")[:5]:
        r = state["chatSessions"][k]
        sessions.append(dict(id=k, title=r["title"][:100], summary=r["summary"][:300],
                             weakPoints=[x[:80] for x in r.get("weakPoints", [])[:4]],
                             nextRecommendation=r.get("nextRecommendation", "")[:150]))
    return dict(ok=True, devices=devices, totals=totals, stages=rows, suggestedNextLessons=todo[:3],
                recentWrongQuestionIds=[k for k in recent("questions") if q[k].get("wrong")][:20],
                recentChatSessions=sessions)


def validate_field(key, value, db, item):
    if key in ("attempts", "wrongCount", "count"):
        require(type(value) is int and 0 <= value <= 1000000)
    elif key in ("done", "isRight", "wrong", "partial", "starred", "manualMastered", "completed"):
        require(type(value) is bool)
    elif key == "checks":
        checks = db["lessons"][item]["checks"]
        require(isinstance(value, dict) and value)
        for i, answer in value.items():
            require(i in map(str, range(len(checks))) and type(answer) is int
                    and 0 <= answer < len(checks[int(i)]["choices"]))
    elif key in ("topics", "stages", "masteredPoints", "weakPoints", "linkedLessons", "linkedQuestions"):
        require(isinstance(value, list) and len(value) <= 30)
        for x in value:
            require(isinstance(x, str) and 0 < len(x) <= 300)
            if key == "linkedLessons":
                require(x in db["lessons"])
            if key == "linkedQuestions":
                require(x in db["questions"])
            if key == "stages":
                require(re.fullmatch("0[1-8]", x))
    elif key == "status":
        require(value in ("hard", "fuzzy", "good"))
    elif key == "mastery":
        require(value in ("bad", "partial", "good"))
    else:
        require(isinstance(value, str) and len(value) <= 5000)


def apply_delta(delta, merged, old, stamp):
    _, db = catalog()
    require(set(old) <= set(FIELDS) | {"updatedAt", "deviceId", "theme", "font", "prefsUpdatedAt", "checklist"})
    require(set(delta) <= set(FIELDS) | {"chatSession"})
    if "chatSession" in delta:
        session = delta.pop("chatSession")
        require("chatSessions" not in delta and isinstance(session, dict) and isinstance(session.get("id"), str))
        delta["chatSessions"] = {session.pop("id"): session}
    result = {"updatedAt": stamp}
    for bucket in FIELDS:
        existing = old.get(bucket, {})
        require(isinstance(existing, dict))
        result[bucket] = existing.copy()
    require(delta)
    for bucket, entries in delta.items():
        require(isinstance(entries, dict) and 0 < len(entries) <= 50)
        for item, patch in entries.items():
            if bucket == "chatSessions":
                require(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}", item)
                        and item not in ("constructor", "prototype", "toString"))
            else:
                require(item in db["questions" if bucket == "notes" else bucket])
            if bucket == "notes" and isinstance(patch, str):
                patch = {"text": patch}
            require(isinstance(patch, dict) and patch and set(patch) <= FIELDS[bucket])
            prev = merged[bucket].get(item, {})
            record = dict(prev) if isinstance(prev, dict) else {}
            for key, value in patch.items():
                validate_field(key, value, db, item)
                if key in ("attempts", "wrongCount", "count"):
                    value = max(record.get(key, 0), value)
                elif key == "checks":
                    value = {**record.get(key, {}), **value}
                record[key] = value
            if bucket == "chatSessions":
                require(record.get("title") and record.get("summary"))
            if bucket == "lessons":
                record["completed"] = mastered(db[bucket][item], record)
            result[bucket][item] = dict(record, updatedAt=stamp)
    return dict(deviceId="chatgpt", updatedAt=stamp, state=result)
