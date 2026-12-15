"""Fail before signing if a test build would overwrite the release."""
import sys
from zipfile import ZipFile

mode, path = sys.argv[1:]
if mode not in ('test', 'fixtures', 'release'):
    raise SystemExit('Unknown build mode.')
markers = {'test': b'DEBRO_DEVNET_SIGN_ONLY', 'fixtures': b'DEBRO_FIXTURE_HARNESS'}
with ZipFile(path) as apk:
    bundle = apk.read('assets/index.android.bundle')
for name, marker in markers.items():
    if (mode == name) != (marker in bundle):
        raise SystemExit('Unexpected Android bundle entry. Rebuild with the intended entry point.')
if mode == 'release' and b'debro-mobile-api.vercel.app' not in bundle:
    raise SystemExit('Missing mobile API host')
