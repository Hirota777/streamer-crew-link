"""Windows native bootstrap regressions; uses only build/qa and synthetic profiles.
Build launcher/release and test-support/bootstrap-fixture/release before running.
"""
import hashlib, io, json, os, shutil, subprocess, time, uuid, zipfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
ROOT = REPO / 'build' / 'qa' / ('bootstrap-regressions-' + uuid.uuid4().hex)
ROOT.mkdir(parents=True)
FIX = REPO / 'test-support/bootstrap-fixture/release'
FLAGS = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
checks = []

def payload(version):
    files = {'Streamer crew link.exe': (FIX/'Fixture.exe').read_bytes(), 'Fixture.dll': (FIX/'Fixture.dll').read_bytes(), 'Fixture.runtimeconfig.json': (FIX/'Fixture.runtimeconfig.json').read_bytes(), 'resources/app.asar': version.encode()}
    files['runtime-manifest.json'] = json.dumps({'schema': 1, 'product': 'streamer-crew-link', 'version': version, 'files': [{'path': n, 'size': len(b), 'sha256': hashlib.sha256(b).hexdigest()} for n, b in files.items()]}).encode()
    data = io.BytesIO()
    with zipfile.ZipFile(data, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, content in files.items(): z.writestr(name, content)
    return data.getvalue()

def fixture(name):
    root = ROOT / name; root.mkdir(); profile = root/'profile'; profile.mkdir()
    shutil.copyfile(REPO/'launcher/release/Streamer crew link.exe', root/'Streamer crew link.exe')
    seed = payload('1.2.0'); (root/'seed.zip').write_bytes(seed)
    (root/'bootstrap.json').write_text(json.dumps({'schema': 1, 'product': 'streamer-crew-link', 'protocol': 1, 'seedVersion': '1.2.0', 'seedSha256': hashlib.sha256(seed).hexdigest()}))
    env = {**os.environ, 'STREAMER_CREW_LINK_PROFILE': str(profile), 'SCL_BOOTSTRAP_QUIET': '1', 'SCL_FIXTURE_LOG': str(root/'launches.log')}
    def run(extra=None, args=()):
        return subprocess.run([str(root/'Streamer crew link.exe'), *args], cwd=root, env={**env, **(extra or {})}, creationflags=FLAGS, timeout=80).returncode
    assert run() == 0; time.sleep(1)
    return root, env, run

def check(name, value):
    assert value, name
    checks.append(name); print('PASS: ' + name, flush=True)

for name, mode in [('resume-health', 'delayed-health'), ('resume-timeout', 'hold'), ('resume-exit', 'hold')]:
    root, env, run = fixture(name); target = root/'versions/app-1.2.1'; target.mkdir()
    # All entries come from the fixed synthetic payload above, not an external archive.
    with zipfile.ZipFile(io.BytesIO(payload('1.2.1'))) as z: z.extractall(target)
    health = root/('health-' + uuid.uuid4().hex)
    (root/'current.json').write_text(json.dumps({'schema': 1, 'product': 'streamer-crew-link', 'version': '1.2.1', 'previous': '1.2.0', 'pending': True, 'health': health.name}))
    first = subprocess.Popen([str(target/'Streamer crew link.exe')], cwd=target, env={**env, 'SCL_FIXTURE_MODE': mode, 'STREAMER_CREW_LINK_HEALTH_FILE': str(health)}, creationflags=FLAGS)
    try:
        time.sleep(.2); before = (root/'launches.log').read_text().count('app-1.2.1')
        if name == 'resume-exit':
            helper = subprocess.Popen([str(root/'Streamer crew link.exe')], cwd=root, env={**env, 'SCL_FIXTURE_FAIL_VERSION': '1.2.1'}, creationflags=FLAGS)
            time.sleep(1); first.terminate(); first.wait(); rc = helper.wait(timeout=25)
        else: rc = run({'SCL_FIXTURE_FAIL_VERSION': '1.2.1'})
        state = json.loads((root/'current.json').read_text())
        after = (root/'launches.log').read_text().count('app-1.2.1')
        check(name + ' does not launch a duplicate candidate', before == after)
        if mode == 'delayed-health': check('existing candidate health commits without rollback', rc == 0 and state['version'] == '1.2.1' and not state['pending'] and first.poll() is None)
        elif name == 'resume-timeout': check('timeout retains pending pointer while candidate is running', rc == 1 and state['version'] == '1.2.1' and state['pending'] and first.poll() is None)
        else: check('exited unhealthy candidate permits rollback', rc == 0 and state['version'] == '1.2.0')
    finally:
        if first.poll() is None: first.terminate(); first.wait()

for field in ['schema', 'product']:
    root, env, run = fixture('ownership-' + field)
    foreign = {'schema': 1, 'product': 'streamer-crew-link', 'version': '1.2.0', 'otherAppSetting': True}; del foreign[field]
    original = json.dumps(foreign); state = root/'current.json'; state.write_text(original)
    check('missing ' + field + ' is rejected on startup', run() == 1 and state.read_text() == original)
    (root/'current.json.backup').write_text(original)
    check('uninstall preserves files missing ' + field, run(args=['--uninstall']) == 0 and state.read_text() == original and (root/'current.json.backup').read_text() == original)

report = {'passed': len(checks), 'checks': checks, 'directory': str(ROOT)}
(ROOT/'report.json').write_text(json.dumps(report, indent=2))
(REPO/'build/bootstrap-regressions-latest.json').write_text(json.dumps(report, indent=2))
print(json.dumps(report), flush=True)
