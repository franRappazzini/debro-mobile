"""Fail before signing if a devnet test build would overwrite the release."""
import sys
from zipfile import ZipFile

mode, path = sys.argv[1:]
with ZipFile(path) as apk:
    bundle = apk.read('assets/index.android.bundle')
test = b'DEBRO_DEVNET_SIGN_ONLY' in bundle
if mode not in ('test', 'release') or (mode == 'test') != test:
    raise SystemExit('Unexpected Android bundle entry. Rebuild with the intended entry point.')
if mode == 'release' and b'debro-mobile-api.vercel.app' not in bundle:
    raise SystemExit('Missing mobile API host')
