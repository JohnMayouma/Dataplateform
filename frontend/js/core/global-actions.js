// Comportements communs à toutes les pages, déclarés par des attributs HTML :
//   data-href="#/jobs/12"                  -> une ligne de tableau cliquable qui change de page
//   data-sql="SELECT ..." data-catalog=".." -> ouvre la console SQL avec cette requête
import { openInSql } from "../state/sql-draft.js";

export function registerGlobalActions() {
  document.addEventListener("click", event => {
    const sqlButton = event.target.closest("[data-sql]");
    if (sqlButton) {
      openInSql(sqlButton.dataset.sql, sqlButton.dataset.catalog);
      return;
    }
    const row = event.target.closest("[data-href]");
    if (row && !event.target.closest("a, button")) location.hash = row.dataset.href;
  });
}
