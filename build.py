from pathlib import Path

html = Path('index.html').read_text(encoding='utf8')
code = Path('planner.js').read_text(encoding='utf8')
Path('SubnetLab.html').write_text(html.replace(
    '<script src="planner.js"></script>', f'<script>{code}</script>'), encoding='utf8')
