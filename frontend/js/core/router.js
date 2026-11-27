// Routeur par hash (#/jobs/abc123). Chaque page est un module chargé à la demande (import dynamique).
import { createContext } from "./context.js";
import { banner, emptyState } from "../components/feedback.js";
import { getUser, isAdmin } from "../state/session.js";

// path : segments de l'adresse, ":nom" = paramètre. menu : entrée du menu à mettre en surbrillance.
// admin : page réservée aux administrateurs.
const ROUTES = [
  { path: "dashboard",                        menu: "dashboard", load: () => import("../pages/dashboard.js") },
  { path: "sources",                          menu: "sources",  load: () => import("../pages/sources/list.js") },
  { path: "sources/new",                      menu: "sources",  load: () => import("../pages/sources/new.js"), admin: true },
  { path: "explorer",                         menu: "explorer", load: () => import("../pages/explorer.js") },
  { path: "explorer/:sourceId",               menu: "explorer", load: () => import("../pages/explorer.js") },
  { path: "extract/:sourceId/:table",         menu: "explorer", load: () => import("../pages/extract/index.js") },
  { path: "storage",                          menu: "storage",  load: () => import("../pages/storage/list.js") },
  { path: "storage/:catalog/:schema/:table",  menu: "storage",  load: () => import("../pages/storage/detail.js") },
  { path: "jobs",                             menu: "jobs",     load: () => import("../pages/jobs/list.js") },
  { path: "jobs/:id",                         menu: "jobs",     load: () => import("../pages/jobs/detail.js") },
  { path: "sql",                              menu: "sql",      load: () => import("../pages/sql/index.js") },
  { path: "perf",                             menu: "perf",     load: () => import("../pages/performance/index.js") },
  { path: "profile",                          menu: "profile",  load: () => import("../pages/profile.js") },
  { path: "users",                            menu: "users",    load: () => import("../pages/admin/users.js"), admin: true },
  { path: "activity",                         menu: "activity", load: () => import("../pages/admin/activity.js"), admin: true },
  { path: "settings",                         menu: "settings", load: () => import("../pages/admin/settings.js"), admin: true },
];

const HOME = "dashboard";

function findRoute(segments) {
  for (const route of ROUTES) {
    const pattern = route.path.split("/");
    if (pattern.length !== segments.length) continue;
    const params = {};
    const matches = pattern.every((part, i) => {
      if (!part.startsWith(":")) return part === segments[i];
      params[part.slice(1)] = decodeURIComponent(segments[i]);
      return true;
    });
    if (matches) return { route, params };
  }
  return null;
}

// getMenuLinks : fonction, car le menu est reconstruit à chaque connexion (il dépend du rôle)
export function createRouter({ root, titleEl, getMenuLinks }) {
  let navigationId = 0;   // identifie la navigation en cours
  let controller = null;  // supprime les écouteurs de la page précédente
  let timer = null;       // réaffichage automatique de la page courante

  async function navigate() {
    const id = ++navigationId;
    clearTimeout(timer);
    if (controller) controller.abort();
    controller = new AbortController();
    if (!getUser()) return;   // pas connecté : l'écran de connexion est affiché

    const segments = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    const found = findRoute(segments.length ? segments : [HOME]);
    getMenuLinks().forEach(a => a.classList.toggle("active", !!found && a.dataset.page === found.route.menu));

    const ctx = createContext({
      root, titleEl,
      params: found ? found.params : {},
      signal: controller.signal,
      isCurrent: () => id === navigationId,
      schedule: (callback, delay) => { clearTimeout(timer); timer = setTimeout(callback, delay); },
    });

    try {
      if (!found) throw new Error("Page introuvable");
      if (found.route.admin && !isAdmin()) {
        ctx.setTitle("Accès refusé");
        ctx.render(emptyState({
          title: "Accès réservé aux administrateurs",
          text: "Votre compte n'a pas les droits nécessaires pour ouvrir cette page. Demandez à un administrateur si besoin.",
          action: `<a class="btn primary" href="#/${HOME}">Retour au tableau de bord</a>`,
        }));
        return;
      }
      const page = await found.route.load();
      await page.mount(ctx);
    } catch (error) {
      ctx.render(banner("Erreur : " + error.message));
    }
  }

  window.addEventListener("hashchange", navigate);
  return { navigate };
}
