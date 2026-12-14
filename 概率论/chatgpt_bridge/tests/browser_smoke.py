"""Optional integration test. Run from repository root with Playwright installed."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from playwright.sync_api import sync_playwright
from test_sync_contract import Sync, Q
import json

test = Sync()
test.setUp()
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(permissions=["clipboard-write", "clipboard-read"])
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda e: errors.append(e.text) if e.type == "error" else None)
        page.set_default_timeout(5000)
        page.goto(test.url)
        for theme in ("paper", "word", "sage", "warm", "dark"):
            with page.expect_response("**/api/progress"):
                page.reload()
            page.wait_for_function("document.documentElement.dataset.font === 'lg'")
            page.locator(f'[data-theme-set="{theme}"]').evaluate("btn=>btn.click()")
            page.wait_for_function("t=>document.documentElement.dataset.theme===t", arg=theme)
            with page.expect_response("**/api/progress"):
                page.wait_for_timeout(750)
            page.reload()
            page.wait_for_function("t=>document.documentElement.dataset.theme===t", arg=theme)
        page.locator('[data-theme-set="sage"]').evaluate("btn=>btn.click()")
        page.wait_for_timeout(800)
        sync = page.get_by_text("同步设置", exact=True).first
        sync.click()
        page.get_by_text("离线 / 手动同步").click()
        page.click("#chatCopy")
        page.wait_for_selector("#chatMessage:not(:empty)")
        assert "lessonsDone" in page.evaluate("navigator.clipboard.readText()")
        page.fill("#chatDelta", "{")
        page.click("#chatImport")
        assert "JSON" in page.inner_text("#chatMessage")
        page.fill("#chatDelta", json.dumps({"chatSessions":{
            "c"+str(i):dict(title="study"+str(i), summary="<b>safe</b> $P(A)<1$",
                            linkedQuestions=[Q], linkedLessons=["L04_02"]) for i in range(4)}}))
        page.click("#chatImport")
        page.wait_for_selector(".chat-entry")
        assert page.locator(".chat-entry:visible").count() == 3
        assert page.locator(".chat-entry .katex").count() == 4
        assert page.locator(".chat-entry b").count() == 0
        assert page.get_by_text("ChatGPT 端", exact=True).count() == 1
        assert page.get_attribute("html", "data-theme") == "sage"
        page.set_viewport_size({"width":390, "height":844})
        page.get_by_text("查看更早的", exact=False).click()
        assert page.locator(".chat-entry:visible").count() == 4
        assert page.eval_on_selector(".chat-history", "e=>e.scrollWidth<=e.clientWidth+1")
        page.set_viewport_size({"width":1280,"height":800})
        page.locator("[data-chat-lesson]").first.click()
        page.wait_for_selector("#lesson-L04_02")
        sync.click()
        page.locator("[data-chat-question]").first.click()
        page.wait_for_selector("#pane-quiz:visible")
        assert not errors, errors
        browser.close()
        print("Browser OK")
finally:
    test.doCleanups()
