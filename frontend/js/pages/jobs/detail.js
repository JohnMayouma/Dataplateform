// Page détail d'un job : progression en direct, paramètres, résultat, statistiques et fichiers
import { getJob, getJobResult, retryJob } from "../../services/jobs.js";
import { esc } from "../../utils/html.js";
import { formatBytes, formatDate, formatNumber } from "../../utils/format.js";
import { jobBadge } from "../../components/badges.js";
import { isRunning, jobDuration, progressBar } from "../../components/job-progress.js";
import { stepsList } from "../../components/steps-list.js";
import { statsTable } from "../../components/stats-table.js";
import { toast } from "../../components/toast.js";
import { describeFilter } from "../../utils/filters.js";

const PHASES = ["Lecture du schéma", "Extraction", "Enregistrement dans le catalogue", "Terminé"];
const MAX_FILES_SHOWN = 12;

export async function mount(ctx) {
  const { id } = ctx.params;
  ctx.setTitle("Storage Jobs / " + id);
  ctx.actions({
    retry: async () => {
      try { location.hash = "#/jobs/" + (await retryJob(id)).id; } catch (e) { toast(e.message, "error"); }
    },
  });
  await draw(ctx, id);
}

async function draw(ctx, id) {
  const job = await getJob(id);
  const result = await getJobResult(id);
  const running = isRunning(job);

  ctx.render(`
    <p><a href="#/jobs">← Tous les jobs</a></p>
    <div class="head"><div><h1>Job ${esc(id)} ${jobBadge(job.status)}</h1>
      <p class="subtitle">${esc(job.source_id)} / <b>${esc(job.table_name)}</b> → ${job.table_format === "iceberg" ? "Iceberg" : esc(job.format)}, compression ${esc(job.compression)}${job.retry_of ? ` · relance du job <a href="#/jobs/${esc(job.retry_of)}">${esc(job.retry_of)}</a>` : ""}</p></div></div>
    <div class="grid2">
      <div class="card"><h3>Progression</h3>
        ${progressBar(job)}
        <p class="muted">${formatNumber(job.progress_rows)} / ${job.total_rows != null ? formatNumber(job.total_rows) : "?"} lignes lues · ${jobDuration(job)}</p>
        ${stepsList(phaseSteps(job, running))}</div>
      <div class="card"><h3>Paramètres</h3>${parametersTable(job)}</div>
    </div>
    ${job.status === "completed" ? resultHtml(result) : ""}
    ${job.status === "failed" ? failureHtml(job) : ""}`);

  if (running) ctx.poll(() => draw(ctx, id), 1500);
}

// État de chaque phase du job (réussie, en cours, en attente ou en échec)
function phaseSteps(job, running) {
  const current = job.status === "completed" ? PHASES.length : Math.max(0, PHASES.indexOf(job.phase));
  return PHASES.map((name, i) => {
    let status = i < current ? "ok" : (i === current && running ? "running" : "pending");
    if (job.status === "failed" && i === current) status = "error";
    return { name, status };
  });
}

function parametersTable(job) {
  const partitions = job.partition_by.length
    ? esc(job.partition_by.join(", ")) + (job.partition_granularity === "month" ? " (mois)" : "") : "aucun";
  const mode = job.mode === "append" ? "ajout (incrémental sur " + esc(job.incremental_column || "-") + ")" : "remplacement";
  const columns = job.columns ? job.columns.map(esc).join(", ") : "toutes";
  const filters = job.filters.length ? job.filters.map(f => esc(describeFilter(f))).join("<br>") : "aucun";
  return `<table class="plain">
    <tr><td class="muted">Colonnes</td><td>${columns}</td></tr>
    <tr><td class="muted">Filtres</td><td>${filters}</td></tr>
    <tr><td class="muted">Taille des lots</td><td>${formatNumber(job.batch_size)} lignes</td></tr>
    <tr><td class="muted">Partitionnement</td><td>${partitions}</td></tr>
    <tr><td class="muted">Mode</td><td>${mode}</td></tr>
    <tr><td class="muted">Créé le</td><td>${formatDate(job.created_at)}</td></tr>
    <tr><td class="muted">Terminé le</td><td>${job.finished_at ? formatDate(job.finished_at) : "–"}</td></tr>
  </table>`;
}

function resultHtml(result) {
  const t = result.timings_seconds;
  const table = result.trino_table;
  const changes = result.schema_changes.length
    ? `<div class="result-box ok"><b>Évolution du schéma détectée</b><br>${result.schema_changes.map(esc).join("<br>")}</div>` : "";
  const buttons = table ? `<p>
      <button class="primary" data-sql="${esc(result.example_query)}" data-catalog="${esc(table.split(".")[0])}">Interroger en SQL</button>
      <a class="btn" href="#/storage/${esc(table.split(".").join("/"))}">Voir la table</a></p>` : "";

  return `
    <div class="card mt-20"><h3>Données stockées</h3>
      <table class="plain">
        <tr><td class="muted">Emplacement</td><td class="mono">${esc(result.location)}</td></tr>
        <tr><td class="muted">Table SQL</td><td class="mono">${esc(table || "(non enregistrée)")}</td></tr>
        <tr><td class="muted">Lignes</td><td><b>${formatNumber(result.rows)}</b></td></tr>
        <tr><td class="muted">Fichiers</td><td><b>${result.files_count}</b></td></tr>
        <tr><td class="muted">Taille</td><td><b>${formatBytes(result.size_bytes)}</b></td></tr>
        <tr><td class="muted">Temps d'extraction</td><td>${t.extraction} s <span class="muted">(lecture SQL Server + conversion)</span></td></tr>
        <tr><td class="muted">Temps d'envoi au stockage</td><td>${t.upload} s</td></tr>
        <tr><td class="muted">Temps d'enregistrement catalogue</td><td>${t.catalog} s</td></tr>
      </table>
      ${changes}${buttons}
    </div>
    <div class="grid2 mt-20">
      <div>${statsTable(result.statistics, result.rows)}</div>
      <div>${filesTable(result.files, result.files_count)}</div>
    </div>`;
}

function filesTable(files, total) {
  const lines = files.slice(0, MAX_FILES_SHOWN).map(f =>
    `<tr><td class="mono break">${esc(f.path.replace("s3a://datalake/", ""))}</td><td>${formatBytes(f.size_bytes)}</td></tr>`).join("");
  const more = total > MAX_FILES_SHOWN ? `<tr><td colspan="2" class="muted">… et ${total - MAX_FILES_SHOWN} autres fichiers</td></tr>` : "";
  return `<table><tr><th colspan="2">Fichiers (${total})</th></tr>${lines}${more}</table>`;
}

function failureHtml(job) {
  return `<div class="banner mt-20"><b>Le job a échoué.</b><br>${esc(job.error)}</div>
    <button class="primary" data-action="retry">↻ Relancer ce job</button>`;
}
