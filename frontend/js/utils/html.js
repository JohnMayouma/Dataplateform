// Échappe le texte avant de l'insérer dans du HTML (protège contre l'injection de balises)
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, c => ENTITIES[c]);
}
