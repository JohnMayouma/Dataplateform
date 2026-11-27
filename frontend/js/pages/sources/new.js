// Page "Ajouter une connexion" : le test se déroule en 4 étapes affichées une par une
import { createSource, testConnection, testSource } from "../../services/sources.js";
import { esc } from "../../utils/html.js";
import { formatDate } from "../../utils/format.js";
import { banner } from "../../components/feedback.js";
import { stepsList } from "../../components/steps-list.js";
import { formHtml, idlePanelHtml, readForm, validate, setLocked } from "./connection-form.js";

const STEP_NAMES = ["Joindre le serveur", "Sécuriser la connexion", "S'authentifier", "Ouvrir la base de données"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export function mount(ctx) {
  ctx.setTitle("Data Sources / Ajouter une connexion SQL Server");
  ctx.render(`
    <h1>Ajouter une connexion SQL Server</h1>
    <p class="subtitle">Saisissez les informations dont la plateforme a besoin pour joindre votre base. Testez la connexion avant de l'enregistrer pour vérifier qu'elle fonctionne.</p>
    <div id="form-banner"></div>
    <div class="layout">${formHtml}<div class="card" id="test-panel">${idlePanelHtml}</div></div>`);

  ctx.on("submit", "#form", (form, event) => event.preventDefault());

  // modifier un champ après un test réussi oblige à tester à nouveau
  ctx.on("input", "#form", () => {
    const save = ctx.$("#btn-save");
    if (!save.disabled) {
      save.disabled = true;
      ctx.$("#test-state").textContent = "Modifiée : testez à nouveau";
    }
  });

  ctx.actions({
    "toggle-password": () => {
      const input = ctx.$("[name=password]");
      input.type = input.type === "password" ? "text" : "password";
    },
    test: () => runTest(ctx),
    save: () => save(ctx),
  });
}

const panelHtml = (...parts) => `<h3>Test de connexion</h3>${parts.join("")}`;

async function runTest(ctx) {
  const form = ctx.$("#form");
  const data = readForm(form);
  ctx.$("#btn-save").disabled = true;
  ctx.$("#form-banner").innerHTML = "";
  if (!validate(form, data)) return;

  const panel = ctx.$("#test-panel");
  const waiting = STEP_NAMES.map((name, i) => ({ name, detail: "", status: i === 0 ? "running" : "pending" }));
  panel.innerHTML = panelHtml(`<p class="muted">Test de la connexion en cours…</p>`, stepsList(waiting));
  setLocked(form, true);

  let result;
  try {
    result = await testConnection(data);
  } catch (e) {
    setLocked(form, false);
    panel.innerHTML = panelHtml(`<div class="result-box ko">${esc(e.message)}</div>`);
    return;
  }

  // on révèle les étapes une par une pour qu'on voie la progression
  for (let i = 0; i < result.steps.length && ctx.isCurrent(); i++) {
    const shown = result.steps.map((step, j) =>
      j <= i ? step : { ...step, status: j === i + 1 ? "running" : "pending", detail: "" });
    panel.innerHTML = panelHtml(`<p class="muted">Étape ${i + 1} sur ${STEP_NAMES.length}</p>`, stepsList(shown));
    await pause(350);
  }
  setLocked(form, false);
  showResult(ctx, result);
}

function showResult(ctx, result) {
  const steps = stepsList(result.steps);
  if (result.success) {
    ctx.$("#test-panel").innerHTML = panelHtml(
      `<div class="result-box ok"><b>✓ Connexion réussie</b><br><span class="muted">La plateforme a joint le serveur, s'est authentifiée et a ouvert la base.</span></div>`,
      steps,
      `<p class="muted">Version du serveur : <b>${esc(result.server_version)}</b><br>Temps de réponse : <b>${result.response_ms} ms</b><br>Testée le : <b>${formatDate(new Date().toISOString())}</b></p>
       <p class="muted">Enregistrez la connexion pour l'ajouter à Data Sources.</p>`);
    ctx.$("#test-state").textContent = "Testée avec succès à l'instant";
    ctx.$("#btn-save").disabled = false;
    return;
  }

  const technical = result.technical
    ? `<details class="tech"><summary>Détails techniques</summary><pre>${esc(result.technical)}</pre></details>` : "";
  ctx.$("#test-panel").innerHTML = panelHtml(
    `<div class="result-box ko"><b>✕ Échec de la connexion</b><br><span class="muted">${esc(result.error)}</span></div>`,
    steps, technical, `<button data-action="test">Tester à nouveau</button>`);
  ctx.$("#test-state").textContent = "Le dernier test a échoué";
  ctx.$("#form-banner").innerHTML = banner("Le test de connexion a échoué. Vérifiez les champs signalés, puis testez à nouveau. Vos saisies sont conservées.");
}

async function save(ctx) {
  try {
    const source = await createSource(readForm(ctx.$("#form")));
    await testSource(source.id);   // la nouvelle source est directement marquée comme testée
    location.hash = "#/sources";
  } catch (e) {
    ctx.$("#form-banner").innerHTML = banner(e.message);
  }
}
