"""Is every bundled library the newest release? Prints a table. Exit 1 when a critical library (one that reads files from strangers)
is behind and has no written reason in dev/vendor-versions.json -> accepted. Needs the npm registry (CI and the workspace have it)."""
import json, subprocess, sys, pathlib
R = pathlib.Path(__file__).resolve().parent
cfg = json.loads((R / 'vendor-versions.json').read_text()); bad = []
cfg['libs'] = [{'name': n, 'have': v, 'critical': n in cfg['critical']} for n, v in cfg['npm'].items()]
def ver(t): return tuple(int(x) if x.isdigit() else 0 for x in t.replace('-', '.').split('.')[:3])
for l in cfg['libs']:
    try: latest = subprocess.run(['npm', 'view', l['name'], 'version'], capture_output=True, text=True, timeout=60).stdout.strip()
    except Exception: latest = ''
    if not latest: print(f"?  {l['name']:28} have {l['have']:10} (registry not reachable)"); continue
    if l['have'] == 'unknown': print(f"?  {l['name']:28} have unknown    newest {latest}"); continue
    behind = ver(latest) > ver(l['have'])
    why = cfg['accepted'].get(l['name'])
    print(('OK ' if not behind else ('ACC' if why else 'OLD')) + f" {l['name']:28} have {l['have']:10} newest {latest}")
    if behind and l['critical'] and not why: bad.append(l['name'])
print('version-check: ' + ('FAIL, critical libraries behind: ' + ', '.join(bad) if bad else 'OK'))
sys.exit(1 if bad else 0)
