// Liste d'étapes avec leur état : test de connexion et suivi d'un job
import { esc } from "../utils/html.js";

const STEP_LABEL = { ok: "Réussi", error: "Échec", pending: "En attente", running: "En cours", skipped: "Ignoré" };

// steps : [{ name, detail?, status }] avec status parmi ok / error / pending / running / skipped
export function stepsList(steps) {
  const items = steps.map(step => `
    <li><div><b>${esc(step.name)}</b>${step.detail ? `<small>${esc(step.detail)}</small>` : ""}</div>
      <span class="s-${step.status}">${STEP_LABEL[step.status]}</span></li>`);
  return `<ul class="steps">${items.join("")}</ul>`;
}
