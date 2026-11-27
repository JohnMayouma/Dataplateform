// Fenêtre modale avec un formulaire : création / modification d'un utilisateur, mot de passe...
import { esc } from "../utils/html.js";
import { banner } from "./feedback.js";

// body : HTML des champs. onSubmit(form) peut lever une erreur : elle s'affiche dans la fenêtre.
export function openModal({ title, body, submitLabel = "Enregistrer", danger = false, onSubmit }) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <form class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h3>${esc(title)}</h3><button type="button" data-close aria-label="Fermer">×</button></div>
      <div class="modal-body"><div class="modal-error"></div>${body}</div>
      <div class="modal-foot">
        <button type="button" data-close>Annuler</button>
        <button type="submit" class="${danger ? "primary danger-fill" : "primary"}">${esc(submitLabel)}</button>
      </div>
    </form>`;
  document.body.appendChild(backdrop);

  const form = backdrop.querySelector("form");
  const close = () => { backdrop.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = event => { if (event.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  backdrop.addEventListener("click", event => {
    if (event.target === backdrop || event.target.closest("[data-close]")) close();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    try {
      await onSubmit(form);
      close();
    } catch (e) {
      form.querySelector(".modal-error").innerHTML = `<div class="mt-10">${banner(e.message)}</div>`;
      button.disabled = false;
    }
  });

  const first = form.querySelector("input:not([type=hidden]), select");
  if (first) first.focus();
  return { close, form };
}

// Boîte de confirmation (remplace confirm() du navigateur)
export function confirmAction({ title, message, confirmLabel = "Confirmer", danger = true, onConfirm }) {
  return openModal({ title, body: `<p>${message}</p>`, submitLabel: confirmLabel, danger, onSubmit: onConfirm });
}
