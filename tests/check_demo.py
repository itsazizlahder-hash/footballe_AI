"""Browser acceptance test for the public demo. No server, detector or models required.

Run with a local Chrome and Playwright, optionally against a deployed --url.
"""
import argparse
import json
import tempfile
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

DEMO = Path(__file__).resolve().parents[1] / "demo"


def until(condition, message, timeout=12):
    # Poll from the test runner. No JS eval permission is needed on the site.
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if condition():
            return
        time.sleep(.06)
    raise AssertionError(message)


def check(page, url, output):
    errors, requests = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)[:180]))
    page.on("console", lambda msg: errors.append(msg.text[:160]) if msg.type == "error" else None)
    page.on("websocket", lambda _: errors.append("Unexpected WebSocket"))
    page.on("request", lambda req: requests.append((req.method, urlsplit(req.url), req.resource_type)))
    page.on("response", lambda r: errors.append((r.status, urlsplit(r.url).path)) if r.status >= 400 else None)
    page.set_default_timeout(15000)
    page.goto(url, wait_until="load")
    loc = page.locator
    video = loc("#video")

    def click(selector):
        loc(selector).click()

    def ready(name):
        until(lambda: video.evaluate("(v,s)=>v.currentSrc.endsWith(s) && v.readyState>=2 && !v.seeking", name),
              f"Video unavailable: {name}", 30)

    def seek(t):
        loc("#seek").evaluate("(s,t)=>{s.value=t;s.dispatchEvent(new Event('input'))}", str(t))
        until(lambda: video.evaluate("(v,t)=>!v.seeking && Math.abs(v.currentTime-t)<0.06", t), "Seek failed")

    def shot(name):
        if output:
            page.screenshot(path=output / f"{name}.png", full_page=not loc("dialog").is_visible())

    def panel(selector, key):
        click(selector)
        loc(f'dialog[open][data-page="{key}"]').wait_for()
        if key == "study":
            loc("#shot-pitch svg").wait_for()
        assert loc("#sheet-body").evaluate("n=>n.scrollWidth<=n.clientWidth+1"), key

    def close():
        page.keyboard.press("Escape")
        loc("dialog").wait_for(state="hidden")

    ready("plan-large.mp4")
    assert "ONZE" in page.title() and "Démo" in loc("#mode").inner_text()
    assert loc("#overlay [data-player]").count() == 19
    assert loc("#pitch circle").count() >= 18 and loc("#layers button").count() == 11
    assert loc("#people").inner_text() == "18" and loc("#ball-status").inner_text() == "31,8 %"
    assert not any(u.path.endswith(("shots.js", "relance.mp4", "surface.mp4")) for _, u, _ in requests)
    assert page.evaluate("""() => document.fonts.check("18px 'Material Icons'")""")
    shot("desktop")
    print("Initial video, overlays, pitch, original layers, lazy media", flush=True)

    click("#play")
    until(lambda: video.evaluate("v=>v.currentTime>0.4"), "Not playing")
    click("#play")
    assert video.evaluate("v=>v.paused")
    seek(2)
    click("#next")
    until(lambda: video.evaluate("v=>Math.abs(v.currentTime-7)<.1 && !v.seeking"), "Skip forward")
    click("#back")
    until(lambda: video.evaluate("v=>Math.abs(v.currentTime-2)<.1 && !v.seeking"), "Skip back")
    loc("#speed").select_option("1.5")
    assert video.evaluate("v=>v.playbackRate") == 1.5
    click("#fullscreen")
    until(lambda: page.evaluate("!!document.fullscreenElement || !!document.querySelector('.expanded')"), "Fullscreen")
    click("#fullscreen")
    until(lambda: page.evaluate("!document.fullscreenElement && !document.querySelector('.expanded')"), "Fullscreen exit")
    seek(12.4)
    assert loc('#overlay [data-direction="yellow"]').count() == 1
    click("#layer-arrows")
    assert not loc("#overlay [data-direction]").count()
    click("#review")
    until(lambda: video.evaluate("v=>!v.paused && v.playbackRate===0.5 && v.currentTime<6"), "VAR")
    click("#ruler")
    video.click(position={"x": video.bounding_box()["width"] * .5, "y": video.bounding_box()["height"] * .65})
    assert loc("[data-review=line]").count() == 1
    shot("review")
    click("#review")
    until(lambda: video.evaluate("v=>Math.abs(v.currentTime-12.4)<.08 && v.paused && v.playbackRate===1.5"), "VAR return")
    click("#reset")
    print("Playback, frame sync, seeking, speed, full screen and VAR", flush=True)

    seek(1.6)
    for layer in ("boxes", "trails", "heat"):
        click("#layer-" + layer)
    assert loc("#pitch [data-heat]").count() and loc("#overlay polyline").count()
    assert loc("#overlay [data-player] rect[fill=none]").count()
    shot("overlays")
    click("#layer-map")
    assert not loc("#pitch").is_hidden()  # other two map layers stay visible
    click("#reset")
    assert loc("#layer-count").inner_text() == "7 / 11"
    seek(0)
    loc("#filter-team").select_option("1")
    assert 0 < loc("#overlay [data-player]").count() < 19
    loc("#filter-player").select_option("232")
    assert loc("#overlay [data-player]").count() == 1
    loc("#filter-team").select_option("0")
    assert loc("#overlay [data-player]").count() == 19
    player = loc('#overlay [data-player="232"] ellipse').bounding_box()
    page.mouse.click(player["x"] + player["width"]/2, player["y"] - 12)
    assert loc("#track").input_value() == "232"
    loc("#name").fill("<b>Atlas</b>")
    loc("#number").fill("17")
    loc("#home").fill("Équipe <test>")
    click("#assign")
    assert loc("#overlay g[data-player='232'] text").text_content() == "17 <b>Atlas</b> #232"
    assert not loc("#overlay b, #legend test").count()
    click("#layer-names")
    assert "Atlas" not in loc("#overlay").text_content()
    click("#reset")
    panel("#nav-squad", "squad")
    loc("#scope").select_option("named")
    assert loc("#squad-rows tr").count() == 1
    click("[data-track='232']")
    assert loc("#name").input_value() == "<b>Atlas</b>"
    click("#tab-quality")
    assert "110" in loc("#quality-facts").inner_text()
    click("#tab-tactics")
    print("Layers, team/track filters, safe roster assignment, quality", flush=True)

    panel("#nav-reports", "reports")
    with tempfile.TemporaryDirectory() as temp:
        for key in ["html", "json", "tracks", "observations", "mp4"]:
            selector = f'[data-file="{key}"]' if key != "mp4" else "#video-file"
            if key == "mp4" and urlsplit(url).scheme == "file":
                with page.expect_popup() as popup:
                    click(selector)
                assert popup.value.url.endswith("plan-large.mp4")
                popup.value.close()
                continue
            with page.expect_download(timeout=25000) as result:
                click(selector)
            download = result.value
            path = Path(temp) / download.suggested_filename
            download.save_as(path)
            assert path.stat().st_size > 100, key
            if key == "mp4":
                assert path.read_bytes() == (DEMO / "media/plan-large.mp4").read_bytes()
                continue
            content = path.read_text(encoding="utf-8-sig")
            if key == "html":
                assert "&lt;b&gt;Atlas&lt;/b&gt;" in content and "<b>Atlas</b>" not in content
            elif key == "json":
                report = json.loads(content)
                assert report["samples"] == 110 and report["mode"] == "precomputed-demo"
            else:
                assert content.startswith("time_s,") and len(content.splitlines()) > 5
    close()
    click("#tab-team")
    click("#unlink")
    assert not loc("#name").input_value()
    click("#nav-studio")
    print("HTML, JSON, both CSVs, matching MP4 and unlink", flush=True)

    panel("#nav-tactics", "tactics")
    assert loc("#tactical-pitch [data-heat]").count() > 0
    loc("#map-mode").select_option("current")
    loc("#map-team").select_option("2")
    assert loc("#tactical-pitch circle").count() > 5
    click("#panel [data-panel=study]")
    loc("#event-choice").wait_for()
    assert loc("#event-choice option").count() == 27
    assert loc("#shot-pitch [data-direction]").count() == 1 and "537" in loc("#evidence").inner_text()
    shot("study")
    click("#show-arrow")
    assert not loc("#shot-pitch [data-direction]").count()
    click("#show-chance")
    assert "537" not in loc("#evidence").inner_text()
    click("#shot-replay")
    assert int(loc("#shot-seek").input_value()) < 15
    click("#shot-freeze")
    assert loc("#shot-seek").input_value() == "15"
    loc("#event-choice").select_option("0")
    assert "manqué" in loc("#shot-verdict").inner_text()
    close()
    panel("#calibrate", "geometry")
    orig = loc("#geo-value").inner_text()
    click("#geo-pitch")
    assert loc("#geo-value").inner_text() != orig
    close()
    panel("#import", "sources")
    click("#show-import")
    for option in ["import", "compute", "live-sources"]:
        loc("#example").select_option(option)
        until(lambda: loc("#example-image img").evaluate("img=>img.naturalWidth>100"), "Missing screenshot")
    close()
    print("Tactical views, independent shot study, geometry, screenshots", flush=True)

    loc("#library").select_option("2")
    ready("relance.mp4")
    assert loc("#shot-count").inner_text() == "0"
    panel("#nav-sources", "sources")
    click("#job-surface")
    ready("surface.mp4")
    seek(8.4)
    assert loc('#overlay [data-direction="green"]').count() == 1
    click("#signals button")
    until(lambda: video.evaluate("v=>!v.paused && 6<=v.currentTime<8.5"), "Signal replay")
    click("#play")
    seek(3)
    click("#simulate")
    until(lambda: video.evaluate("v=>!v.paused && v.playbackRate===1 && v.currentTime>.2 && v.currentTime<3"), "Simulation")
    assert loc("#source-chip").is_visible() and loc("#speed").is_disabled()
    assert "394 ms" in loc("#latency").inner_text()
    shot("simulation")
    click("#simulate")
    until(lambda: video.evaluate("v=>v.paused && Math.abs(v.currentTime-3)<.07"), "Restore previous time")
    click("#simulate")
    video.evaluate("v=>{v.currentTime=9.2}")
    until(lambda: loc("#last-replay").is_visible(), "Finish automatically")
    assert loc("#library").is_enabled() and loc("#speed").is_enabled()
    loc("#library").select_option("0")
    ready("plan-large.mp4")
    print("All three clips, signals, replay and simulation lifecycle", flush=True)

    for w, h in [(1536, 960), (1280, 800), (1024, 768), (768, 1024), (390, 844), (320, 640)]:
        page.set_viewport_size({"width": w, "height": h})
        click("#nav-studio")
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), w
        assert page.evaluate("""() => [...document.querySelectorAll('.railbtn')].every(b=>
            b.clientWidth >= b.scrollWidth-1 && b.clientHeight >= b.scrollHeight-1)"""), w
        if w in (390, 1024):
            shot(f"studio-{w}")
        if w not in (1280, 390, 320):
            continue
        for key, selector in [("sources", "#nav-sources"), ("squad", "#nav-squad"),
                              ("tactics", "#nav-tactics"), ("model", "#nav-model"), ("reports", "#export"),
                              ("stats", "#details"), ("credits", "[data-panel=credits]"), ("study", "#shots")]:
            panel(selector, key)
            if key == "squad":
                assert loc(".table-wrap").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            if w == 390:
                shot(f"mobile-{key}")
            click("#close")
    print("Responsive navigation, inspector and dialogs at desktop and phone widths", flush=True)
    assert not errors, errors
    other = [(method, u.netloc, kind) for method, u, kind in requests
             if method != "GET" or (u.scheme in {"http", "https"} and u.netloc != urlsplit(page.url).netloc)
             or "/api/" in u.path or kind in {"websocket", "xhr", "fetch"}]
    assert not other, other
    print("No console errors, API calls, uploads, external assets or sockets")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=(DEMO / "index.html").as_uri())
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--channel", default="chrome")
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 940}, locale="fr-FR")
        try:
            check(page, args.url, args.screenshots)
        except Exception:
            if args.screenshots:
                page.screenshot(path=args.screenshots / "failure.png", full_page=True)
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
