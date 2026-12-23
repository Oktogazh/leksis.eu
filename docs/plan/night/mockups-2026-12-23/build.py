# Draws the interface options of 23 December as three HTML sheets, one PNG each.
import subprocess, os, pathlib
here = pathlib.Path(__file__).resolve().parent
CSS = """
*{box-sizing:border-box;margin:0}body{font:15px/1.45 -apple-system,system-ui,sans-serif;background:#dfe3e8;color:#0a0a0a;padding:28px}
.row{display:flex;gap:28px}.o{width:375px}.o h2{font-size:19px;margin-bottom:2px}.o>p{font-size:14px;color:#484848;height:42px;margin-bottom:8px}
.ph{width:375px;height:667px;background:#fafafa;border-radius:18px;overflow:hidden;position:relative;border:1px solid #b9bec5}
.hd{background:#fff;border-bottom:1px solid #e5e5e5;padding:10px 14px 7px}.top{display:flex;justify-content:space-between;align-items:center;font-weight:600}
.top small{font-weight:400;border:1px solid #e5e5e5;border-radius:8px;padding:3px 9px}
nav{display:flex;gap:1px;margin:7px -7px 0;font-size:14px;color:#484848}nav span{padding:3px 8px;border-radius:8px}nav .a{background:#e7f3ff;color:#0c70dd;font-weight:500}
.bd{padding:12px 14px}.chips{display:flex;gap:7px;align-items:center;margin-bottom:12px;white-space:nowrap;overflow:hidden}
.ch{border:1px solid #d5d5d5;background:#fff;border-radius:99px;padding:5px 12px;font-size:14px;color:#484848}.ch b{font:500 14px ui-monospace,monospace;color:#0a0a0a;margin-left:5px}
.ch.on{border-color:#1185fe;background:#e7f3ff;color:#0a0a0a;font-weight:500}.plus{width:33px;height:33px;padding:0;display:grid;place-items:center;font-size:20px;color:#0c70dd;flex:none}
.card{background:#fff;border:1px solid #e5e5e5;border-radius:14px;padding:14px}
.s{font:24px/1.75 Georgia,serif}.w{background:#edf6ff;box-shadow:0 0 0 1px #a9d2ff;border-radius:6px;padding:0 4px;white-space:nowrap}
.g{border-bottom:2px solid #0a0a0a;margin:0 1px;display:inline-block;min-width:11px;text-align:center;line-height:1.15}.t{color:#0c70dd}
.bt{font:500 14px -apple-system,system-ui;border:1px solid #c9c9c9;border-radius:9px;padding:7px 13px;background:#fff;white-space:nowrap;display:inline-block;vertical-align:3px}
.pr{background:#1185fe;border-color:#1185fe;color:#fff}.li{color:#0c70dd;font-size:14px}.mu{color:#5a5a5a;font-size:13.5px}
.kb{position:absolute;bottom:0;left:0;right:0;background:#cdd2d9;padding:7px 4px 12px}.kr{display:flex;gap:5px;justify-content:center;margin-bottom:8px}
.kr i{font-style:normal;background:#fff;border-radius:5px;height:38px;flex:1;max-width:32px;display:grid;place-items:center;font-size:18px}.kr i.x{max-width:none;flex:5;font-size:13px}
.kl{text-align:center;font-size:12px;color:#484848;padding-bottom:5px}
.rw{display:flex;justify-content:space-between;align-items:center;gap:10px;border-top:1px solid #e9e9e9;padding:10px 0;font-size:15px}.code{font:12px ui-monospace,monospace;border:1px solid #ddd;border-radius:4px;padding:1px 6px;color:#484848}
.in{border:1px solid #c9c9c9;border-radius:9px;padding:8px 11px;color:#737373;font-size:14px;margin-bottom:6px;background:#fff}
.due{background:#e7f3ff;border:1px solid #a9d2ff;border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.ok{color:#0c70dd;font-weight:500}.no{color:#be1221;font-weight:500}h3{font-size:18px}
"""
def nav(on, tabs): return '<nav>' + ''.join(f'<span class="{"a" if t==on else ""}">{t}</span>' for t in tabs) + '</nav>'
T4 = ['Learn','Progress','Plugins','Docs']
def head(on='Learn', tabs=T4): return f'<div class="hd"><div class="top"><span>Leksis</span><small>EN</small></div>{nav(on,tabs)}</div>'
def kb():
    r = lambda ks: '<div class="kr">' + ''.join(f'<i>{k}</i>' for k in ks) + '</div>'
    return '<div class="kb"><div class="kl">the phone’s own keyboard</div>' + r('azertyuiop') + r('qsdfghjklm') + r('wxcvbn’') + '<div class="kr"><i class="x">espace</i></div></div>'
def gap(typed, n): return ''.join(f'<span class="g t">{c}</span>' for c in typed) + '<span class="g">&nbsp;</span>'*(n-len(typed))
def sent(typed, btn, n=4): return f'<p class="s">Bremañ em eus <span class="w">c\'h{gap(typed,n)}</span> deskiñ. {btn}</p>'
skip = '<span class="bt">Skip</span>'; check = '<span class="bt pr">Check</span>'
hint = '<p style="margin-top:8px"><span class="li">Show the translation</span> <span class="mu">· Français ▾</span></p>'
br, fr, uk = '<span class="ch on">Brezhoneg<b>300</b></span>', '<span class="ch">Français<b>977</b></span>', '<span class="ch">Українська<b>412</b></span>'
def phone(t, d, body, h=None): return f'<div class="o"><h2>{t}</h2><p>{d}</p><div class="ph">{h or head()}<div class="bd">{body}</div></div></div>'
play = f'<div class="card">{sent("", skip)}{hint}</div>'
sheets = {
 '1-play': [
  phone('1A. Chips and a plus', 'The plus sits right after your languages. Nothing typed yet: Skip.', f'<div class="chips">{br}{fr}<span class="ch plus">+</span></div>{play}{kb()}'),
  phone('1B. Chips and a word', 'Same place, but it says what it does. Every letter typed: Check.', f'<div class="chips">{br}{fr}<span class="ch li">+ Language</span></div><div class="card">{sent("oant", check, 4)}{hint}</div>{kb()}'),
  phone('1C. One button for all', 'Only the current language shows. A tap opens your languages and all others.', f'<div class="chips"><span class="ch on">Brezhoneg<b>300</b> ▾</span></div><div class="card">{sent("oa", skip, 4)}{hint}</div>{kb()}'),
 ],
 '2-picker-and-report': [
  phone('2A. Choosing a language', 'The dictionary’s own selector: search, sorted by code. Opens from the plus.', '<div class="chips">'+br+fr+'<span class="ch plus" style="background:#e7f3ff;border-color:#1185fe">×</span></div><div class="card"><div class="in">Search a language…</div>' + ''.join(f'<div class="rw"><span>{a}</span><span class="code">{b}</span></div>' for a,b in [('বাংলা · Bengali','bn'),('བོད་སྐད · Tibetan','bo'),('Brezhoneg · Breton','br'),('Bosanski · Bosnian','bs'),('Basa Ugi · Buginese','bug'),('Català · Catalan','ca'),('Cebuano','ceb'),('Čeština · Czech','cs'),('Cymraeg · Welsh','cy')]) + '</div>'),
  phone('2B. After an answer', 'The report button is a full line, after a right or a wrong answer.', f'<div class="chips">{br}{fr}<span class="ch plus">+</span></div><div class="card"><p class="s">Bremañ em eus <span class="w">c\'h<mark style="background:#cfe6ff">oant</mark></span> deskiñ. <span class="bt pr">Next</span></p><p class="ok">Right. +9</p><p class="mu" style="margin:8px 0 14px">Maintenant j’ai envie d’apprendre.</p><div style="border:1px solid #c9c9c9;border-radius:10px;padding:10px 12px;display:flex;justify-content:space-between"><span style="font-weight:500">Something wrong with this exercise?</span><span>›</span></div></div>'),
  phone('2C. Saying what is wrong', 'Each reason is explained, then you can correct the text.', '<div class="card"><h3 style="margin-bottom:8px">What is wrong?</h3>' + ''.join(f'<div class="rw"><span><b style="font-weight:500">{a}</b><br><span class="mu">{b}</span></span><span>›</span></div>' for a,b in [('My answer fits too','Another word or form is just as right.'),('The sentence is wrong','A mistake, or nobody would say it.'),('You can only guess','It tests luck, not knowing the language.'),('The gap is badly placed','It hides the wrong part of the word.')]) + '<div class="rw"><span class="li">Correct the sentence</span><span class="li">Correct the translation</span></div></div>'),
 ],
 '3-lessons': [
  phone('3A. A Lessons tab', 'Appears once you have a course. Five tabs, one tap away from anywhere.', '<h3>Le breton en 3 mois</h3><p class="mu" style="margin-bottom:10px">3 of 9 lessons finished</p><div class="due"><span><b style="font-weight:500">Today: lesson 4</b><br><span class="mu">12 min</span></span><span class="bt pr">Open</span></div>' + ''.join(f'<div class="rw"><span>{a}</span><span class="mu">{b}</span></div>' for a,b in [('Lesson 1','finished'),('Lesson 2','finished'),('Lesson 3','finished'),('Lesson 5','14 min'),('Lesson 6','11 min')]) + '<p style="margin-top:12px"><span class="li">Practise the finished lessons</span></p>', head('Lessons', ['Learn','Lessons','Progress','Plugins','Docs'])),
  phone('3B. A line above the exercise', 'Always there while you study that language. Takes 45 px from the exercise.', f'<div class="chips">{br}{fr}<span class="ch plus">+</span></div><div class="due" style="padding:7px 12px;margin-bottom:10px;font-size:14px"><span>Le breton en 3 mois · lesson 4</span><span>›</span></div>{play}{kb()}'),
  phone('3C. A switch inside Learn', 'Exercises or lessons of the chosen language. Takes 48 px from the exercise.', f'<div class="chips">{br}{fr}<span class="ch plus">+</span></div><div style="display:flex;border:1px solid #c9c9c9;border-radius:10px;overflow:hidden;margin-bottom:12px;text-align:center"><span style="flex:1;padding:7px;background:#fff">Exercises</span><span style="flex:1;padding:7px;background:#e7f3ff;color:#0c70dd;font-weight:500">Lessons</span></div><div class="due"><span><b style="font-weight:500">Today: lesson 4</b><br><span class="mu">Le breton en 3 mois · 12 min</span></span><span class="bt pr">Open</span></div>' + ''.join(f'<div class="rw"><span>{a}</span><span class="mu">{b}</span></div>' for a,b in [('Lesson 3','finished'),('Lesson 5','14 min'),('Lesson 6','11 min')])),
  phone('3D. Yours first, in Plugins', 'Your idea of “my library”: what you added opens the Plugins tab.', '<h3>My library</h3><div class="due" style="margin:8px 0 18px"><span><b style="font-weight:500">Le breton en 3 mois</b><br><span class="mu">Lesson 4 is next · 3 of 9 finished</span></span><span class="bt pr">Open</span></div><h3>All plugins</h3>' + ''.join(f'<div class="rw"><span><b style="font-weight:500">{a}</b><br><span class="mu">{b}</span></span><span class="bt">See</span></div>' for a,b in [('FLORES-200','2,009 sentences in 204 languages'),('Ukrainian for learners','162 sentences')]), head('Plugins')),
 ],
}
for name, ph in sheets.items():
    f = here / f'{name}.html'; f.write_text(f'<!doctype html><meta charset="utf-8"><style>{CSS}</style><div class="row">{"".join(ph)}</div>')
    w = 56 + 375*len(ph) + 28*(len(ph)-1)
    subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless=new','--hide-scrollbars','--force-device-scale-factor=2',f'--window-size={w},800',f'--screenshot={here/name}.png',f.as_uri()],check=True,capture_output=True,timeout=60)
