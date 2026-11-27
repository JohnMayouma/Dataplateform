// Observations générées à partir des résultats réels du benchmark (rien n'est écrit "en dur")
import { formatBytes } from "../../utils/format.js";

const ratio = (a, b) => (a / b).toFixed(1);
const seconds = v => v.toFixed(1) + " s";
const ms = v => Math.round(v) + " ms";

// Chaque règle ne produit une phrase que si les scénarios nécessaires ont bien été mesurés.
const OBSERVATIONS = [
  by => by.csv_brut && by.parquet_snappy &&
    `<b>CSV vs Parquet</b> : le Parquet (snappy) occupe <b>${ratio(by.csv_brut.size_bytes, by.parquet_snappy.size_bytes)} fois moins de place</b> que le CSV brut (${formatBytes(by.parquet_snappy.size_bytes)} contre ${formatBytes(by.csv_brut.size_bytes)}) et l'agrégation est <b>${ratio(by.csv_brut.q2_ms, by.parquet_snappy.q2_ms)} fois plus rapide</b> (${ms(by.parquet_snappy.q2_ms)} contre ${ms(by.csv_brut.q2_ms)}). Parquet stocke les valeurs par colonne avec leur vrai type et Trino ne lit que les colonnes nécessaires, alors qu'un CSV doit être relu en entier et converti depuis du texte.`,

  by => by.parquet_none && by.parquet_snappy && by.parquet_gzip && by.parquet_zstd &&
    `<b>Compression</b> : sans compression ${formatBytes(by.parquet_none.size_bytes)}, snappy ${formatBytes(by.parquet_snappy.size_bytes)}, gzip ${formatBytes(by.parquet_gzip.size_bytes)}, zstd ${formatBytes(by.parquet_zstd.size_bytes)}. Les codecs gzip et zstd compressent plus que snappy mais coûtent plus de temps de calcul à l'écriture (extraction : ${seconds(by.parquet_snappy.extract_seconds)} en snappy, ${seconds(by.parquet_gzip.extract_seconds)} en gzip) et à la lecture.`,

  by => by.csv_brut && by.csv_gzip &&
    `<b>CSV compressé</b> : gzip réduit le CSV de ${formatBytes(by.csv_brut.size_bytes)} à ${formatBytes(by.csv_gzip.size_bytes)}, mais le fichier doit être décompressé en entier avant d'être lu et un fichier gzip ne peut pas être lu en parallèle.`,

  by => by.part_mois && by.parquet_snappy &&
    `<b>Partitionnement</b> : pour la requête filtrée sur un mois, la table partitionnée par mois répond en ${ms(by.part_mois.q3_ms)} contre ${ms(by.parquet_snappy.q3_ms)} sans partition : Trino ne lit que le dossier du mois demandé (<i>partition pruning</i>). En revanche, la requête qui lit toute la table (agrégation) est peu ou pas améliorée.`,

  by => by.part_jour && by.part_mois &&
    `<b>Trop de partitions</b> : le partitionnement par jour crée <b>${by.part_jour.files} fichiers</b> (contre ${by.part_mois.files} par mois). De nombreux petits fichiers allongent le chargement (${seconds(by.part_jour.load_seconds)} contre ${seconds(by.part_mois.load_seconds)}) et alourdissent les requêtes qui lisent beaucoup de partitions (agrégation : ${ms(by.part_jour.q2_ms)} contre ${ms(by.part_mois.q2_ms)}).`,

  by => by.lot_1000 && by.lot_100000 &&
    `<b>Taille des lots</b> : avec des lots de 1 000 lignes, l'extraction prend ${seconds(by.lot_1000.extract_seconds)} contre ${seconds(by.lot_100000.extract_seconds)} avec 100 000 lignes, et le fichier Parquet contient beaucoup de petits <i>row groups</i> (taille ${formatBytes(by.lot_1000.size_bytes)} contre ${formatBytes(by.lot_100000.size_bytes)}). Un lot trop grand consomme plus de mémoire pour un gain qui plafonne.`,

  by => by.iceberg_snappy && by.parquet_snappy &&
    `<b>Iceberg vs Parquet simple</b> : la table Iceberg occupe ${formatBytes(by.iceberg_snappy.size_bytes)} (métadonnées comprises) contre ${formatBytes(by.parquet_snappy.size_bytes)}. Le chargement est plus long (${seconds(by.iceberg_snappy.load_seconds)} contre ${seconds(by.parquet_snappy.load_seconds)}) car les données sont réécrites dans la table Iceberg, ce qui apporte en échange les snapshots, l'évolution de schéma et des statistiques par fichier. Requête filtrée : ${ms(by.iceberg_snappy.q3_ms)} contre ${ms(by.parquet_snappy.q3_ms)}.`,
];

export function analysisHtml(completed) {
  const byScenario = {};
  completed.forEach(r => { byScenario[r.scenario] = r; });
  const notes = OBSERVATIONS.map(rule => rule(byScenario)).filter(Boolean);
  return `<div class="card mt-24"><h3>Ce que montrent ces mesures</h3>
    <ul class="notes">${notes.map(n => `<li>${n}</li>`).join("")}</ul></div>`;
}
