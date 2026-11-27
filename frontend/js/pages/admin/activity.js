// Page "Journal d'activité" (administrateurs) : qui a fait quoi et quand
import { getActivity } from "../../services/admin.js";
import { esc } from "../../utils/html.js";
import { formatDate } from "../../utils/format.js";
import { pageHeader } from "../../components/feedback.js";
import { icon } from "../../components/icons.js";

// Couleur de l'étiquette selon le type d'action
const ACTION_TYPES = [
  ["danger", ["Connexion refusée", "Table supprimée", "Utilisateur supprimé"]],
  ["auth", ["Connexion", "Déconnexion", "Mot de passe modifié", "Profil modifié"]],
  ["admin", ["Utilisateur créé", "Utilisateur modifié", "Mot de passe réinitialisé", "Paramètres modifiés", "Source ajoutée", "Benchmark lancé"]],
  ["data", ["Extraction lancée", "Job relancé", "Requête SQL", "Test de connexion"]],
];
const QUICK_FILTERS = [["", "Tout"], ["Connexion", "Connexions"], ["Extraction", "Extractions"], ["Requête SQL", "Requêtes SQL"], ["Utilisateur", "Utilisateurs"]];

const tagClass = action => (ACTION_TYPES.find(([, list]) => list.includes(action)) || [""])[0];

export async function mount(ctx) {
  ctx.setTitle("Administration / Journal d'activité");
  let search = "";   // texte libre
  let action = "";   // filtre rapide sur le type d'action
  let timer = null;

  const draw = async () => {
    const entries = await getActivity({ search, action, limit: 300 });
    const rows = entries.map(a => `
      <tr><td class="mono">${formatDate(a.at)}</td>
        <td><b>${esc(a.username)}</b></td>
        <td><span class="action-tag ${tagClass(a.action)}">${esc(a.action)}</span></td>
        <td class="mono break">${esc(a.detail || "")}</td></tr>`).join("");
    ctx.$("#activity-table").innerHTML = entries.length
      ? `<table><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Détail</th></tr>${rows}</table>
         <div class="footer"><span>${entries.length} événement(s) affiché(s)</span><span>Les 300 plus récents</span></div>`
      : `<div class="empty"><h2>Aucun événement</h2><p>Rien ne correspond à cette recherche.</p></div>`;
    ctx.$$("[data-quick]").forEach(b => b.classList.toggle("active", b.dataset.quick === action));
  };

  ctx.render(`
    ${pageHeader({ title: "Journal d'activité", subtitle: "Connexions, extractions, requêtes SQL et actions d'administration, du plus récent au plus ancien.",
                   actions: `<button data-action="refresh">${icon("refresh", 16)} Actualiser</button>` })}
    <div class="toolbar">
      <input type="search" id="activity-search" placeholder="Rechercher un utilisateur, une action, une table…">
      <div class="filters">${QUICK_FILTERS.map(([value, label]) => `<button data-quick="${value}" data-action="quick">${label}</button>`).join("")}</div>
    </div>
    <div id="activity-table"><p class="muted">Chargement…</p></div>`);

  ctx.actions({
    refresh: draw,
    quick: el => { action = el.dataset.quick; draw(); },
  });
  ctx.on("input", "#activity-search", input => {   // on attend la fin de la frappe avant d'interroger l'API
    clearTimeout(timer);
    timer = setTimeout(() => { search = input.value.trim(); draw(); }, 300);
  });
  await draw();
}
