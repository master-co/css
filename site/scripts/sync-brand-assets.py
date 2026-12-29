"""Import approved Master artwork; --check verifies the committed copies offline."""

import argparse
import hashlib
import io
import json
from pathlib import Path
import zipfile


ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / 'site/public'
DEST = PUBLIC / 'brand/v2'
KIT = 'master-css-brand-kit-v2.zip'


def asset(name):
    return DEST / name


def digest(data):
    return hashlib.sha256(data).hexdigest()


def archive(files):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w', zipfile.ZIP_DEFLATED) as output:
        for name, data in sorted(files.items()):
            entry = zipfile.ZipInfo(f'master-css-brand-v2/{name}', (2026, 10, 30, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.external_attr = 0o644 << 16
            output.writestr(entry, data)
    return stream.getvalue()


def sync(source):
    # Use the same content-addressed manifest and archive as master.co.
    directory = source / 'site/public/brand/v2'
    manifest = json.loads((directory / 'manifest.json').read_text())
    for name in manifest['aliases']:
        if not (ROOT / name).resolve().is_relative_to(ROOT) or not name.startswith(('site/', 'examples/', 'packages/')):
            raise ValueError(f'Invalid alias destination {name}')
    for entry in manifest['assets']:
        target = asset(entry['src'].removeprefix('/brand/v2/')).resolve()
        if not target.is_relative_to(DEST) or entry['source'] != 'brand/' + target.relative_to(DEST).as_posix():
            raise ValueError(f'Invalid asset path {target}')
        data = (source / entry['source']).read_bytes()
        if digest(data) != entry['sha256']:
            raise SystemExit(f"Rebuild the Master brand kit before importing {entry['source']}")
    for entry in manifest['assets']:
        target = asset(entry['src'].removeprefix('/brand/v2/'))
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((source / entry['source']).read_bytes())
    for name in ('manifest.json', 'README.md', KIT):
        asset(name).write_bytes((directory / name).read_bytes())
    for name, original in manifest['aliases'].items():
        (ROOT / name).write_bytes(asset(original).read_bytes())


def check(source=None):
    manifest = json.loads((DEST / 'manifest.json').read_text())
    revision = digest(json.dumps(manifest['assets'], sort_keys=True).encode())
    assert manifest['sourceRevision'] == 'sha256:' + revision, 'Asset list differs from the approved revision'
    if source:
        assert manifest == json.loads((source / 'site/public/brand/v2/manifest.json').read_text())
    for entry in manifest['assets']:
        data = asset(entry['src'].removeprefix('/brand/v2/')).read_bytes()
        assert digest(data) == entry['sha256'], entry['src']
        if source:
            assert data == (source / entry['source']).read_bytes(), entry['source']
    for name, original in manifest['aliases'].items():
        assert (ROOT / name).read_bytes() == asset(original).read_bytes(), name
    if source:
        assert (DEST / 'README.md').read_bytes() == (source / 'site/content/brand/master-css/assets.md').read_bytes()
    files = {str(p.relative_to(DEST)): p.read_bytes() for p in DEST.rglob('*') if p.is_file() and p.name != KIT}
    for entry in manifest['assets']:
        name = entry['src'].removeprefix('/brand/v2/')
        files[name] = asset(name).read_bytes()
    assert (DEST / KIT).read_bytes() == archive(files), 'Download kit differs from the published assets'
    print(f'Verified {len(manifest["assets"])} assets, {len(manifest["aliases"])} aliases and the complete ZIP.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, help='Checkout of the Master brand source repository')
    parser.add_argument('--check', action='store_true', help='Verify without changing files; source is optional')
    args = parser.parse_args()
    if not args.check:
        if not args.source:
            parser.error('--source is required when importing artwork')
        sync(args.source.resolve())
    check(args.source.resolve() if args.source else None)
