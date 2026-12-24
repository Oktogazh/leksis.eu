# Draws the options of 24 December (Translate, leaderboards, learners), phone size only: one HTML sheet and one PNG each.
import subprocess, pathlib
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

.row{flex-wrap:nowrap}.hd{padding:9px 12px}.hb{display:flex;align-items:center;justify-content:space-between}.bg{font-size:21px;width:34px;color:#484848}
.sw{display:flex;border:1px solid #d5d5d5;border-radius:99px;padding:2px;font-size:14px;color:#484848}.sw span{padding:4px 13px;border-radius:99px}.sw .a{background:#1185fe;color:#fff;font-weight:500}
.lg{font-size:13px;color:#5a5a5a;margin-bottom:4px}.src{font:21px/1.5 Georgia,serif}.tx{border:1.5px solid #1185fe;border-radius:10px;padding:9px 11px;font:19px/1.45 Georgia,serif;min-height:60px;margin:10px 0;background:#fff}
.cu{display:inline-block;width:2px;height:21px;background:#1185fe;vertical-align:-4px}.ft{display:flex;justify-content:space-between;align-items:center;gap:8px}.op{border:1px solid #c9c9c9;border-radius:12px;padding:12px 13px;font:18px/1.45 Georgia,serif;margin-top:9px;background:#fff}
.op.on{border:2px solid #1185fe;background:#f1f8ff}.op small{display:block;font:13px -apple-system,system-ui;color:#5a5a5a;margin-top:5px}
.sg{display:flex;border:1px solid #c9c9c9;border-radius:10px;overflow:hidden;margin-bottom:12px;text-align:center;font-size:14px;background:#fff}.sg span{flex:1;padding:7px 4px}.sg .a{background:#e7f3ff;color:#0c70dd;font-weight:500}
.n{font:500 14px ui-monospace,monospace}.up{color:#0f7a3d}.dn{color:#be1221}.pl{width:26px;color:#5a5a5a;font:14px ui-monospace,monospace}.me{background:#e7f3ff;margin:0 -14px;padding:10px 14px!important}
.gr{flex:1}.br{height:8px;border-radius:9px;background:#e5e5e5;overflow:hidden;margin-top:6px}.br i{display:block;height:100%;background:#1185fe}.tb{width:100%;border-collapse:collapse;font-size:14px}.tb td,.tb th{text-align:left;padding:9px 3px;border-top:1px solid #e9e9e9;font-weight:400}.tb th{color:#5a5a5a;font-size:13px;border:0}
.av{width:30px;height:30px;border-radius:99px;background:#dbeafe;color:#0c70dd;display:grid;place-items:center;font:500 13px system-ui;flex:none}h3{margin-bottom:8px}
"""
FR = "Le marché ouvre à huit heures."
BR = "Digeriñ a ra ar marc'had da eizh eur."
B2 = "Da eizh eur e tigor ar marc'had."
def hd(on): return '<div class="hd"><div class="hb"><span class="bg">☰</span><span class="sw">' + ''.join(f'<span class="{"a" if t==on else ""}">{t}</span>' for t in ['Learn','Play','Translate']) + '</span><span style="width:34px"></span></div></div>'
def back(t): return f'<div class="hd"><div class="hb"><span class="bg">‹</span><b style="font-weight:600">{t}</b><span style="width:34px"></span></div></div>'
def kb():
    r = lambda ks: '<div class="kr">' + ''.join(f'<i>{k}</i>' for k in ks) + '</div>'
    return '<div class="kb">' + r('azertyuiop') + r('qsdfghjklm') + r("wxcvbnñ'") + '<div class="kr"><i class="x">espace</i></div></div>'
def phone(t, d, head, body): return f'<div class="o"><h2>{t}</h2><p>{d}</p><div class="ph">{head}<div class="bd">{body}</div></div></div>'
def chips(*c): return '<div class="chips">' + ''.join(f'<span class="ch {"on" if i==0 else ""}">{x}</span>' for i, x in enumerate(c)) + '<span class="ch plus">+</span></div>'
def seg(on, *ts): return '<div class="sg">' + ''.join(f'<span class="{"a" if t==on else ""}">{t}</span>' for t in ts) + '</div>'
def rw(l, r, c=''): return f'<div class="rw {c}">{l}{r}</div>'
B = '<b style="font-weight:500">%s</b>'
def who(p, n, sub, v, c=''): return f'<div class="rw {c}"><span class="pl">{p}</span><span class="gr">{B % n}<br><span class="mu">{sub}</span></span><span class="n">{v}</span></div>'
pair = chips('Français → Brezhoneg <b>412</b>')
sent = '<span class="bt pr">Send</span>'; skip = '<span class="bt">Skip</span>'
T = hd('Translate')
def bar(p): return f'<div class="br"><i style="width:{p}%"></i></div>'
def learner(n, l, d, r, p): return f'<div class="rw"><span class="av">{n[0]}</span><span class="gr">{B % n}<br><span class="mu">lesson {l} of 9 · {d}</span>{bar(p)}</span><span class="n">{r}</span></div>'
sheets = {
 '5-translate-write': [
  phone('5A. One sentence at a time', 'Like Play: a sentence, a field, one button. The next one comes at once.', T, pair + f'<div class="card"><p class="src">{FR}</p><div class="tx">Digeriñ a ra ar<span class="cu"></span></div><div class="ft"><span class="mu">FLORES-200</span><span>{skip} {sent}</span></div></div>{kb()}'),
  phone('5B. A page of sentences', 'You see what is before and after, and choose what to translate.', T, pair + '<div class="card"><p class="mu">Il fait encore nuit.</p><p style="font:17px Georgia,serif;margin:2px 0 10px">Noz eo c\'hoazh.</p>' + f'<p class="src">{FR}</p><div class="tx" style="margin-bottom:8px">Digeriñ a ra ar<span class="cu"></span></div><div class="ft"><span class="mu">2 of 10</span>{sent}</div><p class="mu" style="margin-top:12px">Les pêcheurs arrivent les premiers.</p></div>{kb()}'),
  phone('5C. Write, then judge', 'Once sent, somebody else\'s translation of the same sentence comes next.', T, pair + f'<div class="card"><p class="src">{FR}</p><p class="ok" style="margin-top:8px">Sent. Now, which is better?</p><div class="op">{BR}<small>yours</small></div><div class="op">{B2}<small>another person</small></div><div class="ft" style="margin-top:12px"><span class="li">Both are good</span>{skip}</div></div>'),
 ],
 '6-translate-judge': [
  phone('6A. The better of two', 'One tap on the better one. No name nor rating before you choose.', T, seg('Judge', 'Write', 'Judge', 'Yours') + f'<div class="card"><p class="lg">Which one says it better?</p><p class="src">{FR}</p><div class="op">{BR}</div><div class="op">{B2}</div><div class="ft" style="margin-top:14px"><span class="bt">Both are good</span><span class="bt">Neither</span><span class="li">Skip</span></div></div>'),
  phone('6B. One at a time', 'Works with a single translation too. "No" lets you write yours.', T, seg('Judge', 'Write', 'Judge', 'Yours') + f'<div class="card"><p class="src">{FR}</p><div class="op">{BR}</div><p class="lg" style="margin-top:14px">Would you say it like this?</p><div style="display:flex;gap:8px;margin-top:6px"><span class="bt pr">Yes</span><span class="bt">No, I would say…</span><span class="bt">Skip</span></div></div>'),
  phone('6C. All versions, best first', 'Every version of a sentence at once, each with its own vote.', T, seg('Judge', 'Write', 'Judge', 'Yours') + f'<div class="card"><p class="src">{FR}</p>' + ''.join(f'<div class="rw"><span style="font:17px/1.4 Georgia,serif">{t}</span><span class="{c}">{v}</span></div>' for t, v, c in [(BR,'✓ 5','bt pr'),(B2,'2','bt'),("Digoret e vez ar marc'had da 8 eur.",'0','bt')]) + '<div class="ft" style="margin-top:8px"><span class="li">Add another version</span><span class="bt">Next</span></div></div>'),
  phone('6D. After any of them', 'Not an option: what follows A, B or C. Names and ratings appear.', T, seg('Judge', 'Write', 'Judge', 'Yours') + f'<div class="card"><p class="src">{FR}</p><div class="op on">{BR}<small>Nolwenn · 1,120 <span class="up">+12</span> · 5 votes of 7</small></div><div class="op">{B2}<small>Yann · 980 <span class="dn">−12</span> · 2 votes of 7</small></div><div class="ft" style="margin-top:14px"><span class="li">Comment</span><span class="bt pr">Next</span></div></div>'),
 ],
 '7-leaderboards': [
  phone('7A. One list, a menu', 'The menu changes the list. Your own place is always in view.', back('Leaderboards'), chips('Brezhoneg', 'All') + '<div class="in" style="color:#0a0a0a;display:flex;justify-content:space-between"><span>Fill the gap: highest rating</span><span>▾</span></div>' + seg('Month', 'Week', 'Month', 'All time') + '<div class="card">' + who(1,'Nolwenn','312 exercises','1,482') + who(2,'Yann','96 exercises','1,377') + who(3,'Soazig','540 exercises','1,290') + who(4,'Erwan','71 exercises','1,204') + who(12,'You','48 exercises','977','me') + '</div>'),
  phone('7B. The first three of each', 'All the lists on one page, three names each. A tap opens one.', back('Leaderboards'), chips('Brezhoneg', 'All') + ''.join(f'<div class="card" style="margin-bottom:9px;padding:10px 14px"><div class="ft"><b style="font-weight:600">{t}</b><span class="li">You: {y} ›</span></div><div class="ft mu" style="margin-top:5px">' + ''.join(f'<span>{i+1}. {x}</span>' for i, x in enumerate(v)) + '</div></div>' for t, y, v in [('Highest rating','12th',['Nolwenn','Yann','Soazig']),('Fill the gap','12th',['Yann','Nolwenn','Erwan']),('Translations','3rd',['Soazig','Nolwenn','You']),('Most progress','1st',['You','Erwan','Mai']),('Most exercises','8th',['Soazig','Nolwenn','Per']),('Most votes','5th',['Per','Yann','Mai'])])),
  phone('7C. Around you', 'Those just above and below you, rather than the very first.', back('Leaderboards'), chips('Brezhoneg', 'All') + seg('Rating', 'Rating', 'Progress', 'Exercises', 'Votes') + '<div class="card"><h3>You are 12th of 58</h3>' + who(10,'Mai','44 points above you','1,021') + who(11,'Per','9 points above you','986') + who(12,'You','+31 this month','977','me') + who(13,'Lena','12 points below you','965') + who(14,'Gael','40 points below you','937') + '</div><p style="margin-top:12px"><span class="li">See the first ten</span></p>'),
 ],
 '8-learners': [
  phone('8A. A list', 'Each person: last lesson reached, last visit, rating.', back('Learners'), '<h3>Le breton en 3 mois</h3><p class="mu">24 learners · 9 this week</p><div class="card" style="margin-top:10px;padding:4px 14px">' + learner('Nolwenn',7,'today','1,120',77) + learner('Yann',4,'yesterday','980',44) + learner('Learner 3',4,'20 December','640',44) + learner('Soazig',2,'14 December','512',22) + learner('Learner 5',1,'2 December','300',11) + '</div>'),
  phone('8B. By lesson', 'Where people are, and where they stop. A tap shows who.', back('Learners'), '<h3>Le breton en 3 mois</h3><p class="mu">24 learners · last lesson reached</p><div class="card" style="margin-top:10px;padding:4px 14px">' + ''.join(f'<div class="rw"><span style="width:70px">Lesson {i}</span><span class="gr"><span class="br" style="display:block;margin:0"><i style="width:{n*14}%"></i></span></span><span class="n">{n}</span></div>' for i, n in enumerate([5,3,2,7,2,1,3,0,1],1)) + '</div><p class="mu" style="margin-top:10px">7 people are at lesson 4, 5 of them for over two weeks.</p>'),
  phone('8C. A table', 'The most on one screen. A tap on a heading sorts it.', back('Learners'), '<h3>Le breton en 3 mois</h3><div class="card" style="padding:6px 12px"><table class="tb"><tr><th>Name</th><th>Lesson</th><th>Rating</th><th>Last ▾</th></tr>' + ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in [('Nolwenn',7,'1,120','today'),('Yann',4,980,'yesterday'),('Learner 3',4,640,'20 Dec'),('Per',7,870,'19 Dec'),('Soazig',2,512,'14 Dec'),('Mai',3,455,'12 Dec'),('Learner 7',1,320,'9 Dec'),('Erwan',5,790,'8 Dec'),('Learner 5',1,300,'2 Dec')]) + '</table></div>'),
 ],
 '9-translate-yours': [
  phone('9A. Newest first', 'What you wrote, its rating, and whether it is the one shown.', T, seg('Yours', 'Write', 'Judge', 'Yours') + f'<div class="card"><p class="mu">{FR}</p><p style="font:18px Georgia,serif;margin:3px 0 6px">{BR}</p><p class="mu"><b class="n">1,120</b> <span class="up">+34 this week</span> · shown</p></div><div class="card" style="margin-top:10px"><p class="mu">Il fait encore nuit.</p><p style="font:18px Georgia,serif;margin:3px 0 6px">Noz eo c\'hoazh.</p><p class="mu"><b class="n">940</b> <span class="dn">−8</span> · another version is shown</p><p class="li" style="margin-top:6px">Compare the 3 versions</p></div><div class="card" style="margin-top:10px"><p class="mu">Merci beaucoup.</p><p style="font:18px Georgia,serif;margin:3px 0 6px">Trugarez vras.</p><p class="mu">no vote yet</p></div>'),
  phone('9B. What needs you first', 'Beaten or commented ones on top, the rest in short lines.', T, seg('Yours', 'Write', 'Judge', 'Yours') + f'<h3>Look at these (1)</h3><div class="card"><p class="mu">Il fait encore nuit.</p><p style="font:17px Georgia,serif;margin:4px 0"><span class="mu">yours </span>Noz eo c\'hoazh. <span class="n dn">940</span></p><p style="font:17px Georgia,serif;margin:4px 0 10px"><span class="mu">shown </span>Teñval eo c\'hoazh. <span class="n up">1,050</span></p><span class="bt">Correct mine</span> <span class="bt">Agree with it</span></div><h3 style="margin-top:16px">Doing well (41)</h3><div class="card" style="padding:4px 14px">' + ''.join(f'<div class="rw"><span style="font:16px Georgia,serif">{a}</span><span class="n">{b}</span></div>' for a, b in [("Digeriñ a ra ar marc'had…",'1,120'),('Trugarez vras.','new'),('Mont a ran da Vrest.','1,015')]) + '</div>'),
 ],
}
for name, ph in sheets.items():
    f = here / f'{name}.html'; f.write_text(f'<!doctype html><meta charset="utf-8"><style>{CSS}</style><div class="row">{"".join(ph)}</div>')
    w = 56 + 375*len(ph) + 28*(len(ph)-1)
    subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless=new','--hide-scrollbars','--force-device-scale-factor=2',f'--window-size={w},800',f'--screenshot={here/name}.png',f.as_uri()],check=True,capture_output=True,timeout=60)
