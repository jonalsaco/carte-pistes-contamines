#!/usr/bin/env python3
"""Fabrique un faux fichier ouverture_sample.html reproduisant le texte observé sur la page
de la station (format « Ouvert / Open TC TC DE MONTJOIE LAY^08:50→17:00 ⇈ 5% »).
Sert uniquement à tester l'analyseur : ce n'est PAS le HTML réel du site."""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
cat = {c['id']: c for c in json.load(open(os.path.join(HERE, 'catalog.json')))}
geo = open(os.path.join(HERE, '..', 'js', 'geo.js')).read()
geo = json.loads(geo[geo.index('{'):geo.rindex('}')+1])
hours = {l['id']: l['hours'].replace('–', '→') for l in geo['lifts']}
code = {l['id']: l['code'] for l in geo['lifts']}
LABEL = {'open': 'Ouvert / Open', 'closed': 'Fermé / Closed', 'forecast': 'Prévision / Forecast'}
COLOR = {'v': ('V', 'Verte'), 'b': ('B', 'Bleue'), 'r': ('R', 'Rouge'), 'n': ('N', 'Noire')}
# état observé le 22/12/2026 à 08:07 (heure de la page) sur lescontamines.net/ouverture.html
OPEN_LIFTS = {'tc-lay', 'tc-gorge', 'tc-signal', 'tsd-montjoie', 'tc-ruelle', 'tk-ruelle'}
CLOSED_LIFTS = {'tk-loyers', 'tk-telebaby', 'tk-veleray', 'tlc-feux'}
CLOSED_PISTES = {'dahu', 'morgiers', 'verdasses', 'chon-lay', 'chon-gorge', 'grevettaz', 'liaison', 'rebans-bas', 'rebans-haut', 'pres'}
FORECAST_PISTES = {'rhodos'}
rows = ['<h1>Ouverture / Skilift</h1><p>07:19 Next update in 60 seconds</p>']
for sector in ['Village', 'Montjoie', 'Roselette', 'Tierces', 'Hauteluce']:
    rows.append(f'<h2>{sector.upper()}</h2><ul>')
    for l in geo['lifts']:
        if l['sector'] != sector: continue
        s = 'open' if l['id'] in OPEN_LIFTS else 'closed' if l['id'] in CLOSED_LIFTS else 'forecast'
        rows.append(f"<li><span class='st'>{LABEL[s]}</span> <b>{code[l['id']]}</b> <span>{cat[l['id']]['site']}^{hours[l['id']]} ⇈ --</span></li>")
    for p in geo['pistes']:
        if p['sector'] != sector: continue
        s = 'forecast' if p['id'] in FORECAST_PISTES else 'closed' if p['id'] in CLOSED_PISTES else 'open'
        c, w = COLOR[p['level']]
        rows.append(f"<li><span class='st'>{LABEL[s]}</span> <i>{c}</i> {w} <span>{cat[p['id']]['site']}</span></li>")
    rows.append('</ul>')
open(os.path.join(HERE, 'fixtures', 'ouverture_sample.html'), 'w', encoding='utf-8').write(
    '<!doctype html><html><body><script>var x="Ouvert / Open TK FAUX";</script>' + '\n'.join(rows) + '</body></html>')
print('fixture écrite')
