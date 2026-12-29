"""Check the assembled plugin, not just main, before publishing it."""
from pathlib import Path
import re

root = Path.cwd()
required = ['candelier.php', 'app/index.html', 'api/index.php',
            'api/handlers/client_requests.php', 'api/lib/user_roles.php']
missing = [name for name in required if not (root / name).is_file()]
# Check literal PHP dependencies, including conditionally loaded handlers.
pattern = re.compile(r"\b(?:require|include)(?:_once)?\s*\(?\s*__DIR__\s*\.\s*['\"]([^'\"]+)['\"]")
for source in (root / 'api').rglob('*.php'):
    for relative in pattern.findall(source.read_text()):
        target = source.parent / relative.lstrip('/')
        if not target.is_file():
            missing.append(f'{source.relative_to(root)} -> {relative}')
if missing:
    raise SystemExit('Plugin dependencies missing: ' + ', '.join(missing))
print('Packaged plugin dependencies verified, including Design/Quotation handler.')
