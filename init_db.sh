#!/bin/bash
# Crée les tables et remplit la base SQL Server (à lancer une seule fois)
set -e
source .env
for f in 01_create_tables.sql 02_seed_data.sql; do
  echo ">> $f"
  docker exec sqlserver /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -b -i /scripts/$f
done
