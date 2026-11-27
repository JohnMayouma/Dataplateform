"""Prépare les CSV Olist pour BULK INSERT (SQL Server sous Linux).

- retours à la ligne à l'intérieur d'un champ (commentaires d'avis) remplacés par un espace : l'importeur CSV de
  SQL Server les gère mal ;
- réécrits en UTF-16 avec des fins de ligne Unix (un "\r" resterait collé au dernier champ) : sous Linux, BULK INSERT ne sait pas lire l'UTF-8 (option CODEPAGE
  absente) et abîmerait les accents ("Não" -> "N├úo"). En UTF-16 (DATAFILETYPE = 'widechar'), ils sont lus correctement.
Le contenu n'est pas modifié autrement. Usage : python3 clean_csv.py <dossier source> <dossier destination>
"""
import csv
import os
import sys

source, target = sys.argv[1], sys.argv[2]
os.makedirs(target, exist_ok=True)

for name in sorted(os.listdir(source)):
    if not name.endswith(".csv"):
        continue
    changed = 0
    with open(os.path.join(source, name), encoding="utf-8-sig", newline="") as src, \
         open(os.path.join(target, name), "w", encoding="utf-16", newline="") as dst:
        writer = csv.writer(dst, lineterminator="\n")
        for row in csv.reader(src):
            clean = [" ".join(value.split()) if ("\n" in value or "\r" in value) else value for value in row]
            changed += clean != row
            writer.writerow(clean)
    print("%-45s %d ligne(s) nettoyée(s)" % (name, changed))
