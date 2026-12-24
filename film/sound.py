import sys, os, json, math; KIT=os.environ.get('KIT', os.path.join(os.path.dirname(os.path.abspath(__file__)),'kit')); sys.path.insert(0, KIT)
from mix import *; HERE=os.path.dirname(os.path.abspath(__file__)); A=sys.argv[1]; VO=sys.argv[2]; OUT=sys.argv[3]
T,B=times(HERE+'/time.js'); M=Mix(T['end'],A); q=json.load(open(VO+'/trim.json')); V=lambda t,k,**o: M.voice(t,f'{VO}/{k}.wav',*q[k],**o)
F='fx/'
# ---- the recordings, by what they are. (file, attack, from, to)
CLICK=[(F+'mouse_click_1_208204.ogg',a,a-.004,b) for a,b in((.126,.27),(.686,.80),(1.645,1.77),(3.217,3.37))]
KEYS=[(F+'key_single_1_660387.ogg',a,a-.006,a+.13) for a in(1.464,1.831,2.969,4.049,5.511)]
RET=(F+'key_return_2_389512.ogg',.384,.375,.56); RET1=(F+'key_return_1_627647.ogg',.005,0,.183)
W=[(F+'whoosh_fast_1_332003.ogg',.36,.21,.55),(F+'whoosh_fast_2_855787.ogg',.32,.27,.52),(F+'whoosh_fast_3_855732.ogg',.37,.24,.58),(F+'whoosh_fast_4_427979.ogg',4.75,4.71,4.86),(F+'whoosh_fast_5_875462.ogg',2.19,2.10,2.23)]
BOOK=(F+'impact_deep_1_836521.ogg',1.258,1.25,1.46); DEEP=(F+'impact_deep_2_648959.ogg',1.514,1.505,1.69); THUMP=(F+'impact_deep_3_719022.ogg',0,0,.6); TAIKO=(F+'impact_deep_4_207755.ogg',.034,.03,3)
STONE=(F+'crunch_heavy_1_569505.ogg',.001,0,.75); DARK=(F+'crunch_heavy_2_569503.ogg',0,0,.7); GLASS=(F+'crunch_heavy_3_203368.ogg',.01,0,.6)
TICK=(F+'tick_small_1_478197.ogg',.002,0,.062); COIN=(F+'tick_small_2_17502.ogg',.269,.262,.33); DING=(F+'glass_ding_1_189318.ogg',23.533,23.527,24.1); DING2=(F+'glass_ding_2_235726.ogg',20.470,20.463,20.8)
ARC=[(F+'spark_1_396240.ogg',.764,.76,1.03),(F+'spark_1_396240.ogg',1.058,1.05,1.17),(F+'spark_2_256915.ogg',2.087,2.08,2.45)]
CLACK=[(F+'tile_clack_1_197867.ogg',a,a-.01,a+.2) for a in(2.322,5.476,7.431)]; RUN=(F+'tiles_run_1_873306.ogg',5.846,5.84,7.45); LOCK=[(F+'lock_ratchet_1_678251.ogg',a,a-.005,a+.1) for a in(.728,.855,1.014,1.129)]
POP=[(F+'pop_label_1_202230.ogg',.194,.188,.33),(F+'pop_label_2_664872.ogg',.171,.165,.23),(F+'pop_label_3_784918.ogg',.028,.02,.075)]; LATCH=(F+'latch_snap_1_876257.ogg',.401,.39,.45); SWITCH=(F+'switch_1_440499.ogg',.136,.13,.21); SHUT=(F+'camera_shutter_1_61059.ogg',.042,.035,.44)
RISE=(F+'riser_1_674291.ogg',2.777,1.87,2.777); SLIDE=(F+'whoosh_rise_1_464302.ogg',1.135,.27,1.42); LAMP=(F+'hum_power_up_1_531063.ogg',1.588,1.58,3.2); PROJ=F+'projector_2_569532.ogg'
P=lambda t,s,level=-16,**o: M.play(t,*s,level=level,**o)
def clean_hit(t,low=-7,gap=.075,top=CLICK[0],body=BOOK,**o): M.hit(t,gap,o.get('duck',5)); P(t,top,-9,wet=.05,what='CLICK'); P(t,body,o.get('body_db',-9),what='HIT'); P(t,THUMP,-12,fade=.3); M.boom(t,level=low)
# ---- music: the track's own stop sits under the dive, its drop on the logo
M.music(A+'/music/MTA.mp3',50.54,T['bar'],rate=97.5/95,a=0,b=T['lock']+.02,level=-19.5,fade_out=.03)
# ---- 1. send it: the real taps, then the reel crosses to the chat
P(T['share'],TICK,-15,pan=.2); P(T['share']+.06,W[4],-20,pan=.1,rate=.8,what='sheet'); P(T['pick'],TICK,-12,rate=.9); P(T['pick']+.01,POP[2],-15,what='picked')
M.hit(T['send1'],.05,2); P(T['send1'],CLICK[0],-10,wet=.04,what='SEND'); P(T['send1'],THUMP,-17,fade=.25); P(T['send1']+.12,W[3],-19); P(T['drop']+.34,W[0],-10,rate=.85,wet=.2,what='reel flies'); P(T['land'],RISE,-18,rate=2.2,fade=.004)
M.hit(T['land'],.05,5); P(T['land'],BOOK,-8,wet=.15,what='LANDS'); P(T['land'],THUMP,-11,fade=.3); M.boom(T['land'],100,40,.6,-7)
for i,k in enumerate(('r1','r2','r3','r4')): P(T[k],POP[0],-13,rate=.85+.05*i,pan=-.1,what='message')
P(T['r4']+.03,DING,-16,fade=.35); P(T['wide']+.3,W[1],-14,pan=.4,what='to the Mac'); P(T['click'],CLICK[1],-10,wet=.04,what='CLICK'); P(T['dive']-.08,W[2],-11,rate=.8,wet=.2,what='dive'); M.gap(T['dive']-.02,T['lit']-.01)
# ---- 2. the mark
P(T['lit'],W[4],-20,rate=.8); P(T['bar'],RISE,-15,rate=2.4,fade=.004)
M.hit(T['bar'],.03,0); P(T['bar'],DARK,-9,wet=.2,what='BAR'); P(T['bar'],DEEP,-8); M.boom(T['bar'],100,40,.7,-6); P(T['title']-.03,W[1],-15,pan=-.4)
GOAL,N=17,23
def roll(t):
    a=(t-T['title'])*2.1+1.2
    if t<T['spin']: return a
    a0=(T['spin']-T['title'])*2.1+1.2; u=min(1,max(0,(t-T['spin'])/(T['choose']-.16-T['spin']))); io=lambda x:4*x**3 if x<.5 else 1-(-2*x+2)**3/2; return a0+(GOAL+N-a0)*(io(min(1,u*.75))/io(.75))
last=round(roll(T['title'])); tt=T['title']
while tt<T['choose']-.05: # one tick for every name that passes
    tt+=.004; r=round(roll(tt))
    if r!=last: P(tt,TICK,-24 if tt<T['spin'] else -20,pan=.3 if tt<T['spin'] else .1,rate=1.1,what='name passes'); last=r
P(T['choose'],CLICK[2],-9,wet=.05,what='CLICK'); P(T['claim']+.03,W[4],-19); P(T['under']+.28,SLIDE,-21,rate=3.2,what='underline')
# ---- 3. one command
P(T['term']-.02,W[2],-13,pan=-.2)
M.gap(T['type'],T['type']+.27,fx=False)
import random; R=random.Random(4); n=0; tt=T['type']+.02
while tt<T['typed']: P(tt,KEYS[n%5],-17+R.uniform(-3,1),pan=.15*math.sin(n),rate=R.uniform(.94,1.1),wet=.06,what='key'); n+=1; tt+=.054+R.uniform(-.012,.016)
clean_hit(T['enter'],-6,top=RET,body=BOOK); P(T['enter']+.15,W[0],-14)
for i in range(6): P(T['rows']+i*.154,TICK,-14,pan=-.3,rate=.95+.03*i,what='line')
P(T['login']-.08,W[2],-13,rate=.85,wet=.15,pan=.3,what='to Chrome')
# ---- 4. sign in, code, its own name and picture
for a,n in (('user',12),('pass',10)):
    for i in range(0,n,2): P(T[a]+i*.042,KEYS[(i//2)%5],-20+R.uniform(-2,1),rate=R.uniform(.95,1.1),pan=.15,what='key')
P(T['press']-.3,W[3],-19); clean_hit(T['press'],-8); P(T['code']-.12,W[0],-14,pan=-.3,what='back')
for i in range(6): t=T['code1']+i*T['codeStep']; P(t-.14,W[3],-24,pan=-.2+.1*i,rate=1.1,what='digit flies'); P(t,KEYS[i%5],-11,rate=.92+.03*i,pan=.2,what='DIGIT'); P(t,THUMP,-19,fade=.25)
P(T['send'],CLICK[2],-11,what='SEND'); P(T['send']+.03,POP[0],-12,pan=.2); P(T['conn'],POP[0],-10,rate=.8,pan=-.1); P(T['conn']+.03,DING,-16,fade=.35); P(T['name']-.45,W[1],-17,what='closer')
for i in range(6): P(T['name']-.28+i*.045,KEYS[i%5],-21,rate=1.05,what='erase')
for i in range(6): P(T['name']+.03+i*.05,KEYS[(i+2)%5],-15,rate=.98,what='types Claude')
P(T['face']-.1,W[4],-15,rate=.85,what='turns over'); P(T['face'],LATCH,-10,what='PICTURE'); P(T['face'],THUMP,-13,fade=.3); P(T['face']+.01,DING,-13,fade=.4,wet=.2); P(T['sys'],TICK,-15); P(T['sys']-.1,W[3],-19)
P(T['reel']-.08,W[0],-11,pan=.4,rate=.9); M.hit(T['reel'],.05,4); P(T['reel'],BOOK,-8,what='REEL'); P(T['reel'],THUMP,-10,fade=.3); M.boom(T['reel'],90,42,.5,-9); P(T['onit'],POP[0],-12,rate=.8,pan=-.1); P(T['open']-.06,CLICK[3],-10,wet=.05,what='CLICK'); P(T['open']+.2,W[2],-11,rate=.75,wet=.2,what='dive')
# ---- 5. inside the reel
f0=T['field']; M.play(f0+.1,PROJ,.4,.3,3.2,level=-25,fade=.5,attack=.3,wet=.1,what='projector'); M.boom(f0,70,38,.9,-11)
for k in range(3): P(f0+.18+k*.62,RUN,-15-k*1.5,pan=(-.4,.1,.5)[k],rate=(1.25,1.1,1.35)[k],fade=.4,wet=.2,what='tiles turn')
for k in range(26): t=f0+.12+2.2*(k/26)**1.1; P(t,CLACK[k%3],-23+4*math.sin(k*1.7),pan=-.6+1.2*(k/26),rate=.9+.4*R.random(),what='tile')
P(f0+.35,W[0],-15,pan=-.3,rate=.7); P(f0+1.5,W[2],-16,pan=.3,rate=.65)
M.hit(T['gold'],.075,5); P(T['gold'],SHUT,-9,what='FOUND'); P(T['gold'],DING,-10,fade=.35,wet=.25); P(T['gold'],DEEP,-10); M.boom(T['gold'],90,44,.5,-9); P(T['plunge']-.07,W[2],-11,rate=.85,what='dive')
# ---- 6. find, check, install
for i in (0,1,2): P(T['scan']+i*.28,TICK if i else SWITCH,-14,pan=.2,what='next'); P(T['scan']+i*.28-.03,W[3],-23)
P(T['match'],LATCH,-9,what='MATCH'); P(T['match'],DING2,-14); P(T['match'],THUMP,-13,fade=.3); P(T['match']+.08,POP[0],-14,pan=.2); P(T['scan']-.02,POP[1],-14,pan=.4,what='notification'); P(T['c1']-.18,POP[1],-14,pan=.4,what='notification'); P(T['inst']+.38,POP[1],-13,pan=.4,what='notification'); P(T['doc']-.02,W[1],-13,pan=.4)
for k in ('c1','c2'): P(T[k]+.4,SLIDE,-21,rate=1.9,pan=-.1,what='sweep')
for t in (T['c1']+.55,T['ok2']): P(t,BOOK,-15,rate=1.15,what='STAMP'); P(t,LATCH,-15,pan=.3); P(t+.02,DING2,-18,pan=.3)
P(T['move']+.12,W[0],-13,pan=.2,rate=.9); P(T['inst'],RISE,-16,rate=1.9,fade=.09); clean_hit(T['inst'],-5,top=LATCH,body=BOOK); P(T['inst']+.03,DING,-11,fade=.4,wet=.3); P(T['done']-.06,W[2],-12,rate=.85,what='dive')
# ---- 7. it asks. then home
P(T['ask']+.12,W[1],-17); P(T['ask']+.27,POP[0],-12,rate=.8,pan=-.2); P(T['typeNo']-.12,W[3],-19); P(T['typeNo'],KEYS[0],-11); P(T['typeNo']+.13,KEYS[2],-11)
clean_hit(T['no'],-8); P(T['no']+.03,POP[0],-13,pan=.3); P(T['no']+.62,POP[0],-13,rate=.8,pan=-.3); P(T['out']+.25,W[2],-13,rate=.65,wet=.2); P(T['lock'],RISE,-13,rate=1.25,fade=.004); P(T['lock']-.14,W[0],-11,rate=.7)
M.hit(T['lock'],.06,0); P(T['lock'],TAIKO,-7,fade=1.2,wet=.35,what='END'); P(T['lock'],BOOK,-9); M.boom(T['lock'],90,38,1.1,-6); P(T['lock']+.01,DING,-12,fade=.4,wet=.5,rate=.75); P(T['lock']+.02,DING2,-17,rate=.5,fade=.3,wet=.5); P(T['url'],W[4],-24)
# the drop chord once more, left to ring
x=speed(load(A+'/music/MTA.mp3')[int(50.53*SR):int(51.25*SR)],97.5/95); x[-int(.35*SR):]*=np.linspace(1,0,int(.35*SR))[:,None]; tail=fftconvolve(x,room(3.2,5000,3),axes=0)[:int(2.85*SR)]; tail*=np.linspace(1,0,len(tail))[:,None]**.7; x=np.pad(x,((0,len(tail)-len(x)),(0,0)))*.9+tail*.55; M._add(M.mus,x*db(-15)/np.sqrt((x[:SR]**2).mean()),T['lock'])
# ---- voices
V(.12,'you_1',level=-17,pan=-.12); V(T['r1']-.01,'claude_1',level=-16,pan=.15); V(4.74,'you_2',level=-17,pan=-.12)
# Cody's reads follow the picture cues. Keep a clear gap before each main hit.
narration = [
    (T['title'] - .055, -16),
    (T['choose'] + .14, -15.5),
    (T['enter'] + .225, -16),
    (T['login'] + .24, -16),
    (T['code1'] - .12 - q['narrator_5'][1], -15.5),
    (T['name'] - 1.08, -15.5),
    (T['reel'] - 1.49, -16),
    (T['field'] + .36, -15),
    (T['match'] - 1.53, -15.5),
    (T['doc'] - .10, -16),
    (T['inst'] - 1.50, -16),
    (T['no'] - .14 - q['narrator_11'][1], -15.5),
    (T['lock'] + .50, -13),
]
activity = np.zeros(M.n)
NAMES = ['narrator_1', 'narrator_2', 'narrator_3', 'narrator_4', 'narrator_5', 'narrator_name', *(f'narrator_{i}' for i in range(6, 13))]
for key, (start, level) in zip(NAMES, narration):
    V(start, key, level=level)
    # Ease into a small midrange cut on the backing tracks just before each line.
    first = round((start - .065) * SR)
    last = round((start + q[key][1] + .12) * SR)
    t = np.arange(first, last) / SR - start
    envelope = np.interp(t, [-.065, 0, q[key][1], q[key][1] + .12], [0, 1, 1, 0])
    activity[first:last] = np.maximum(activity[first:last], envelope)

# Cody has a strong upper midrange. Soften it without dulling the consonants.
first_word = round((narration[0][0] - .05) * SR)
M.vo[first_word:] -= .28 * band(M.vo[first_word:], 940, 3100, 3)
M.fx -= band(M.fx, 1400, 6400, 2) * (.42 * activity[:, None])
M.mus -= band(M.mus, 1100, 5300, 2) * (.24 * activity[:, None])
# Let the impact land, then lower the chord and drum under the name.
brand = round(T['lock'] * SR)
M.mus[brand:] *= db(-4 * activity[brand:, None])
M.fx[brand:] *= db(-3 * activity[brand:, None])
M.render(OUT, peak=-1.7, stems=os.environ.get('STEMS'))
print(len(M.log), 'sounds placed')
with open(OUT + '.json', 'w') as log:
    json.dump(sorted(M.log), log)
