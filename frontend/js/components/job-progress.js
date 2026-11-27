// Progression et durée d'un job (liste et détail)
import { formatDuration } from "../utils/format.js";

export function progressBar(job) {
  let pct = 0;
  if (job.status === "completed") pct = 100;
  else if (job.total_rows) pct = Math.min(99, Math.round(job.progress_rows * 100 / job.total_rows));
  const fillClass = job.status === "failed" ? "bar-fill bar-error" : "bar-fill";
  return `<div class="bar"><div class="${fillClass}" style="width:${pct}%"></div></div><div class="muted">${pct} %</div>`;
}

export function jobDuration(job) {
  if (!job.started_at) return "–";
  const end = job.finished_at ? new Date(job.finished_at) : new Date();
  return formatDuration((end - new Date(job.started_at)) / 1000);
}

export const isRunning = job => job.status === "pending" || job.status === "running";
