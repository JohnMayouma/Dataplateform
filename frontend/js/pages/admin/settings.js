// Page "Paramètres" (administrateurs) : réglages de la plateforme, état des services et liens utiles
import { getHealth, getSettings, saveSettings } from "../../services/admin.js";
import { esc } from "../../utils/html.js";
import { banner, pageHeader } from "../../components/feedback.js";
import { icon } from "../../components/icons.js";
import { toast } from "../../components/toast.js";
import { setSettings } from "../../state/session.js";

const COMPRESSIONS = { parquet: ["snappy", "none", "gzip", "zstd"], csv: ["none", "gzip"] };
const BATCH_SIZES = [1000, 10000, 50000, 100000, 500000];
const LINKS = [
  ["/docs", "Documentation de l'API (Swagger)", "Tous les endpoints, testables depuis le navigateur"],
  ["http://localhost:8080", "Interface de Trino", "Requêtes en cours et historique d'exécution"],
  ["http://localhost:9001", "Console RustFS (S3)", "Fichiers du bucket datalake"],
];

export async function mount(ctx) {
  ctx.setTitle("Administration / Paramètres");
  const values = await getSettings();
  ctx.render(`
    ${pageHeader({ title: "Paramètres", subtitle: "Réglages de la plateforme. Les valeurs par défaut d'extraction préremplissent le formulaire d'extraction de tous les utilisateurs." })}
    <div class="settings-grid">
      <form id="settings-form">
        <div id="settings-msg"></div>
        <div class="card">
          <h3>Général</h3><p class="hint">Nom affiché dans le menu et dans l'onglet du navigateur.</p>
          <label>Nom de la plateforme</label><input type="text" name="platform_name" maxlength="40" value="${esc(values.platform_name)}">
        </div>
        <div class="card">
          <h3>Extraction : valeurs par défaut</h3><p class="hint">Chaque utilisateur peut toujours les changer au moment de lancer une extraction.</p>
          <div class="row">
            <div><label>Format</label><select name="default_format">${options(["parquet", "csv"], values.default_format, v => v.toUpperCase())}</select></div>
            <div><label>Compression</label><select name="default_compression"></select></div>
          </div>
          <div class="row">
            <div><label>Taille des lots (lignes)</label><select name="default_batch_size">${options(BATCH_SIZES, values.default_batch_size, v => v.toLocaleString("fr-FR"))}</select></div>
            <div><label>Type de table</label><select name="default_table_format">${options(["hive", "iceberg"], values.default_table_format, v => v === "hive" ? "Hive (externe)" : "Iceberg")}</select></div>
          </div>
        </div>
        <div class="card">
          <h3>Console SQL et sécurité</h3><p class="hint">Limite d'affichage des résultats et durée d'une session avant reconnexion.</p>
          <div class="row">
            <div><label>Lignes affichées au maximum</label><input type="number" name="query_max_rows" min="10" max="5000" value="${values.query_max_rows}"></div>
            <div><label>Durée de session (heures)</label><input type="number" name="session_hours" min="1" max="168" value="${values.session_hours}"></div>
          </div>
          <div class="actions mt-20"><span class="muted">La durée de session s'applique aux prochaines connexions.</span>
            <button type="submit" class="primary">Enregistrer les paramètres</button></div>
        </div>
      </form>

      <div>
        <div class="card">
          <div class="card-head"><div><h3>État des services</h3><div class="muted">Chaque service est testé à la demande</div></div>
            <button type="button" class="small" data-action="health">${icon("refresh", 14)} Actualiser</button></div>
          <div id="health"><p class="muted">Vérification en cours…</p></div>
        </div>
        <div class="card">
          <h3>Liens utiles</h3><p class="hint">Outils des services de la plateforme (en local).</p>
          <div class="shortcuts">${LINKS.map(([href, title, text]) => `
            <a class="shortcut" href="${href}" target="_blank" rel="noopener"><span class="kpi-icon">${icon("link")}</span><span><b>${title}</b><span>${text}</span></span></a>`).join("")}</div>
        </div>
      </div>
    </div>`);

  const form = ctx.$("#settings-form");
  const syncCompressions = () => {
    if (form.elements.default_table_format.value === "iceberg") form.elements.default_format.value = "parquet";
    const select = form.elements.default_compression;
    const previous = select.value || values.default_compression;
    select.innerHTML = options(COMPRESSIONS[form.elements.default_format.value], previous, v => v);
  };
  syncCompressions();
  ctx.on("change", "#settings-form", syncCompressions);

  ctx.on("submit", "#settings-form", async (el, event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      const saved = await saveSettings(data);
      setSettings(saved);
      toast("Paramètres enregistrés");
      window.dispatchEvent(new CustomEvent("settings-changed"));
    } catch (e) {
      ctx.$("#settings-msg").innerHTML = banner(e.message);
    }
  });

  ctx.actions({ health: () => showHealth(ctx) });
  showHealth(ctx);
}

function options(list, selected, label) {
  return list.map(v => `<option value="${v}" ${String(v) === String(selected) ? "selected" : ""}>${label(v)}</option>`).join("");
}

async function showHealth(ctx) {
  const box = ctx.$("#health");
  box.innerHTML = `<p class="muted">Vérification en cours…</p>`;
  try {
    const services = await getHealth();
    box.innerHTML = services.map(s => `
      <div class="service"><span class="dot ${s.status}"></span>
        <div class="info"><b>${esc(s.name)}</b><span>${esc(s.role)} · <span class="mono">${esc(s.detail)}</span></span></div>
        <span class="badge ${s.status === "ok" ? "connected" : "failed"}">${s.status === "ok" ? s.latency_ms + " ms" : "Hors service"}</span>
      </div>`).join("");
  } catch (e) {
    box.innerHTML = banner(e.message);
  }
}
