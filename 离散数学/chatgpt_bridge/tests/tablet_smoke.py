"""Simulate an external chat update while a tablet has the sync page open."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from playwright.sync_api import sync_playwright
from test_sync_contract import Sync

test = Sync()
test.setUp()
try:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width":1280,"height":800},has_touch=True)
        page.add_init_script("localStorage.setItem('discrete_sprint_device_id','pad7')")
        page.goto(test.url)
        page.get_by_text("同步设置",exact=True).first.click()
        page.wait_for_selector("#btnSyncNow")
        test.send(dict(chatSession=dict(id="incoming",title="PadUpdate",summary="test")))
        page.wait_for_selector(".chat-entry:has-text('PadUpdate')",timeout=25000)
        test.send(dict(chatSession=dict(id="resume",title="ResumeUpdate",summary="test")))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_selector(".chat-entry:has-text('ResumeUpdate')",timeout=4000)
        page.reload()
        page.get_by_text("同步设置",exact=True).first.click()
        page.wait_for_selector(".chat-entry:has-text('ResumeUpdate')")
        print("Tablet poll, resume, reload OK")
        browser.close()
finally:
    test.doCleanups()
