// Briques d'affichage communes : bandeau d'erreur, état vide, en-tête de page
import { esc } from "../utils/html.js";

export const banner = message => `<div class="banner">${esc(message)}</div>`;

// title / text / action : HTML déjà sûr (l'appelant échappe ce qui vient de l'utilisateur)
export function emptyState({ title, text, action = "" }) {
  return `<div class="empty"><h2>${title}</h2><p>${text}</p>${action}</div>`;
}

export function pageHeader({ title, subtitle = "", actions = "" }) {
  return `<div class="head"><div><h1>${title}</h1>${subtitle ? `<p class="subtitle">${subtitle}</p>` : ""}</div>${actions}</div>`;
}
