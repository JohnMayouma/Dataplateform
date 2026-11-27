// Page "Data Sources" : liste des connexions, recherche, filtres et test d'une source
import { listSources, testSource } from "../../services/sources.js";
import { esc } from "../../utils/html.js";
import { formatDate } from "../../utils/format.js";
import { sourceBadge } from "../../components/badges.js";
import { emptyState, pageHeader } from "../../components/feedback.js";
import { toast } from "../../components/toast.js";
import { isAdmin } from "../../state/session.js";

const SUBTITLE = "Connectez des bases de données externes pour explorer leurs schémas et leurs tables, puis les extraire vers le stockage.";
// seul un administrateur peut ajouter une source
const addLink = () => isAdmin() ? `<a class="btn primary" href="#/sources/new">+ Ajouter une source</a>` : "";

const FILTERS = [
  ["all", "Toutes"], ["connected", "Connectées"], ["failed", "En échec"], ["untested", "Non testées"],
];

export async function mount(ctx) {
  ctx.setTitle("Data Sources");
  const state = { sources: await listSources(), filter: "all", search: "" };
  const draw = () => ctx.render(view(state));

  ctx.actions({
    filter: el => { state.filter = el.dataset.filter; draw(); },
    "clear-search": () => { state.search = ""; draw(); },
    test: async el => {
      const source = state.sources.find(s => s.id === el.dataset.id);
      source.status = "testing";
      draw();
      try { await testSource(source.id); } catch (e) { toast(e.message, "error"); }
      state.sources = await listSources();
      draw();
    },
  });

  ctx.on("input", "#search", input => {
    state.search = input.value;
    draw();
    const field = ctx.$("#search");   // le champ a été recréé : on lui redonne le focus
    field.focus();
    field.setSelectionRange(state.search.length, state.search.length);
  });

  draw();
}

function view({ sources, filter, search }) {
  const header = pageHeader({ title: "Data Sources", subtitle: SUBTITLE, actions: addLink() });

  if (sources.length === 0) {
    return header + emptyState({
      title: "Aucune source de données pour l'instant",
      text: "Connectez votre première base SQL Server pour explorer ses tables et lancer des extractions.<br>Préparez l'hôte, le port, le nom de la base et un compte en lecture.",
      action: isAdmin() ? `<a class="btn primary" href="#/sources/new">Ajouter une source</a>` : `<p class="muted">Demandez à un administrateur d'ajouter une source.</p>`,
    });
  }

  const query = search.toLowerCase();
  const shown = sources.filter(s =>
    (filter === "all" || s.status === filter) && (s.name + s.host + s.database).toLowerCase().includes(query));

  const filterButtons = FILTERS.map(([key, label]) => {
    const count = key === "all" ? sources.length : sources.filter(s => s.status === key).length;
    return `<button class="${filter === key ? "active" : ""}" data-action="filter" data-filter="${key}">${label} ${count}</button>`;
  }).join("");

  const body = shown.length === 0
    ? emptyState({
        title: `Aucune source ne correspond à « ${esc(search)} »`,
        text: "Vérifiez l'orthographe ou effacez la recherche. La recherche porte sur le nom de la connexion, l'hôte et la base de données.",
        action: `<button data-action="clear-search">Effacer la recherche</button>`,
      })
    : `<table>
        <tr><th>Type</th><th>Nom de la connexion</th><th>Hôte / Serveur</th><th>Base de données</th><th>Statut</th><th>Dernier test</th><th>Actions</th></tr>
        ${shown.map(row).join("")}
      </table>`;

  return `${header}
    <div class="toolbar">
      <input id="search" placeholder="Rechercher par nom, hôte ou base" value="${esc(search)}">
      <div class="filters">${filterButtons}</div>
    </div>
    ${body}
    <div class="footer"><span>${shown.length} source(s) sur ${sources.length} affichée(s)</span><span>Les statuts reflètent le dernier test</span></div>`;
}

function row(source) {
  const testing = source.status === "testing";
  const error = source.status === "failed" && source.last_error ? `<div class="err">${esc(source.last_error)}</div>` : "";
  return `
    <tr>
      <td>SQL Server</td>
      <td><b>${esc(source.name)}</b></td>
      <td class="mono">${esc(source.host)}:${source.port}</td>
      <td class="mono">${esc(source.database)}</td>
      <td>${sourceBadge(source.status)}${error}</td>
      <td>${formatDate(source.last_test)}</td>
      <td>
        <button data-action="test" data-id="${esc(source.id)}" ${testing ? "disabled" : ""}>${testing ? "Test…" : "⚡ Tester"}</button>
        <a class="btn" href="#/explorer/${esc(source.id)}">Explorer</a>
      </td>
    </tr>`;
}
