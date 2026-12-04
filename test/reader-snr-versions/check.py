"""Compile the production colour reader and data-only SNR fixtures. Never starts Among Us."""
import json, os, pathlib, subprocess, sys, uuid
repo=pathlib.Path(__file__).resolve().parents[2]
dotnet=pathlib.Path(sys.argv[1]).resolve()
work=repo/'build/qa'/('snr-colour-versions-'+uuid.uuid4().hex);work.mkdir(parents=True)
env={**os.environ,'DOTNET_ROOT':str(dotnet.parent),'DOTNET_CLI_TELEMETRY_OPTOUT':'1','SCL_TEST_MOD_MARKER':str(work/'mod-was-executed')}
checks=[]
def run(args):
 result=subprocess.run([str(dotnet),*map(str,args)],cwd=repo,env=env,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=90)
 if result.returncode:raise RuntimeError(result.stdout[-5000:]+result.stderr[-3000:])
 return result.stdout.strip()
def build_fixture(label,version,csv,assembly='SuperNewRoles',resource='SuperNewRoles.Resources.Color.csv'):
 file=work/(label+'.csv');file.write_bytes(csv);out=work/label
 run(['build',repo/'test/reader-snr-versions/fixture/Fixture.csproj','-c','Release','-o',out,'-v:q','-nologo','-p:TestVersion='+version,'-p:TestResource='+str(file),'-p:TestResourceName='+resource,'-p:AssemblyName='+assembly])
 return out/(assembly+'.dll')
run(['build',repo/'test/reader-snr-versions/Check.csproj','-c','Release','-o',work/'check','-v:q','-nologo'])
harness=work/'check/Check.dll'
valid=b'99,1,2,3,255,4,5,6,255,dark\n36,200,201,202,255,90,91,92,255,light\n'
for version in ['3.3.0.0','3.3.0.3','4.0.0.0','99.7.12.34']:
 file=build_fixture('v'+version,version,valid);run([harness,'valid',file]);checks.append('accept same colour format at '+version)
for label,content,assembly,resource in [
 ('wrong-name',valid,'UnrelatedMod','SuperNewRoles.Resources.Color.csv'),
 ('missing-resource',valid,'SuperNewRoles','Other.csv'),
 ('bad-alpha',b'1,0,0,0,0,0,0,0,255,light','SuperNewRoles','SuperNewRoles.Resources.Color.csv'),
 ('bad-channel',b'1,256,0,0,255,0,0,0,255,light','SuperNewRoles','SuperNewRoles.Resources.Color.csv'),
 ('duplicate-id',valid+valid,'SuperNewRoles','SuperNewRoles.Resources.Color.csv'),
 ('empty',b'','SuperNewRoles','SuperNewRoles.Resources.Color.csv'),
 ('bad-utf8',b'\xff\xfe','SuperNewRoles','SuperNewRoles.Resources.Color.csv'),
 ('large-resource',b'x'*65537,'SuperNewRoles','SuperNewRoles.Resources.Color.csv')]:
 file=build_fixture(label,'7.0.0.0',content,assembly,resource);run([harness,'invalid',file]);checks.append('reject '+label)
file=work/'invalid.dll';file.write_text('not a PE assembly');run([harness,'invalid',file]);checks.append('reject corrupt DLL')
file=work/'large.dll'
with file.open('wb')as stream:stream.truncate(256*1024*1024+1)
run([harness,'invalid',file]);checks.append('reject oversized DLL')
assert not(work/'mod-was-executed').exists(),'The parser must never execute the mod assembly'
checks.append('mod code never loaded or executed')
real=None
if len(sys.argv)>2:
 real=json.loads(run([harness,'real',pathlib.Path(sys.argv[2]).resolve()]));checks.append('read installed SNR palette without modifying game files')
report={'checks':checks,'passed':len(checks),'realPalette':real,'directory':str(work)}
(work/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False))
