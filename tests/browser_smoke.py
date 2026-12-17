"""Headless Chromium smoke test; run the dev server before this test."""
import os, sys
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    options={"headless":True,"args":["--no-sandbox","--disable-dev-shm-usage"]}
    if os.getenv("CHROMIUM_PATH"): options["executable_path"]=os.environ["CHROMIUM_PATH"]
    browser=pw.chromium.launch(**options)
    page=browser.new_page(viewport={"width":1440,"height":900},device_scale_factor=1)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(os.getenv("GAME_URL","http://127.0.0.1:4173")+"/?qa=1")
    page.get_by_role("button",name="New skirmish").click()
    page.get_by_role("button",name="Carpenter Ants").click()
    page.locator("#start").click()
    page.wait_for_function("window.antQA?.game.config.faction === 'carpenter'")
    assert page.locator("#hud").is_visible()
    page.locator("#selection").get_by_text("Queen's Chamber").wait_for()
    page.get_by_role("button",name="Train Worker").click()
    assert page.evaluate("antQA.game.entities.find(e=>e.kind==='queen'&&e.team===0).queue.length") == 1
    page.locator("[data-tab='build']").click()
    page.get_by_role("button",name="War Chamber").click()
    point=page.evaluate("""()=>{let g=antQA.game,r=antQA.renderer;for(let x=130;x<590;x+=20)for(let y=130;y<650;y+=20){let p={x,y},s=r.screen(p);if(s.x>270&&s.x<1350&&s.y>85&&s.y<650&&g.canPlace(0,'barracks',p))return s;}throw Error('no valid spot')}""")
    page.mouse.click(point["x"],point["y"])
    page.wait_for_function("antQA.game.entities.some(e=>e.kind==='barracks'&&e.team===0)")
    page.wait_for_timeout(400)
    page.locator("#save").click()
    assert page.evaluate("localStorage.getItem('ant-empire-save-v1') !== null")
    page.locator("#pause").click()
    page.get_by_role("button",name="Main menu").click()
    page.get_by_role("button",name="Continue saved game").click()
    page.wait_for_function("antQA.game.entities.some(e=>e.kind==='barracks'&&e.team===0)")
    assert page.locator("#hud").is_visible()
    assert page.evaluate("antQA.game.config.faction")=="carpenter"
    page.locator("[data-tab='orders']").click()
    page.screenshot(path=os.getenv("SCREENSHOT","/tmp/ant-empire-smoke.png"))
    assert not errors, errors
    browser.close()
    print("Browser smoke passed: menu, faction, training, placement, save/load, HUD; no page errors.")
