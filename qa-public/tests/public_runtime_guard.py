from pathlib import Path
import json, subprocess
REPO=Path(__file__).resolve().parents[2]
EXPECTED_TEST_RUNTIME_TREE='ce86c6ca5048aaa5e6bbc8a30028aa3c9184c4d1'
forbidden_top={'documentation','tests','ROADMAP.md','REPRISE.md','PROMPT_REPRISE.md','PROJECT_STATE.md','CHECKPOINT_REPORT.md','CHECKPOINT_STATE.json'}
found=sorted(forbidden_top & {p.name for p in REPO.iterdir()}); assert not found,found
required=['index.html','app.js','build-info.json','game-manifest.js','sw.js']; missing=[x for x in required if not(REPO/x).is_file()]; assert not missing,missing
build=json.loads((REPO/'build-info.json').read_text()); assert build.get('version')
tracked=set(subprocess.check_output(['git','ls-files'],cwd=REPO,text=True).splitlines()); assert not any(p.endswith(('.pyc','.pyo','.log')) for p in tracked)
excluded={'.github','.gitignore','qa-public','qa-release'}; entries=[]
for line in subprocess.check_output(['git','ls-tree','HEAD'],cwd=REPO,text=True).splitlines():
 name=line.split('\t',1)[1]
 if name not in excluded: entries.append(line)
synthetic=subprocess.run(['git','mktree'],cwd=REPO,input='\n'.join(entries)+'\n',text=True,capture_output=True,check=True).stdout.strip()
assert synthetic == EXPECTED_TEST_RUNTIME_TREE, (synthetic, EXPECTED_TEST_RUNTIME_TREE)
assert synthetic, 'runtime tree materialization is empty'
print(f'public runtime boundary PASS — version {build["version"]}, tracked files {len(tracked)}, runtime tree {synthetic}')
import hashlib, sys
meta=Path(__file__).with_name('v321-bind1.json').read_bytes()
assert hashlib.sha256(meta).hexdigest()=='6412fb43880e14adbf14102597f63770d3968beb0bf53ea46733f894b98c55bd'
mapping=json.loads(meta)
assert mapping['runtimeTree']==synthetic
root=Path(sys.argv[1]) if len(sys.argv)>1 else REPO
ignore=set() if len(sys.argv)>1 else excluded|{'.git'}
entries=[x for x in root.iterdir() if x.name not in ignore]
assert all(x.is_file() and not x.is_symlink() for x in entries)
assert {x.name:hashlib.sha256(x.read_bytes()).hexdigest() for x in entries}==mapping['files']
print('Quadlud-test BIND1 manifest PASS',len(entries))
