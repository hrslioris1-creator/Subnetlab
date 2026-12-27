"""CI acceptance checks. Requires Playwright and its Chromium installation."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for file, width in [('index.html', 1280), ('SubnetLab.html', 375)]:
        page = browser.new_page(viewport={"width": width, "height": 900})
        page.set_default_timeout(5000)
        page.goto(Path(file).resolve().as_uri())
        assert page.inner_text('#ratio') == '93.8%'
        assert page.evaluate('document.documentElement.scrollWidth') <= width
        page.fill('#name', 'Baseline')
        page.click('#save')
        page.reload()
        page.select_option('#saved', index=1)
        page.fill('#growth', '20')
        page.click('#compare')
        assert '188' in page.inner_text('#comparison')
        page.click('#load')
        assert page.input_value('#growth') == '0'
        page.click('#v6')
        page.click('#graph')
        page.locator('.node').last.click()
        assert 'VLAN 40' in page.inner_text('#detail')
        assert page.evaluate('document.documentElement.scrollWidth') <= width
        for ext in ['csv', 'json']:
            with page.expect_download() as dl:
                page.click('#'+ext)
            assert dl.value.path().stat().st_size > 100
        page.evaluate('window.print = () => {}')
        page.click('#pdf')
        page.emulate_media(media='print')
        assert 'VLAN 40' in page.inner_text('#report')
        assert page.pdf(format='A4').startswith(b'%PDF')
        page.close()
    browser.close()
