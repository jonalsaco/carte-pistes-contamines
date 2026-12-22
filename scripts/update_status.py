#!/usr/bin/env python3
"""Relève l'état des pistes et remontées sur la page « Ouverture » de la station
et écrit data/status.json.

    python3 scripts/update_status.py --out data/status.json
    python3 scripts/update_status.py --file scripts/fixtures/ouverture_sample.html --out /tmp/s.json

Statuts : open (Ouvert), forecast (Prévision : ouverture prévue), closed (Fermé).
Bibliothèque standard uniquement. Code de sortie 2 si la page n'a pas pu être lue
correctement : le fichier existant n'est alors PAS modifié.
"""
import argparse, datetime, json, os, re, sys, unicodedata, urllib.request
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
URL = os.environ.get('STATUS_URL', 'https://www.lescontamines.net/ouverture.html')
MIN_RATIO = 0.9           # part minimale du catalogue retrouvée sur la page
STATUS = {'OUVERT': 'open', 'FERME': 'closed', 'PREVISION': 'forecast', 'HORS SAISON': 'closed'}
LEVELS = ('VERTE ', 'BLEUE ', 'ROUGE ', 'NOIRE ')


def norm(s):
    s = unicodedata.normalize('NFKD', s.replace('\xa0', ' '))
    s = ''.join(c for c in s if not unicodedata.combining(c)).upper()
    return re.sub(r'\s+', ' ', s).strip()


class Items(HTMLParser):
    """Lit les lignes <li class='ouverture'> : le statut est le « title » de l'icône
    d'identifiant list…, le nom est le texte qui suit, jusqu'à la balise <sup>."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.items, self.cur = [], None
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'li' and 'ouverture' in (a.get('class') or '').split():
            self.cur = dict(status='', kind=None, name='', done=False)
            self.items.append(self.cur)
        elif self.cur is None:
            return
        elif tag == 'img' and (a.get('id') or '').startswith('list'):
            self.cur['status'] = a.get('title') or ''
            self.cur['kind'] = 'piste' if 'iconPiste' in (a.get('class') or '') else 'lift'
        elif tag == 'sup':
            self.cur['done'] = True
    def handle_endtag(self, tag):
        if tag == 'li': self.cur = None
    def handle_data(self, data):
        if self.cur is not None and not self.cur['done']: self.cur['name'] += data


def parse(html, catalog):
    ids = {(c['kind'], norm(n)): c['id'] for c in catalog for n in [c['site']] + c.get('alt', [])}
    p = Items(); p.feed(html)
    result, unmatched = {'pistes': {}, 'lifts': {}}, []
    for it in p.items:
        status = STATUS.get(norm(it['status'].split('/')[0]))
        name = norm(it['name'])
        if it['kind'] == 'piste' and name.startswith(LEVELS):
            name = name.split(' ', 1)[1]
        key = ids.get((it['kind'], name))
        if status and key:
            result[it['kind'] + 's'][key] = status
        else:
            unmatched.append(f"{it['status']} | {name}"[:60])
    return result, unmatched


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(HERE, '..', 'data', 'status.json'))
    ap.add_argument('--file', help='lire un fichier HTML local au lieu de télécharger')
    ap.add_argument('--url', default=URL)
    a = ap.parse_args()
    catalog = json.load(open(os.path.join(HERE, 'catalog.json')))
    if a.file:
        html = open(a.file, encoding='utf-8').read()
    else:
        req = urllib.request.Request(a.url, headers={'User-Agent': 'Mozilla/5.0 (carte-pistes-contamines)'})
        html = urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'replace')
    res, unmatched = parse(html, catalog)
    found = len(res['pistes']) + len(res['lifts'])
    print(f"{found}/{len(catalog)} éléments reconnus ({len(res['pistes'])} pistes, {len(res['lifts'])} remontées)")
    for u in unmatched: print('  non reconnu :', u, file=sys.stderr)
    missing = [c['site'] for c in catalog if c['id'] not in res['pistes'] and c['id'] not in res['lifts']]
    if missing: print('  absents de la page :', ', '.join(missing[:12]) + (' …' if len(missing) > 12 else ''), file=sys.stderr)
    if found < len(catalog)*MIN_RATIO:
        print('Page illisible ou structure modifiée : fichier inchangé.', file=sys.stderr); sys.exit(2)
    out = dict(updated=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
               source=a.url if not a.file else 'fichier local', **res)
    tmp = a.out + '.tmp'
    json.dump(out, open(tmp, 'w'), ensure_ascii=False, indent=1)
    os.replace(tmp, a.out)


if __name__ == '__main__':
    main()
