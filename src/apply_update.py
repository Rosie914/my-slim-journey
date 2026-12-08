#!/usr/bin/env python3
"""Apply only the unified meal-entry update to a local My Slim Journey checkout."""
from pathlib import Path
import argparse, shutil, subprocess, tempfile
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('project',type=Path,help='Root containing src/meal-suite.js and src/meal-suite.css')
a=p.parse_args(); root=a.project.resolve(); here=Path(__file__).resolve().parent
js=root/'src/meal-suite.js'; css=root/'src/meal-suite.css'
if not js.is_file() or not css.is_file(): raise SystemExit('Missing src/meal-suite.js or src/meal-suite.css; no changes made.')
s=js.read_text(encoding='utf-8'); c=css.read_text(encoding='utf-8')
start='  function openMenu(type = "") {'; end='  function openManualSources(type) {'
marker='/* MSJ unified food entry v1'
if 'data-smart-basket' in s or marker in c: raise SystemExit('Update already present or partially installed; no changes made.')
if s.count(start)!=1 or s.count(end)!=1 or s.index(start)>s.index(end): raise SystemExit('Unexpected source structure; no changes made.')
for name in ('recentMeals','itemForm','readItem','catalogPortion','brandedPortion','openFavorites','save','sourceFor','setBusy','clearPhotoPreview'):
    if name not in s: raise SystemExit(f'Missing required function {name}; no changes made.')
new=s[:s.index(start)]+(here/'open-menu.js').read_text(encoding='utf-8').rstrip()+'\n\n'+s[s.index(end):]
newcss=c.rstrip()+'\n\n'+(here/'smart-meal.css').read_text(encoding='utf-8')
if shutil.which('node'):
    with tempfile.TemporaryDirectory() as d:
        target=Path(d)/'check.mjs';target.write_text(new,encoding='utf-8')
        subprocess.run(['node','--check',str(target)],check=True)
else: print('Warning: Node.js not available; syntax check skipped.')
for f in (js,css):
    backup=f.with_name(f.name+'.before-smart-entry.bak')
    if backup.exists(): raise SystemExit(f'Backup exists: {backup}; no changes made.')
for f in (js,css): shutil.copy2(f,f.with_name(f.name+'.before-smart-entry.bak'))
js.write_text(new,encoding='utf-8');css.write_text(newcss,encoding='utf-8')
print('Updated src/meal-suite.js and src/meal-suite.css. Backups created; do not commit .bak files.')
