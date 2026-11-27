// Tableau de bord (page d'accueil) : chiffres clés, extractions des 14 derniers jours, derniers jobs, stockage
import { getDashboard } from "../services/admin.js";
import { esc } from "../utils/html.js";
import { formatBytes, formatDate, formatNumber } from "../utils/format.js";
import { jobBadge } from "../components/badges.js";
import { icon } from "../components/icons.js";
import { getUser, isAdmin } from "../state/session.js";

export async function mount(ctx) {
  ctx.setTitle("Tableau de bord");
  const d = await getDashboard();
  const firstName = getUser().full_name.split(" ")[0];
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  ctx.render(`
    <div class="head"><div>
      <h1>Bonjour, ${esc(firstName)} 👋</h1>
      <p class="subtitle">Vue d'ensemble de la plateforme · ${today}</p>
    </div><div><a class="btn primary" href="#/explorer">${icon("plus", 16)} Nouvelle extraction</a></div></div>

    <div class="kpis">
      ${kpi("database", "", "Sources connectées", `${d.sources.connected} / ${d.sources.total}`, d.sources.failed ? `${d.sources.failed} en échec` : "toutes opérationnelles")}
      ${kpi("check", "green", "Taux de réussite des jobs", d.jobs.success_rate == null ? "–" : d.jobs.success_rate + " %",
            `${d.jobs.completed} réussis · ${d.jobs.failed} en erreur${d.jobs.running ? " · " + d.jobs.running + " en cours" : ""}`)}
      ${kpi("rows", "amber", "Lignes extraites", formatNumber(d.jobs.rows_extracted), `${d.jobs.total} job(s) au total`)}
      ${kpi("archive", "violet", "Volume stocké", formatBytes(d.storage.bytes), `${d.storage.datasets} jeu(x) de données · ${formatNumber(d.storage.files)} fichiers`)}
    </div>

    <div class="dash-grid">
      <div class="card">
        <div class="card-head"><div><h3>Extractions sur 14 jours</h3><div class="muted">Jobs terminés par jour</div></div>
          <div class="legend"><span><i class="ok"></i>Réussis</span><span><i class="ko"></i>En erreur</span></div></div>
        ${activityChart(d.activity)}
      </div>
      <div class="card">
        <div class="card-head"><h3>Raccourcis</h3></div>
        <div class="shortcuts">
          ${shortcut("#/explorer", "search", "", "Explorer une source", "Parcourir les tables et lancer une extraction")}
          ${shortcut("#/sql", "terminal", "violet", "Console SQL", "Interroger les données avec Trino")}
          ${shortcut("#/storage", "archive", "green", "Tables du catalogue", "Voir ce qui est stocké et interrogeable")}
          ${isAdmin() ? shortcut("#/users", "users", "amber", "Gérer les utilisateurs", "Comptes, rôles et accès") : shortcut("#/perf", "chart", "amber", "Performance", "Comparaison des formats de stockage")}
        </div>
      </div>
    </div>

    <div class="dash-grid">
      <div>
        <div class="card-head"><h3>Derniers jobs</h3><a href="#/jobs">Tout voir →</a></div>
        ${recentJobs(d.recent_jobs)}
      </div>
      <div class="card">
        <div class="card-head"><h3>Plus gros jeux de données</h3><a href="#/storage">Storage →</a></div>
        ${largestDatasets(d.storage)}
      </div>
    </div>`);
}

const kpi = (iconName, tone, label, value, sub) => `
  <div class="card kpi"><span class="kpi-icon ${tone}">${icon(iconName, 20)}</span>
    <div><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${esc(sub)}</div></div></div>`;

const shortcut = (href, iconName, tone, title, text) => `
  <a class="shortcut" href="${href}"><span class="kpi-icon ${tone}">${icon(iconName)}</span><span><b>${title}</b><span>${text}</span></span></a>`;

// Barres empilées par jour (vert = réussis, rouge = en erreur), info-bulle au survol
function activityChart(days) {
  const max = Math.max(1, ...days.map(d => d.completed + d.failed));
  if (days.every(d => d.completed + d.failed === 0)) return `<div class="chart-empty">Aucune extraction sur les 14 derniers jours</div>`;
  const columns = days.map(d => {
    const label = new Date(d.day).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
    const ko = d.failed ? `<div class="seg ko" style="height:${d.failed * 100 / max}%"></div>` : "";
    const ok = d.completed ? `<div class="seg ok" style="height:${d.completed * 100 / max}%"></div>` : "";
    return `<div class="chart-col" aria-label="${label} : ${d.completed} réussi(s), ${d.failed} en erreur">
      <span class="chart-tip"><b>${label}</b> · ${d.completed} réussi(s) · ${d.failed} en erreur</span>${ko}${ok}</div>`;
  }).join("");
  const axis = days.map((d, i) => `<span>${i % 2 === 0 ? new Date(d.day).getDate() : ""}</span>`).join("");
  return `<div class="chart">${columns}</div><div class="chart-axis">${axis}</div>`;
}

function recentJobs(jobs) {
  if (!jobs.length) return `<div class="empty"><p>Aucune extraction pour l'instant.</p></div>`;
  const rows = jobs.map(j => `
    <tr class="clickable" data-href="#/jobs/${esc(j.id)}">
      <td><b>${esc(j.table_name)}</b><div class="muted">${esc(j.source_id)} → ${esc(j.target_table)}</div></td>
      <td>${jobBadge(j.status)}</td>
      <td>${j.rows != null ? formatNumber(j.rows) : "–"}</td>
      <td>${formatDate(j.created_at)}</td>
    </tr>`).join("");
  return `<table><tr><th>Table</th><th>Statut</th><th>Lignes</th><th>Date</th></tr>${rows}</table>`;
}

function largestDatasets(storage) {
  if (storage.error) return `<p class="muted">Stockage indisponible : ${esc(storage.error)}</p>`;
  if (!storage.largest.length) return `<p class="muted">Aucune donnée stockée.</p>`;
  const max = storage.largest[0].bytes || 1;
  return `<div class="size-list">${storage.largest.map(d => `
    <div class="size-row"><div class="top"><span class="mono">${esc(d.name)}</span><b>${formatBytes(d.bytes)}</b></div>
      <div class="bar"><div class="bar-fill" style="width:${Math.max(2, d.bytes * 100 / max)}%"></div></div>
      <div class="muted">${formatNumber(d.files)} fichier(s)</div></div>`).join("")}</div>`;
}
