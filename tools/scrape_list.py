import re,html,json,sys,subprocess,time
season,group,event,out=sys.argv[1:5]
base=f"https://results.hyrox.com/{season}/"
def get(params):
    args=["curl","-s","-L","--max-time","40","-G",base]
    for k,v in params.items(): args+=["--data-urlencode",f"{k}={v}"]
    for t in range(4):
        r=subprocess.run(args,capture_output=True,text=True)
        if r.returncode==0 and 'list-group' in r.stdout: return r.stdout
        time.sleep(2+t*3)
    raise SystemExit("fetch failed")
rows=[];page=1;total=None
while True:
    h=get({"pid":"list","event_main_group":group,"event":event,"search[sex]":"M","num_results":"100","page":str(page)})
    if total is None: total=int(re.search(r'(\d+) Results',h).group(1))
    items=h.split('<li class=" ')[1:]
    for it in items:
        if 'list-group-item row' not in it[:60]: continue
        f=lambda c: (lambda m: html.unescape(re.sub('<[^>]+>','',m.group(1))).strip() if m else None)(re.search(r'class="[^"]*'+c+r'[^"]*"[^>]*>(?:<div[^>]*>[^<]*</div>)?(.*?)</(?:div|h4)>',it,re.S))
        a=re.search(r'href="([^"]*idp=([^&"]+)[^"]*)"',it)
        rows.append({"place":f('place-primary'),"ageplace":f('place-secondary'),"names":f('type-relay_member'),
          "age":f('type-age_class'),"total":f('type-time"'),"idp":a.group(2) if a else None,"href":html.unescape(a.group(1)) if a else None})
    print(page,len(rows),total,file=sys.stderr)
    if len(rows)>=total or not items or len(rows)>=int(__import__("os").environ.get("MAXROWS","999999")): break
    page+=1; time.sleep(1)
json.dump({"total":total,"rows":rows},open(out,"w"),ensure_ascii=False,indent=0)
