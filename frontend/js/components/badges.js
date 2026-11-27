// Pastilles de statut (sources et jobs)
import { esc } from "../utils/html.js";

const SOURCE_STATUS = {
  connected: ["✓ Connectée", "connected"],
  failed: ["✕ Échec", "failed"],
  untested: ["– Non testée", "untested"],
  testing: ["Test en cours", "testing"],
};

const JOB_STATUS = {
  pending: ["En attente", "testing"],
  running: ["En cours", "testing"],
  completed: ["Terminé", "connected"],
  failed: ["En erreur", "failed"],
};

const badge = (table, status) => {
  const [label, css] = table[status] || [status, ""];
  return `<span class="badge ${css}">${esc(label)}</span>`;
};

export const sourceBadge = status => badge(SOURCE_STATUS, status);
export const jobBadge = status => badge(JOB_STATUS, status);
