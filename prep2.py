import json, math, duckdb, hashlib, re
LAT0, LON0, R = 24.6000, 73.7780, 6378137.0
def P(lat, lon): return [round((lon-LON0)*math.pi/180*R*math.cos(LAT0*math.pi/180),1), round(-(lat-LAT0)*math.pi/180*R,1)]
d = json.load(open('app/data.json'))
c = duckdb.connect()
B = []
for (wkt,) in c.execute("select wkt from 'ovt_bld.parquet'").fetchall():
    m = re.match(r'POLYGON \(\((.*?)\)', wkt)
    if not m: continue
    pts = [tuple(map(float, p.split())) for p in m.group(1).split(',')]
    q = [P(la, lo) for lo, la in pts][:-1]
    if len(q) < 3: continue
    # area
    a = abs(sum(q[i][0]*q[(i+1)%len(q)][1]-q[(i+1)%len(q)][0]*q[i][1] for i in range(len(q))))/2
    if a < 12: continue
    B.append([a and round(a)] + [v for p in q for v in p])
d['ob'] = B
cats = {'hospital':'🏥','college_university':'🎓','high_school':'🏫','school':'🏫','preschool':'🏫','specialty_school':'🎓','place_of_learning':'🏫','education':'🎓',
 'hotel':'🏨','resort':'🏨','lodging':'🏨','restaurant':'🍽️','casual_eatery':'🍽️','cafe':'☕','gas_station':'⛽','atm':'🏧','bank':'🏦','gym':'💪',
 'hindu_temple':'🛕','religious_organization':'🛕','temple':'🛕','shopping':'🛍️','grocery_store':'🛒','pharmacy':'💊','food_and_beverage_store':'🛒'}
pl = []
for name, cat, conf, lat, lon in c.execute("select name,cat,conf,lat,lon from 'ovt_places.parquet' where conf>=0.6 and name is not null").fetchall():
    if name.lower().startswith(('oyo home','spot on','stayvista')): continue
    pl.append({'n': name.strip().title() if name.islower() else name.strip(), 'i': cats.get(cat or '', '📍'), 'c': cat or '', 'p': P(lat, lon)})
pl.append({'n': 'St. George (USM) School', 'i': '🏫', 'c': 'high_school', 'p': P(24.5966239, 73.7788582), 'key': 'school'})
d['op'] = pl
d['start'] = P(24.5966239, 73.7788582)
json.dump(d, open('app/data.json', 'w'), separators=(',', ':'))
print(len(B), len(pl))
