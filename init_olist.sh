#!/bin/bash
# Ajoute la base OLIST (dataset public Kaggle "Brazilian E-Commerce by Olist") dans SQL Server.
# 1) télécharge les CSV si besoin  2) crée la base et charge les tables. Peut être relancé sans risque.
set -e
cd "$(dirname "$0")"
source .env

CSV_DIR=database/olist/csv
if [ ! -f "$CSV_DIR/olist_orders_dataset.csv" ]; then
  echo ">> Téléchargement du dataset Olist depuis Kaggle (~45 Mo)"
  mkdir -p "$CSV_DIR"
  curl -L --fail -o database/olist/olist.zip "https://www.kaggle.com/api/v1/datasets/download/olistbr/brazilian-ecommerce"
  unzip -oq database/olist/olist.zip -d "$CSV_DIR"
fi

echo ">> Nettoyage des CSV (retours à la ligne dans les commentaires)"
python3 database/olist/clean_csv.py "$CSV_DIR" database/olist/csv_clean

echo ">> Création de la base OLIST et chargement des tables (1 à 2 minutes)"
docker exec sqlserver /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -i /scripts/03_olist.sql
