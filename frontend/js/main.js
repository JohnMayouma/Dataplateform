// Point d'entrée de l'interface : écran de connexion, puis application selon le rôle de l'utilisateur
import { createRouter } from "./core/router.js";
import { registerGlobalActions } from "./core/global-actions.js";
import { renderSidebar, renderUserMenu } from "./components/layout.js";
import { getMe, logout } from "./services/auth.js";
import { getSettings } from "./services/admin.js";
import { setSession } from "./state/session.js";
import { showLoginScreen } from "./pages/login.js";

const appEl = document.getElementById("app");
const loginEl = document.getElementById("login-screen");

const router = createRouter({
  root: document.getElementById("content"),
  titleEl: document.getElementById("breadcrumb"),
  getMenuLinks: () => document.querySelectorAll(".sidebar a[data-page]"),
});

function showLogin() {
  setSession(null);
  appEl.hidden = true;
  loginEl.hidden = false;
  showLoginScreen(loginEl, () => start());
}

async function onLogout() {
  try { await logout(); } catch (e) { /* déjà déconnecté */ }
  showLogin();
}

async function showApp(user) {
  setSession(user, await getSettings());
  loginEl.hidden = true;
  loginEl.innerHTML = "";
  appEl.hidden = false;
  renderSidebar(document.getElementById("sidebar"));
  renderUserMenu(document.getElementById("user-menu"), onLogout);
  router.navigate();
}

// Au chargement : si la session (cookie) est encore valide, on entre directement dans l'application
async function start() {
  try {
    await showApp(await getMe());
  } catch (e) {
    showLogin();
  }
}

registerGlobalActions();
window.addEventListener("session-expired", () => { if (!appEl.hidden) showLogin(); });
window.addEventListener("settings-changed", () => {   // le nom de la plateforme a pu changer
  renderSidebar(document.getElementById("sidebar"));
  router.navigate();
});
window.addEventListener("user-changed", () => renderUserMenu(document.getElementById("user-menu"), onLogout));
start();
