#!/usr/bin/env python3
"""Test de l'analyseur sur le fichier d'exemple. Lancer : python3 scripts/test_parser.py"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_status as u
HERE = os.path.dirname(os.path.abspath(__file__))
cat = json.load(open(os.path.join(HERE, 'catalog.json')))
res, unmatched = u.parse(open(os.path.join(HERE, 'fixtures', 'ouverture_sample.html'), encoding='utf-8').read(), cat)
assert not unmatched, unmatched
assert len(res['pistes']) == 50 and len(res['lifts']) == 25, (len(res['pistes']), len(res['lifts']))
assert res['pistes']['col-rouge'] == 'open' and res['pistes']['col-bleu'] == 'open' and res['pistes']['col-signal'] == 'open'
assert res['pistes']['coins-haut'] == 'open' and res['pistes']['grevettaz'] == 'closed' and res['pistes']['rhodos'] == 'forecast'
assert res['lifts']['tsd-montjoie'] == 'open' and res['lifts']['tk-veleray'] == 'closed' and res['lifts']['tk-telebaby'] == 'closed'
assert res['lifts']['tk-signal'] == 'forecast' and res['lifts']['tc-signal'] == 'open' and res['lifts']['tk-grevettaz'] == 'forecast'
from collections import Counter
print('OK', dict(Counter(res['pistes'].values())), dict(Counter(res['lifts'].values())))
