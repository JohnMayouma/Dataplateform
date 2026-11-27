// Petites notifications en bas à droite ("Utilisateur créé", "Paramètres enregistrés"...)
import { esc } from "../utils/html.js";
import { icon } from "./icons.js";

export function toast(message, type = "success") {
  let box = document.querySelector(".toasts");
  if (!box) {
    box = document.createElement("div");
    box.className = "toasts";
    document.body.appendChild(box);
  }
  const item = document.createElement("div");
  item.className = "toast " + type;
  item.setAttribute("role", "status");
  item.innerHTML = `<span class="toast-icon">${icon(type === "error" ? "alert" : "check")}</span><span>${esc(message)}</span>`;
  box.appendChild(item);
  setTimeout(() => item.remove(), 3500);
}
