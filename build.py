from pathlib import Path

page = Path('index.html').read_text(encoding='utf8')
for script in ('planner.js', 'app.js'):
    source = Path(script).read_text(encoding='utf8')
    page = page.replace(f'<script src="{script}"></script>', f'<script>{source}</script>')
css = Path('style.css').read_text(encoding='utf8')
page = page.replace('<link rel="stylesheet" href="style.css">', f'<style>{css}</style>')
Path('SubnetLab.html').write_text(page, encoding='utf8')
