import re,html,json,sys,subprocess,time,os
from concurrent.futures import ThreadPoolExecutor
season,listfile,out=sys.argv[1:4]
d=json.load(open(listfile))
base=f"https://results.hyrox.com/{season}/"
cache=out+'.cache'; os.makedirs(cache,exist_ok=True)
def clean(h): return re.sub(r'\s+',' ',html.unescape(re.sub('<[^>]+>',' | ',h)))
def fetch(row):
    fn=os.path.join(cache,row['idp']+'.html')
    if os.path.exists(fn) and os.path.getsize(fn)>20000: return open(fn).read()
    for t in range(5):
        r=subprocess.run(["curl","-s","-L","--max-time","40",base+row['href']],capture_output=True,text=True)
        if r.returncode==0 and 'Workout summary' in r.stdout:
            open(fn,'w').write(r.stdout); time.sleep(0.3); return r.stdout
        time.sleep(3+t*4)
    return None
def tsec(s):
    if not s or not re.match(r'^\d\d:\d\d:\d\d$',s): return None
    h,m,x=map(int,s.split(':')); return h*3600+m*60+x
def parse(row):
    h=fetch(row)
    if h is None: return {**row,"err":"fetch"}
    t=clean(h)
    s=t[t.find('Workout summary | | This'):t.find('Race replay | | This')]
    cells=[c.strip() for c in s.split('|')]
    cells=[c for c in cells if c]
    res={}
    i=0
    names=["Running 1","1000m SkiErg","Running 2","50m Sled Push","Running 3","50m Sled Pull","Running 4","80m Burpee Broad Jump","Running 5","1000m Row","Running 6","200m Farmers Carry","Running 7","100m Sandbag Lunges","Running 8","Wall Balls","Roxzone Time","Run Total","Best Run Lap"]
    for n in names:
        if n in cells:
            k=cells.index(n); v=cells[k+1]; p=cells[k+2] if k+2<len(cells) else ''
            res[n]=(tsec(v), int(p) if p.isdigit() else None)
        else: res[n]=(None,None)
    m=re.search(r'Member 1 \| \| (.*?) \| \|',t); m2=re.search(r'Member 2 \| \| (.*?) \| \|',t)
    dq=re.search(r'Disqual Reason \| \| \| (.*?) \|',t)
    pen=re.search(r'\*Penalty \| \| \| (.*?) \|',t)
    rk=re.search(r'Rank \(M/W\) \| \| (\S+) \|',t)
    return {**row,"m1":m and m.group(1),"m2":m2 and m2.group(1),"dq":dq and dq.group(1),"pen":pen and pen.group(1),"rankMW":rk and rk.group(1),"splits":res}
with ThreadPoolExecutor(4) as ex:
    out_rows=[];n=0
    for r in ex.map(parse,d['rows']):
        out_rows.append(r); n+=1
        if n%100==0: print(n,file=sys.stderr,flush=True)
json.dump({"total":d['total'],"rows":out_rows},open(out,'w'),ensure_ascii=False)
print("done",sum(1 for r in out_rows if r.get('err')),"errors",file=sys.stderr)
