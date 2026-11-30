"""Optional UI regression check. Install Python Playwright and its Chromium browser first."""

import os
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def exercise_ui(url):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("RENTAL_CHROME") or None)
        ctx = b.new_context(viewport={"width": 1440, "height": 1000})
        guest = ctx.new_page()
        errors = []
        guest.on("pageerror", lambda e: errors.append(str(e)))
        guest.goto(url)
        expect(guest.locator(".card")).to_have_count(6)
        guest.evaluate("document.fonts.ready")
        a = guest.locator(".card").filter(has_text="Atrium Loft")
        a.get_by_role("button", name="Save Atrium Loft").click()
        guest.get_by_role("button", name="Saved", exact=True).click()
        expect(guest.locator(".card")).to_have_count(1)
        guest.get_by_role("button", name="Explore", exact=True).click()
        guest.get_by_label("Destination").select_option(label="Prishtina")
        guest.get_by_label("Max € / night").fill("70")
        guest.get_by_role("button", name="Search stays").click()
        expect(guest.locator(".card")).to_have_count(1)
        dates = [
            guest.locator("[name=" + fld + "]").input_value() for fld in ("checkIn", "checkOut")
        ]

        def open_atrium(page):
            page.locator(".card").filter(has_text="Atrium Loft").get_by_role(
                "button", name="View stay"
            ).click()
            expect(page.locator("dialog")).to_be_visible()

        open_atrium(guest)
        assert "query=42.6612%2C21.1621" in guest.get_by_role(
            "link", name="Open Google Maps"
        ).get_attribute("href")
        assert guest.locator("iframe").count() == 0
        other = b.new_context().new_page()
        other.goto(url)
        other.get_by_label("Demo profile", exact=True).select_option("ben")
        expect(other.get_by_label("Demo profile", exact=True)).to_have_value("ben")
        open_atrium(other)
        guest.get_by_role("button", name="Confirm reservation").click()
        expect(guest.get_by_role("heading", name="My trips")).to_be_visible()
        expect(guest.locator(".ledger-row").first).to_contain_text("€136")
        other.get_by_role("button", name="Confirm reservation").click()
        expect(other.locator("#error")).to_contain_text("no longer available")
        guest.reload()
        guest.get_by_role("button", name="My trips", exact=True).click()
        expect(guest.locator(".ledger-row").first).to_contain_text("Confirmed")
        guest.get_by_label("Demo profile", exact=True).select_option("arta")
        expect(guest.get_by_role("heading", name="Manager workspace")).to_be_visible()
        row = guest.locator(".ledger-row").filter(has_text="Atrium Loft")
        row.get_by_role("button", name="Block dates").click()
        guest.get_by_label("First blocked night").fill(dates[0])
        guest.get_by_label("Available again on").fill(dates[1])
        guest.get_by_label("Reason").fill("Heating service")
        guest.get_by_role("button", name="Save maintenance block").click()
        expect(guest.locator("dialog [role=alert]")).to_contain_text("overlaps")
        guest.get_by_role("button", name="Close dialog").click()
        row.get_by_role("button", name="Edit", exact=True).click()
        guest.get_by_label("Nightly price").fill("81")
        guest.get_by_role("button", name="Save listing").click()
        guest.get_by_role("button", name="Reservations", exact=True).click()
        expect(guest.locator(".ledger-row").first).to_contain_text("€136")
        guest.get_by_label("Demo profile", exact=True).select_option("lira")
        guest.get_by_role("button", name="My trips", exact=True).click()
        guest.get_by_role("button", name="Cancel stay").first.click()
        guest.get_by_role("button", name="Cancel reservation").click()
        expect(guest.locator(".ledger-row").first).to_contain_text("Cancelled")
        guest.get_by_label("Demo profile", exact=True).select_option("arta")
        row = guest.locator(".ledger-row").filter(has_text="Atrium Loft")
        row.get_by_role("button", name="Block dates").click()
        guest.get_by_label("Reason").fill("Heating service")
        guest.get_by_role("button", name="Save maintenance block").click()
        expect(guest.get_by_text("Heating service", exact=False)).to_be_visible()
        guest.get_by_role("button", name="Release dates").click()
        guest.get_by_role("button", name="Release block").click()
        expect(guest.get_by_text("No blocked dates")).to_be_visible()
        guest.get_by_role("button", name="Add listing").click()
        for label, value in [
            ("Listing name", "Test City Home"),
            ("City", "Gjilan"),
            ("Neighbourhood", "Centre"),
            ("Guest capacity", "3"),
            ("Nightly price (€)", "57.50"),
            ("Description", "A quiet demo apartment."),
            ("Latitude", "42.46"),
            ("Longitude", "21.47"),
        ]:
            guest.locator("dialog").get_by_label(label, exact=True).fill(value)
        guest.get_by_label("Wi-Fi", exact=True).check()
        guest.get_by_role("button", name="Save listing").click()
        testrow = guest.locator(".ledger-row").filter(has_text="Test City Home")
        expect(testrow).to_contain_text("€57.50")
        testrow.get_by_role("button", name="Deactivate", exact=True).click()
        guest.get_by_role("button", name="Deactivate listing").click()
        expect(testrow).to_contain_text("Inactive")
        mobile = b.new_context(
            viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True
        ).new_page()
        mobile.goto(url + "?mode=memory")
        expect(mobile.locator(".card")).to_have_count(6)
        assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
        local = b.new_context().new_page()
        local.goto(url + "?mode=local")
        expect(local.locator(".card")).to_have_count(6)
        local.get_by_role("button", name="Save Atrium Loft").click()
        expect(local.locator("#notice")).to_contain_text("added")
        local.reload()
        local.get_by_role("button", name="Saved", exact=True).click()
        expect(local.locator(".card")).to_have_count(1)
        mapped = b.new_context().new_page()
        mapped.route("**/api/config", lambda r: r.fulfill(json={"mapsKey": "browser-test-key"}))
        mapped.route(
            "https://www.google.com/maps/embed/**",
            lambda r: r.fulfill(content_type="text/html", body="<html>Map integration test</html>"),
        )
        mapped.goto(url + "?mode=memory")
        open_atrium(mapped)
        frame = mapped.locator("iframe")
        expect(frame).to_have_count(1)
        assert "center=42.6612%2C21.1621" in frame.get_attribute("src")
        assert frame.get_attribute("referrerpolicy") == "strict-origin-when-cross-origin"
        assert not errors, errors
        print(
            "PASS desktop, phone layout, favourites, filter, two guests and stale quote availability, reload, ownership views, historical price, cancel, block conflict/release, create/deactivate, local reload, memory mode, keyless links and configured embed wiring. No page errors."
        )
        b.close()


def main():
    root = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory() as temp:
        env = {
            **os.environ,
            "PORT": "0",
            "RENTAL_DB": str(Path(temp) / "test.sqlite"),
            "RENTAL_LOG": "0",
        }
        with subprocess.Popen(
            ["node", "server/main.js"], cwd=root, env=env, stdout=subprocess.PIPE, text=True
        ) as server:
            try:
                line = server.stdout.readline()
                if " at " not in line:
                    raise RuntimeError("The demonstration server did not start.")
                url = line.strip().split(" at ", 1)[1].replace("localhost", "127.0.0.1") + "/"
                exercise_ui(url)
            finally:
                server.terminate()
                server.wait(timeout=10)


if __name__ == "__main__":
    main()
