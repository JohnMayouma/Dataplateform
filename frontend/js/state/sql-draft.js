// Requête SQL "en attente" : une page (détail d'un job, d'une table) la dépose, la console SQL la reprend.
let draft = null;

export function openInSql(sql, catalog) {
  draft = { sql, catalog: catalog || "hive" };
  location.hash = "#/sql";
}

// Lit le brouillon une seule fois, puis le vide
export function takeDraft() {
  const current = draft;
  draft = null;
  return current;
}
