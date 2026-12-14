"""Pattern scan, not proof of absence. Never echo matched bytes."""
from pathlib import Path
import re, subprocess, sys, zipfile

def git(*args):
    return subprocess.check_output(['git',*args])

rules = {
    'private key': rb'-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----',
    'credential': rb'(?:github_pat_|gh[pousr]_|sk_live_|AKIA|CG-|jup_live_|vercel_)[A-Za-z0-9_-]{16,}',
    'bearer': rb'(?i)bearer [a-z0-9._-]{25,}',
    'secret assignment': rb'(?i)(?:api_key|order_ticket_secret|rpc_url|private_key|vercel_oidc_token)[ \t]*[:=][ \t]*["\x27]?[A-Za-z0-9._:/+-]{16,}',
}
client_rules = {**rules, 'server config': rb'COINGECKO_(?:DEMO_)?API_KEY|ORDER_TICKET_SECRET|JUPITER_API_KEY|SOLANA_RPC_URL|VERCEL_OIDC_TOKEN',
                'test wallet':rb'com\.solana\.mobilewalletadapter\.fakewallet'}
failures=[]
def check(name, data, client=False):
    for label, pattern in (client_rules if client else rules).items():
        if re.search(pattern, data):
            failures.append((name,label))

objects=git('rev-list','--objects','--all').splitlines()
for line in objects:
    obj,_,path=line.partition(b' ')
    if git('cat-file','-t',obj).strip()==b'blob':
        check(path.decode(),git('cat-file','blob',obj),path.startswith(b'mobile/src/'))
print('Git objects checked',len(objects))
for filename in sys.argv[1:]:
    path=Path(filename)
    if path.suffix=='.apk':
        with zipfile.ZipFile(path) as apk:
            assert 'assets/index.android.bundle' in apk.namelist()
            for entry in apk.namelist():
                check(entry,apk.read(entry),True)
            print('APK entries including Hermes bundle',len(apk.namelist()))
    else:
        check(path.name,path.read_bytes(),path.suffix=='.hbc')
        print('Checked',path.name)
if failures:
    print('Review pattern hits',failures)
    sys.exit(1)
print('No pattern hits')
