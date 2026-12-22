# Carte des pistes — Les Contamines-Montjoie

Carte interactive posée sur le plan des pistes : statut de chaque piste et remontée (ouverte, prévue, fermée),
filtres (statut, niveau, secteur, recherche), mise en avant de pistes, météo à trois altitudes.

Site statique : HTML, CSS et JavaScript, sans framework ni compilation.

## Mettre en ligne (GitHub Pages, gratuit)

1. Crée un dépôt GitHub et envoie-y tout le dossier (branche `main`).
2. Dans **Settings > Pages**, choisis **Source : GitHub Actions**.
3. Onglet **Actions** : lance « Mise à jour des statuts et publication » avec *Run workflow*.
   Le site apparaît à l'adresse affichée à la fin du job.

Ensuite, le workflow relève la page d'ouverture de la station toutes les 15 minutes (6 h à 19 h, heure de Paris)
et republie le site avec les nouveaux statuts. Pour changer la fréquence : ligne `cron` du fichier
`.github/workflows/update-status.yml` (heures en UTC).

À savoir : GitHub peut retarder les exécutions planifiées de quelques minutes, et les désactive après
60 jours sans activité dans un dépôt public (un clic pour les réactiver).

## Ce qui se met à jour tout seul

| Donnée | Source | Fréquence |
|---|---|---|
| Statuts pistes et remontées | `lescontamines.net/ouverture.html`, via `scripts/update_status.py` | toutes les 15 min |
| Météo (3 altitudes, 7 jours) | API Open-Meteo, appelée par le navigateur | à chaque ouverture, puis toutes les 30 min |
| Neige au sol | `data/weather.json` (à éditer à la main) | manuelle |

Le bandeau en haut indique l'âge des statuts. Au-delà de 6 h, un message invite à vérifier sur le site officiel.
Si Open-Meteo est injoignable, la météo de `data/weather.json` s'affiche avec sa date.

## Point à vérifier au premier lancement

`update_status.py` lit le **texte** de la page d'ouverture (« Ouvert / Open », « Fermé / Closed », « Prévision / Forecast »,
puis niveau et nom). Il a été testé sur un fichier d'exemple qui reproduit ce texte, pas sur le HTML réel du site.
Si le premier job échoue, regarde son journal : le script liste les éléments non reconnus. Cas probables :

- la page remplit sa liste par JavaScript : ouvre l'onglet *Réseau* des outils du navigateur, repère la requête qui renvoie les statuts,
  puis passe son adresse dans la variable `STATUS_URL` du workflow ;
- un nom a changé : ajoute-le dans `scripts/build_geo.py` (dictionnaires `SITE_PISTES` et `SITE_LIFTS`, champ `alt` possible) puis relance-le.

Test local : `python3 scripts/test_parser.py` puis `python3 scripts/update_status.py --out /tmp/s.json`.

## Essayer en local

```
python3 -m http.server 8000
```
puis ouvre http://localhost:8000 (l'ouverture directe du fichier ne marche pas : le navigateur bloque la lecture des JSON).

## Structure

```
index.html            page
css/style.css         styles
js/app.js             carte, filtres, liste, fiche, météo (affichage)
js/weather.js         météo : Open-Meteo, sinon data/weather.json
js/geo.js             tracés des pistes et remontées (généré)
data/status.json      statuts (écrasé par le workflow)
data/weather.json     météo de repli et neige au sol
plan.jpg              plan des pistes
scripts/              relevé des statuts, générateur de tracés, tests
.github/workflows/    actualisation automatique
```

## Remarques

- Le plan des pistes appartient à la station et à son prestataire : pour un site public, demande leur accord.
- Les tracés ont été relevés sur l'image : ils collent au plan sans être au mètre près.
- Le bulletin d'avalanche ne concerne que le hors-piste ; la carte ne remplace pas l'information officielle de la station.
