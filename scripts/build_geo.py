#!/usr/bin/env python3
"""Génère js/geo.js et scripts/catalog.json à partir des tracés recalés sur le plan.
Usage : python3 scripts/build_geo.py <geo_snapped.json>
Les coordonnées sont en pixels du plan (1920 x 1080)."""
import json, math, sys, os
src = sys.argv[1] if len(sys.argv) > 1 else 'geo_snapped.json'
g = json.load(open(src))
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

SITE_PISTES = {
 'dahu':'DAHU','morgiers':'LES MORGIERS','verdasses':'VERDASSES','foyeres':'LES FOYERES','ecureuils':'ECUREUILS',
 'montjoie':'LA MONTJOIE','variante':'LA VARIANTE','village':'VILLAGE','jonction':'JONCTION','joux':'LA JOUX',
 'chon-lay':'CHON LAY','chon-gorge':'CHON GORGE','signal':'SIGNAL','col-signal':'COL SIGNAL','boulevard':'BOULEVARD',
 'combe':'LA COMBE','chamois':'LES CHAMOIS','fredze':'FREDZE','gentianes':'GENTIANES','bretelle':'LA BRETELLE',
 'col-rouge':'COL','buche':'LA BUCHE','olympique':'OLYMPIQUE','tobogan':'TOBOGAN','coins-haut':'LES COINS HAUT',
 'coins-bas':'LES COINS BAS','monument':'MONUMENT','ludopark':'LUDOPARK','tierces':'LES TIERCES','nant-rouge':'NANT ROUGE',
 'besoens':'LES BESOENS','bartavelle':'BARTAVELLE','aiguille':'AIGUILLE','rhodos':'LES RHODOS','croche':'LA CROCHE',
 'grevettaz':'LA GREVETTAZ','liaison':'LIAISON','rebans-haut':'REBANS HAUT','rebans-bas':'REBANS BAS',
 'route-col-ruelle':'ROUTE COL RUELLE','la-ruelle':'LA RUELLE','croix':'LA CROIX','col-bleu':'LE COL','choucas':'LES CHOUCAS',
 'belleville':'BELLEVILLE','bouquetins':'BOUQUETINS','marmottes':'LES MARMOTTES','plans':'LES PLANS','choton':'CHOTON','pres':'LES PRES'}
SITE_LIFTS = {
 'tk-loyers':'TK DES LOYERS','tk-telebaby':'TELEBABY','tc-lay':'TC DE MONTJOIE LAY','tc-gorge':'TC DE LA GORGE',
 'tc-signal':'TC DU SIGNAL','tsd-montjoie':'TSD DE MONTJOIE','tk-foyeres':'TK DES FOYERES','tsd-olympique':'TSD OLYMPIQUE',
 'tsd-buche':'TSD BUCHE CROISEE','tk-signal':'TK DU SIGNAL','tk-roselette':'TK DE ROSELETTE','tk-pierres':'TK PIERRE BLANCHE',
 'tsd-tierces':'TSD DES TIERCES','tsd-nantrouge':'TSD DE NANT ROUGE','ts-jonction':'TS DE JONCTION','ts-aiguille':'TS AIGUILLE CROCHE',
 'tk-monument':'TK DU MONUMENT','tk-grevettaz':'TK DE LA GREVETTAZ','tk-veleray':'TK DU VELERAY','tlc-feux':'TLC DES FEUX',
 'tc-ruelle':'TC DE LA RUELLE','tsd-col':'TSD DU COL','tk-ruelle':'TK DE LA RUELLE','tk-choton':'TK DU CHOTON','tk-plan':'TK DU PLAN'}
NAMES = {'ecureuils':'Écureuils','fredze':'Frédzé','buche':'La Bûche','col-rouge':'Col','col-bleu':'Le Col','chon-lay':'Chon Lay',
 'chon-gorge':'Chon Gorge','ludopark':'Ludo-Park','pres':'Les Prés','foyeres':'Les Foyères','route-col-ruelle':'Route Col-Ruelle',
 'la-ruelle':'La Ruelle','tobogan':'Tobogan','combe':'La Combe','montjoie':'La Montjoie','variante':'La Variante',
 'joux':'La Joux','croche':'La Croche','grevettaz':'La Grevettaz','nant-rouge':'Nant Rouge','coins-haut':'Les Coins Haut',
 'coins-bas':'Les Coins Bas','tierces':'Les Tierces','rhodos':'Les Rhodos','besoens':'Les Besoens','bartavelle':'Bartavelle',
 'rebans-haut':'Rebans Haut','rebans-bas':'Rebans Bas','col-signal':'Col-Signal','bretelle':'La Bretelle','chamois':'Les Chamois'}
CODE = {'Téléski':'TK','Télécabine':'TC','Télésiège débrayable':'TSD','Télésiège':'TS','Télécorde':'TLC'}

def length(seg): return sum(math.hypot(b[0]-a[0], b[1]-a[1]) for a, b in zip(seg, seg[1:]))
def point_at(seg, frac):
    target = length(seg)*frac; acc = 0
    for a, b in zip(seg, seg[1:]):
        d = math.hypot(b[0]-a[0], b[1]-a[1])
        if acc+d >= target and d > 0:
            t = (target-acc)/d; return [round(a[0]+(b[0]-a[0])*t, 1), round(a[1]+(b[1]-a[1])*t, 1)]
        acc += d
    return seg[-1]

out_p, out_l, cat = [], [], []
for p in g['pistes']:
    longest = max(p['segs'], key=length)
    xs = [x for s in p['segs'] for x, _ in s]; ys = [y for s in p['segs'] for _, y in s]
    out_p.append(dict(id=p['id'], name=NAMES.get(p['id'], p['name']), level=p['level'], sector=p['sector'],
        segs=p['segs'], anchor=point_at(longest, .5), bbox=[min(xs), min(ys), max(xs), max(ys)]))
    cat.append(dict(id=p['id'], kind='piste', level=p['level'], site=SITE_PISTES[p['id']], **({'alt': ['LIGNE BLEUE']} if p['id'] == 'ludopark' else {})))
for l in g['lifts']:
    longest = max(l['segs'], key=length)
    xs = [x for s in l['segs'] for x, _ in s]; ys = [y for s in l['segs'] for _, y in s]
    out_l.append(dict(id=l['id'], name=l['name'], type=l['kind'], code=CODE[l['kind']], sector=l['sector'], hours=l['hours'],
        segs=l['segs'], anchor=point_at(longest, .5), bbox=[min(xs), min(ys), max(xs), max(ys)]))
    cat.append(dict(id=l['id'], kind='lift', site=SITE_LIFTS[l['id']]))
geo = dict(w=1920, h=1080, sectors=['Village', 'Montjoie', 'Roselette', 'Tierces', 'Hauteluce'], pistes=out_p, lifts=out_l)
with open(os.path.join(root, 'js/geo.js'), 'w') as f:
    f.write('/* Tracés des pistes et remontées, en pixels du plan (plan.jpg, 1920 x 1080).\n   Généré par scripts/build_geo.py — ne pas éditer à la main. */\nwindow.GEO = ')
    json.dump(geo, f, ensure_ascii=False, separators=(',', ':')); f.write(';\n')
json.dump(cat, open(os.path.join(root, 'scripts/catalog.json'), 'w'), ensure_ascii=False, indent=1)
print(len(out_p), 'pistes', len(out_l), 'remontées', os.path.getsize(os.path.join(root, 'js/geo.js'))//1024, 'Ko')
