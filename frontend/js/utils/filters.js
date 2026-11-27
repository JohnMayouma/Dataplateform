// Filtres sur les lignes (Sélection des données à extraire) : opérateurs disponibles et description lisible

export const OPERATOR_LABELS = {
  "=": "égal à",
  "<>": "différent de",
  "<": "inférieur à",
  "<=": "inférieur ou égal à",
  ">": "supérieur à",
  ">=": "supérieur ou égal à",
  "like": "correspond à (LIKE, % = joker)",
  "is null": "est vide (NULL)",
  "is not null": "n'est pas vide",
};

const SYMBOLS = { "=": "=", "<>": "≠", "<": "<", "<=": "≤", ">": ">", ">=": "≥", "like": "LIKE", "is null": "est NULL", "is not null": "n'est pas NULL" };

const NUMBER_TYPES = ["int", "bigint", "smallint", "tinyint", "decimal", "numeric", "money", "smallmoney", "float", "real"];
const TEXT_TYPES = ["char", "varchar", "nchar", "nvarchar", "text", "ntext"];

// Famille de la colonne : détermine les opérateurs proposés et le type du champ de saisie
export function columnKind(sqlType) {
  const type = sqlType.toLowerCase();
  if (NUMBER_TYPES.includes(type)) return "number";
  if (type === "date") return "date";
  if (["datetime", "datetime2", "smalldatetime"].includes(type)) return "datetime";
  if (TEXT_TYPES.includes(type)) return "text";
  return "other";
}

export function operatorsFor(kind) {
  const nulls = ["is null", "is not null"];
  if (kind === "text") return ["=", "<>", "like", ...nulls];
  if (kind === "other") return ["=", "<>", ...nulls];
  return ["=", "<>", "<", "<=", ">", ">=", ...nulls];   // nombres, dates
}

export const needsValue = operator => operator !== "is null" && operator !== "is not null";

export function describeFilter(filter) {
  const symbol = SYMBOLS[filter.operator] || filter.operator;
  return needsValue(filter.operator) ? `${filter.column} ${symbol} ${filter.value}` : `${filter.column} ${symbol}`;
}
