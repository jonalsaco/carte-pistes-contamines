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
STATUS = {'OUVERT': 'open', 'FERME': 'closed', 'PREVISION': 'forecast'}
STATUS_RE = re.compile(r'(OUVERT|FERME|PREVISION)\s*/\s*(?:OPEN|CLOSED|FORECAST)')
PISTE_RE = re.compile(r'^[VBRN]\s+(VERTE|BLEUE|ROUGE|NOIRE)\s+')
LEVEL = {'VERTE': 'v', 'BLEUE': 'b', 'ROUGE': 'r', 'NOIRE': 'n'}


def norm(s):
    s = unicodedata.normalize('NFKD', s.replace('\xa0', ' '))
    s = ''.join(c for c in s if not unicodedata.combining(c)).upper()
    return re.sub(r'\s+', ' ', s).strip()


class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.skip = [], 0
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'noscript'): self.skip += 1
        self.parts.append(' ')
    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'noscript'): self.skip = max(0, self.skip-1)
        self.parts.append(' ')
    def handle_data(self, data):
        if not self.skip: self.parts.append(data)


def page_text(html):
    p = Text(); p.feed(html)
    return norm(' '.join(p.parts))


def starts_with_name(rest, name):
    return rest.startswith(name) and (len(rest) == len(name) or not rest[len(name)].isalnum())


def parse(html, catalog):
    text = page_text(html)
    pistes = {(c['level'], norm(n)): c['id'] for c in catalog if c['kind'] == 'piste' for n in [c['site']] + c.get('alt', [])}
    lifts = {norm(c['site']): c['id'] for c in catalog if c['kind'] == 'lift'}
    lift_names = sorted(lifts, key=len, reverse=True)
    parts = STATUS_RE.split(text)       # [avant, statut, bloc, statut, bloc, ...]
    result, unmatched = {'pistes': {}, 'lifts': {}}, []
    for i in range(1, len(parts)-1, 2):
        status, chunk = STATUS[parts[i]], parts[i+1].strip()
        m = PISTE_RE.match(chunk)
        if m:
            level, rest = LEVEL[m.group(1)], chunk[m.end():]
            cands = [n for (lv, n) in pistes if lv == level and starts_with_name(rest, n)]
            if cands:
                result['pistes'][pistes[(level, max(cands, key=len))]] = status; continue
        else:
            tails = [chunk] + ([chunk.split(' ', 1)[1]] if ' ' in chunk else [])
            hit = next((n for n in lift_names for t in tails if starts_with_name(t, n)), None)
            if hit:
                result['lifts'][lifts[hit]] = status; continue
        unmatched.append(chunk[:60])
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
