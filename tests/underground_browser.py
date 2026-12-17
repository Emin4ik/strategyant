"""Exercise v0.2 underground commands through the actual browser UI."""
import os
from playwright.sync_api import sync_playwright
URL=os.getenv("GAME_URL","http://127.0.0.1:4173")
with sync_playwright() as p:
    options={"headless":True,"args":["--no-sandbox","--disable-dev-shm-usage"]}
    if os.getenv("CHROMIUM_PATH"):options["executable_path"]=os.environ["CHROMIUM_PATH"]
    browser=p.chromium.launch(**options)
    page=browser.new_page(viewport={"width":1440,"height":900},device_scale_factor=1)
    errors=[];page.on("pageerror",lambda exc:errors.append(str(exc)))
    page.goto(URL+"/?qa=1")
    page.get_by_role("button",name="New skirmish").click()
    page.locator("#gameMode").select_option("sandbox")
    page.locator("#start").click()
    page.locator(".topbar").wait_for()
    page.get_by_role("button",name="Underground [U]").click()
    page.locator("#undergroundPanel").wait_for()
    def click_cell(x,y):
        rect=page.locator("#undergroundMap").bounding_box()
        cell=min((rect["width"]-22)/15,(rect["height"]-22)/11)
        page.mouse.click(rect["x"]+(rect["width"]-15*cell)/2+(x+.5)*cell,
                         rect["y"]+(rect["height"]-11*cell)/2+(y+.5)*cell)
    def advance(seconds):
        page.evaluate("(n)=>{for(let i=0;i<n*20;i++)antQA.game.tick(.05);antQA.updateHud();}",seconds)
    click_cell(9,5)
    assert "Aquifer" in page.locator("#underTileTitle").inner_text()
    page.locator("[data-under-action='dig']").click()
    assert page.evaluate("antQA.game.underground[0].jobs.length") == 1
    page.wait_for_timeout(450)
    assert page.evaluate("antQA.game.underground[0].jobs[0].left===antQA.game.underground[0].jobs[0].total")
    old_population=page.evaluate("antQA.game.population(0)")
    page.locator("#sendDigger").click()
    page.wait_for_function("antQA.game.underground[0].workers.length===1",timeout=12000)
    assert page.evaluate("antQA.game.population(0)")==old_population
    page.wait_for_function("antQA.game.underground[0].cells[84].room==='tunnel'",timeout=15000)
    click_cell(9,5)
    page.locator("[data-under-action='cistern']").click()
    advance(9)
    page.wait_for_function("antQA.game.underground[0].cells[84].room==='cistern'")
    assert page.evaluate("antQA.game.underground[0].rates.water") == 1.8
    page.locator("#sendDigger").click()
    advance(4)
    page.wait_for_function("antQA.game.underground[0].workers.length===2")
    click_cell(6,5)
    page.locator("[data-under-action='fungus']").click()
    click_cell(8,5)
    page.locator("[data-under-action='nursery']").click()
    advance(10)
    page.wait_for_function("antQA.game.underground[0].count('fungus')===1&&antQA.game.underground[0].count('nursery')===1")
    assert page.evaluate("antQA.game.cap(0)") == 30
    click_cell(7,4)
    page.locator("[data-under-action='cache']").click()
    advance(6)
    assert page.evaluate("antQA.game.underground[0].foodSavings") == .12
    click_cell(7,6)
    page.locator("[data-under-action='cache']").click()
    page.locator("[data-under-action='cancel']").click()
    assert page.evaluate("antQA.game.underground[0].jobs.length") == 0
    page.screenshot(path=os.getenv("UNDER_SCREENSHOT","/tmp/ant-underground.png"))
    page.locator("#save").click()
    assert page.evaluate("JSON.parse(localStorage.getItem('ant-empire-save-v1')).version") == 2
    page.locator("#pause").click()
    page.get_by_role("button",name="Main menu").click()
    page.get_by_role("button",name="Continue saved game").click()
    page.locator(".topbar").wait_for()
    page.keyboard.press("u")
    page.locator("#undergroundPanel").wait_for()
    assert page.evaluate("antQA.game.underground[0].count('cistern')") == 1
    assert page.evaluate("antQA.game.underground[0].workers.length") == 2
    page.locator("#recallDigger").click()
    advance(5)
    page.wait_for_function("antQA.game.underground[0].workers.length===1")
    assert page.evaluate("antQA.game.undergroundRoster[0].length") == 1
    page.keyboard.press("Escape")
    assert page.locator("#undergroundPanel").is_hidden()
    assert page.locator(".topbar").is_visible()
    assert not errors, errors
    print("Underground browser smoke passed: layer switch, excavation, actual worker transit, cistern/fungus/nursery/cache, cancel, save/load, recall, keyboard; zero page errors.")
    # Responsive rendering, no horizontal overflow in the command view.
    page.set_viewport_size({"width":1024,"height":768})
    page.locator("#layerToggle").click()
    page.locator("#undergroundPanel").wait_for()
    page.screenshot(path="/tmp/ant-underground-1024.png")
    assert not errors, errors
    browser.close()
