# Draws the options of 24 December (Translate, leaderboards, learners), phone size only: one HTML sheet and one PNG each.
import subprocess, pathlib, sys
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
sent = '<span class="bt pr">Send</span>'; skip = '<span class="bt">Skip</span>'
T = hd('Translate')
def bar(p): return f'<div class="br"><i style="width:{p}%"></i></div>'
def learner(n, l, d, r, p): return f'<div class="rw"><span class="av">{n[0]}</span><span class="gr">{B % n}<br><span class="mu">lesson {l} of 9 · {d}</span>{bar(p)}</span><span class="n">{r}</span></div>'
B3 = "Digoret e vez ar marc'had da 8 eur."
lang = chips('Brezhoneg <b>412</b>', 'English')
def sup(l, t): return f'<div style="border-left:3px solid #d5d5d5;padding-left:10px;margin-bottom:8px"><p class="mu" style="font-size:12.5px">{l}</p><p style="font:16px/1.35 Georgia,serif;color:#484848">{t}</p></div>'
TH = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" style="%s"><path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>'
def th(up, on):
    col = '#0f7a3d' if up else '#be1221'
    return f'<span style="display:grid;place-items:center;width:44px;height:38px;border-radius:99px;color:{"#fff" if on else "#484848"};background:{col if on else "transparent"}">{TH % ("" if up else "transform:rotate(180deg)")}</span>'
def thumbs(t, v, on): return f'<div style="border-top:1px solid #e9e9e9;padding:10px 0 8px"><p style="font:18px/1.4 Georgia,serif">{t}</p><div style="display:flex;justify-content:flex-end;margin-top:4px"><span style="display:flex;align-items:center;border:1px solid #d5d5d5;border-radius:99px">{th(1, on=="u")}<span class="n" style="min-width:58px;text-align:center">{v}</span>{th(0, on=="d")}</span></div></div>'
EN = "The market opens at eight o’clock."
GEAR = '<span class="ch plus" style="font-size:17px;color:#484848">⚙</span>'
def bar2(on, l1='Brezhoneg', l2='FLORES-200'): return '<div style="display:flex;align-items:center;gap:8px;margin:-2px 0 12px"><span class="li" style="font-size:24px;line-height:1">‹</span><span style="flex:1;line-height:1.25;white-space:nowrap">' + (f'<b style="font:600 14px system-ui">{l1}</b><br><span class="mu" style="font-size:12.5px">{l2}</span>' if l2 else f'<span class="li" style="font-size:13.5px;display:block">{l1}</span>') + '</span><span class="sg" style="margin:0;width:204px">' + ''.join(f'<span class="{"a" if t==on else ""}">{t}</span>' for t in ['Write','Judge','Yours']) + '</span></div>'
def write(t): return f'<div class="card"><div class="tx" style="margin-top:0">{t}</div><div class="ft"><span></span><span>{skip} {sent}</span></div></div>'
help2 = f'<div style="padding:12px 14px 0">{sup("Français", FR)}{sup("English", EN)}<span class="li">14 more languages</span></div>'
def judge(v, came):
    b = lambda t, m: f'<span class="bt {"pr" if m==came else ""}">{t}</span>'
    return f'<div class="card">{sup("Français", FR)}{v}<p style="border-top:1px solid #e9e9e9;padding-top:10px"><span class="li">Write a better one</span></p></div><div class="ft" style="margin-top:12px">{b("Judge another","Judge")}{b("Write another","Write")}</div>'
def col(n, d, p, br): return f'<div class="card" style="margin-bottom:9px;padding:11px 14px"><div class="ft"><b style="font-weight:600">{n}</b><span class="mu">{p}</span></div>{br}<div class="ft" style="margin-top:8px"><span class="mu">{d}</span><span><span class="bt">Write</span> <span class="bt">Judge</span></span></div></div>'
homeb = f'<div class="ft" style="align-items:flex-start">{lang}{GEAR}</div>' + col('Any','Every corpus together','','') + ''.join(col(n,f'{w} to write · {k} to judge',f'{p} %',bar(p)) for n,p,w,k in [('FLORES-200',18,820,31),('Leksis interface',72,160,40),('Learn Ukrainian',0,260,0)])
side = '<div style="position:absolute;inset:0;background:rgba(0,0,0,.35)"></div><div style="position:absolute;top:0;right:0;bottom:0;width:300px;background:#fff;padding:16px;box-shadow:-6px 0 24px rgba(0,0,0,.18)"><div class="ft" style="margin-bottom:18px"><h3 style="margin:0">Settings</h3><span style="font-size:24px;line-height:1;color:#484848">×</span></div><h3>Difficulty</h3>' + seg('Near my level','Near my level','Any') + '<h3>Order</h3>' + seg('Mixed','Mixed','As in the text') + '<h3>Languages shown to help me</h3><div class="chips"><span class="ch on">Français</span><span class="ch on">English</span><span class="ch plus">+</span></div></div>'
sheets = {
 '5-write': [
  phone('5K. Write', 'The one writing screen. Nobody else\'s version is shown.', T, bar2('Write') + write('Digeriñ a ra ar<span class="cu"></span>') + help2 + kb()),
  phone('5K, from Play', 'The same screen, with the sentence in the field. The top left leads back to the exercise.', T, bar2('Write', 'Back to<br>Breton practice', '') + write('Digeriñ a ra ar marc\'had da eizh <span class="w">eu<span class="cu"></span></span>.') + help2 + kb()),
  phone('5K, more languages', 'The same screen after "14 more languages": the sentence in each of them.', T, bar2('Write') + write('Digeriñ a ra ar') + '<div class="in" style="margin-top:12px">Find a language</div>' + sup("Français", FR) + sup("English", EN) + sup("Cymraeg", "Mae’r farchnad yn agor am wyth o’r gloch.") + sup("Deutsch", "Der Markt öffnet um acht Uhr.") + sup("Español", "El mercado abre a las ocho.")),
 ],
 '6-judge': [
  phone('6J. Judge', 'The one judging screen. "Write a better one" opens Write on this sentence.', T, bar2('Judge') + judge(thumbs(BR,'+41.1','u') + thumbs(B2,'+12.9','') + thumbs(B3,'−2.3','d'), 'Judge')),
  phone('6J, after Send', 'The same screen. Yours is among the others, with your own vote for it.', T, bar2('Judge') + judge(thumbs(BR,'+31.4','') + thumbs(B2,'+12.9','') + thumbs("Digeriñ a ra ar marc'had da 8 eur. <span class=\"ch on\" style=\"padding:1px 8px;font:500 12px system-ui;vertical-align:2px\">yours</span>",'+9.7','u'), 'Write')),
 ],
 '10-home': [
  phone('10E. Home', '"Any" first: every corpus together. The settings are on the right.', T, homeb),
  phone('10F. Settings', 'A panel from the right, over the home. A tap beside it closes it.', T, homeb + side),
  phone('9C. Yours', 'The third tab. A tap on a sentence opens it in Judge.', T, bar2('Yours') + '<div class="card" style="padding:2px 14px">' + ''.join(f'<div class="rw"><span><span class="mu">{a}</span><br><span style="font:17px/1.4 Georgia,serif">{b}</span><br><span class="mu">{d}</span></span><span class="n {c}">{v}</span></div>' for a,b,v,c,d in [(FR,BR,'+41.1','up','the one shown'),('Il fait encore nuit.',"Noz eo c'hoazh.",'−1.2','dn','another one is shown'),('Merci beaucoup.','Trugarez vras.','+9.7','up','the one shown')]) + '</div>'),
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
}
for name, ph in sheets.items():
    if sys.argv[1:] and name not in sys.argv[1:]: continue
    f = here / f'{name}.html'; f.write_text(f'<!doctype html><meta charset="utf-8"><style>{CSS}</style><div class="row">{"".join(ph)}</div>')
    w = 56 + 375*len(ph) + 28*(len(ph)-1)
    subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless=new','--hide-scrollbars','--force-device-scale-factor=2',f'--window-size={w},800',f'--screenshot={here/name}.png',f.as_uri()],check=True,capture_output=True,timeout=60)

# The flow between the screens, as one picture.
def box(x, y, t, d, c='#fff', b='#c9c9c9'): return f'<g><rect x="{x}" y="{y}" width="210" height="74" rx="14" fill="{c}" stroke="{b}" stroke-width="1.5"/><text x="{x+105}" y="{y+31}" text-anchor="middle" font-size="18" font-weight="600">{t}</text><text x="{x+105}" y="{y+54}" text-anchor="middle" font-size="13" fill="#5a5a5a">{d}</text></g>'
def arrow(p, t='', x=0, y=0, dash=''): return f'<path d="{p}" fill="none" stroke="#0c70dd" stroke-width="2" marker-end="url(#m)" {dash}/>' + (f'<text x="{x}" y="{y}" font-size="13" fill="#0c70dd" text-anchor="middle">{t}</text>' if t else '')
flow = '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="560" font-family="-apple-system,system-ui,sans-serif" fill="#0a0a0a" style="background:#fafafa;border-radius:18px"><defs><marker id="m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="#0c70dd"/></marker></defs><rect x="30" y="180" width="940" height="150" rx="18" fill="#fff" stroke="#d5d5d5" stroke-dasharray="6 5"/>' + ''.join([
  box(395,28,'Home','10E: language, corpus',"#e7f3ff","#1185fe"), box(60,218,'Write','5K'), box(395,218,'Judge','6J'), box(730,218,'Yours','9C'), box(60,410,'Play','the end of an exercise',"#f1f1f1"),
  arrow('M480 102 L480 176','Write or Judge',420,146), arrow('M520 180 L520 106','‹',535,148),
  arrow('M270 240 L391 240','Send',330,232), arrow('M395 272 L274 272','a better one',334,290), arrow('M730 255 L609 255','a sentence',669,246),
  arrow('M140 410 L140 296','is wrong',104,368), arrow('M190 292 L190 406','Back',215,368),
 ]) + '<text x="50" y="203" font-size="13" fill="#5a5a5a">The same bar on top of the three: ‹ · language and corpus · Write, Judge, Yours</text><text x="640" y="432" text-anchor="middle" font-size="14" fill="#484848">After Send, one always arrives in Judge, also when coming from Play.</text><text x="640" y="456" text-anchor="middle" font-size="14" fill="#484848">There: “Write another” or “Judge another”.</text><text x="640" y="480" text-anchor="middle" font-size="14" fill="#484848">From Play, “‹” reads “Back to Breton practice”: the exercise is as it was left.</text></svg>'
if not sys.argv[1:] or '11-flow' in sys.argv[1:]:
    f = here / '11-flow.html'; f.write_text(f'<!doctype html><meta charset="utf-8"><style>{CSS}</style>{flow}')
    subprocess.run(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','--headless=new','--hide-scrollbars','--force-device-scale-factor=2','--window-size=1056,616',f'--screenshot={here}/11-flow.png',f.as_uri()],check=True,capture_output=True,timeout=60)
