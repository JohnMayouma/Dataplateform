// Requêtes d'exemple proposées dans la console SQL
export const SQL_EXAMPLES = [
  ["Tables du catalogue", "SHOW TABLES FROM hive.sqlserver"],
  ["Compter les factures", "SELECT count(*) AS nb_factures FROM hive.sqlserver.invoice"],
  ["CA par statut", "SELECT status, count(*) AS nb, sum(amount) AS total\nFROM hive.sqlserver.invoice\nGROUP BY status\nORDER BY total DESC"],
  ["Factures par mois", "SELECT date_trunc('month', invoice_date) AS mois, count(*) AS nb, round(sum(amount), 2) AS total\nFROM hive.sqlserver.invoice\nGROUP BY 1 ORDER BY 1"],
  ["Top 10 clients", "SELECT c.customer_id, c.first_name, c.last_name, c.city, count(*) AS nb_factures, round(sum(i.amount), 2) AS total\nFROM hive.sqlserver.customer c\nJOIN hive.sqlserver.invoice i ON i.customer_id = c.customer_id\nGROUP BY 1, 2, 3, 4\nORDER BY total DESC\nLIMIT 10"],
  ["Paiements par moyen", "SELECT payment_method, count(*) AS nb, round(sum(amount), 2) AS total\nFROM hive.sqlserver.payment\nGROUP BY 1 ORDER BY total DESC"],
  ["Plan d'exécution", "EXPLAIN SELECT count(*) FROM hive.sqlserver.invoice WHERE invoice_date >= DATE '2026-01-01'"],
];

export const DEFAULT_EXAMPLE = 2;   // requête affichée à l'ouverture de la console
