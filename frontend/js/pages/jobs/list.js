// Page "Storage Jobs" : liste des extractions, actualisée toute seule tant qu'un job tourne
import { listJobs } from "../../services/jobs.js";
import { esc } from "../../utils/html.js";
import { formatBytes, formatDate, formatNumber } from "../../utils/format.js";
import { jobBadge } from "../../components/badges.js";
import { emptyState, pageHeader } from "../../components/feedback.js";
import { isRunning, jobDuration, progressBar } from "../../components/job-progress.js";

export async function mount(ctx) {
  ctx.setTitle("Storage Jobs");
  await draw(ctx);
}

async function draw(ctx) {
  const jobs = await listJobs();
  const busy = jobs.some(isRunning);
  const subtitle = "Suivi des extractions : en cours, terminées ou en erreur." + (busy ? " <b>Actualisation automatique…</b>" : "");
  const header = pageHeader({ title: "Storage Jobs", subtitle, actions: `<a class="btn primary" href="#/explorer">+ Nouvelle extraction</a>` });

  const body = jobs.length === 0
    ? emptyState({
        title: "Aucun job pour l'instant",
        text: "Choisissez une table dans le Source Explorer puis lancez une extraction.",
        action: `<a class="btn primary" href="#/explorer">Ouvrir le Source Explorer</a>`,
      })
    : `<table>
        <tr><th>Job</th><th>Table source</th><th>Stockage</th><th>Statut</th><th>Progression</th><th>Lignes</th><th>Taille</th><th>Durée</th><th>Créé le</th></tr>
        ${jobs.map(row).join("")}</table>
       <div class="footer"><span>${jobs.length} job(s)</span><span>Cliquez sur une ligne pour le détail</span></div>`;

  ctx.render(header + body);
  if (busy) ctx.poll(() => draw(ctx), 2000);
}

function row(job) {
  const storage = (job.table_format === "iceberg" ? "Iceberg · " : "") + esc(job.format);
  const options = esc(job.compression) + (job.partition_by.length ? " · part. " + esc(job.partition_by.join(", ")) : "");
  const selection = [job.columns ? job.columns.length + " col." : "", job.filters.length ? job.filters.length + " filtre(s)" : ""].filter(Boolean).join(" · ");
  const rows = job.rows != null ? formatNumber(job.rows) : (job.progress_rows ? formatNumber(job.progress_rows) : "–");
  return `
    <tr class="clickable" data-href="#/jobs/${esc(job.id)}">
      <td class="mono">${esc(job.id)}</td>
      <td><b>${esc(job.source_id)}</b> / ${esc(job.table_name)}${selection ? `<div class="muted">${selection}</div>` : ""}</td>
      <td>${storage}<div class="muted">${options}</div></td>
      <td>${jobBadge(job.status)}<div class="muted">${esc(job.phase || "")}</div></td>
      <td class="col-progress">${progressBar(job)}</td>
      <td>${rows}</td>
      <td>${job.bytes != null ? formatBytes(job.bytes) : "–"}</td>
      <td>${jobDuration(job)}</td>
      <td>${formatDate(job.created_at)}</td>
    </tr>`;
}
