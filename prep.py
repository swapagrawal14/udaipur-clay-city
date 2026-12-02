import json,math
d=json.load(open('osm.json'))
LAT0,LON0=24.6000,73.7780
R=6378137.0
def P(lat,lon): return [round((lon-LON0)*math.pi/180*R*math.cos(LAT0*math.pi/180),1), round(-(lat-LAT0)*math.pi/180*R,1)]
roads=[];areas=[];bld=[];pois=[];rail=[];places=[]
W={'trunk':16,'trunk_link':9,'primary':13,'secondary':11,'tertiary':9,'unclassified':7,'residential':5.5,'service':4,'living_street':5,'footway':2,'path':2,'track':3.5,'construction':7}
for e in d['elements']:
    t=e.get('tags',{})
    if e['type']=='node':
        if 'place' in t: places.append({'n':t.get('name'),'p':P(e['lat'],e['lon']),'k':t['place']})
        elif 'name' in t: pois.append({'n':t['name'],'p':P(e['lat'],e['lon']),'k':t.get('amenity') or t.get('tourism')})
        continue
    g=e.get('geometry')
    if not g: 
        if 'center' in e and 'name' in t: pois.append({'n':t['name'],'p':P(e['center']['lat'],e['center']['lon']),'k':t.get('amenity','')})
        continue
    pts=[P(q['lat'],q['lon']) for q in g if q]
    if 'highway' in t:
        hw=t['highway']
        if hw in W: roads.append({'c':hw,'w':W[hw],'n':t.get('name',''),'p':pts,'o':t.get('oneway')=='yes'})
    elif 'railway' in t: rail.append(pts)
    elif 'building' in t:
        h=float(t.get('building:levels',2))*3.4
        bld.append({'p':pts,'h':h,'n':t.get('name','')})
        if 'name' in t:
            cx=sum(p[0] for p in pts)/len(pts);cy=sum(p[1] for p in pts)/len(pts);pois.append({'n':t['name'],'p':[cx,cy],'k':t.get('building')})
    else:
        k=t.get('landuse') or t.get('natural') or t.get('leisure') or t.get('waterway')
        typ='water' if (t.get('natural')=='water' or 'waterway' in t or k=='swimming_pool') else k
        areas.append({'k':typ,'p':pts,'line':'waterway' in t})
        if 'name' in t:
            cx=sum(p[0] for p in pts)/len(pts);cy=sum(p[1] for p in pts)/len(pts);pois.append({'n':t['name'],'p':[cx,cy],'k':k})
json.dump({'roads':roads,'areas':areas,'bld':bld,'pois':pois,'rail':rail,'places':places,'origin':[LAT0,LON0]},open('app/data.json','w'),separators=(',',':'))
xs=[p[0] for r in roads for p in r['p']];ys=[p[1] for r in roads for p in r['p']]
print(len(roads),len(areas),len(bld),len(pois),min(xs),max(xs),min(ys),max(ys))
print([ (p['n'],p['p']) for p in pois])
