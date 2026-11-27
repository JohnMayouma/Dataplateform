// Cadre de l'application : menu latéral (selon le rôle) et menu de l'utilisateur dans la barre du haut
import { esc } from "../utils/html.js";
import { icon } from "./icons.js";
import { getSettings, getUser, initials, isAdmin, ROLE_LABELS } from "../state/session.js";

// [page, libellé, icône] ; "admin: true" = section visible seulement par les administrateurs
const MENU = [
  { items: [["dashboard", "Tableau de bord", "home"]] },
  { title: "Données", items: [["sources", "Data Sources", "database"], ["explorer", "Source Explorer", "search"], ["storage", "Storage", "archive"], ["jobs", "Storage Jobs", "jobs"]] },
  { title: "Analyse", items: [["sql", "Console SQL", "terminal"], ["perf", "Performance", "chart"]] },
  { title: "Administration", admin: true, items: [["users", "Utilisateurs", "users"], ["activity", "Journal d'activité", "list"], ["settings", "Paramètres", "settings"]] },
];

export function renderSidebar(container) {
  const name = getSettings().platform_name || "Data Platform";
  document.title = name;
  const sections = MENU.filter(s => !s.admin || isAdmin()).map(section => `
    ${section.title ? `<div class="nav-section">${section.title}</div>` : ""}
    ${section.items.map(([page, label, iconName]) => `<a href="#/${page}" data-page="${page}">${icon(iconName)}<span>${label}</span></a>`).join("")}`).join("");
  container.innerHTML = `
    <div class="brand"><span class="brand-logo">${icon("logo", 18)}</span><span>${esc(name)}</span></div>
    <nav>${sections}</nav>
    <div class="sidebar-footer">SQL Server → Parquet → S3 → Trino</div>`;
}

export function renderUserMenu(container, onLogout) {
  const user = getUser();
  container.innerHTML = `
    <div class="user-menu">
      <button type="button" class="user-button" aria-haspopup="true" aria-expanded="false">
        <span class="avatar">${esc(initials(user))}</span>
        <span class="who"><b>${esc(user.full_name)}</b><span>${ROLE_LABELS[user.role]}</span></span>
        ${icon("chevron", 16)}
      </button>
      <div class="dropdown" hidden>
        <div class="dropdown-head"><b>${esc(user.full_name)}</b><div class="muted">@${esc(user.username)}${user.email ? " · " + esc(user.email) : ""}</div></div>
        <a href="#/profile">${icon("user", 16)} Mon profil</a>
        ${isAdmin() ? `<a href="#/settings">${icon("settings", 16)} Paramètres</a>` : ""}
        <button type="button" class="logout">${icon("logout", 16)} Se déconnecter</button>
      </div>
    </div>`;

  const button = container.querySelector(".user-button");
  const menu = container.querySelector(".dropdown");
  const setOpen = open => { menu.hidden = !open; button.setAttribute("aria-expanded", String(open)); };
  button.addEventListener("click", event => { event.stopPropagation(); setOpen(menu.hidden); });
  menu.addEventListener("click", event => { if (event.target.closest("a")) setOpen(false); });
  container.querySelector(".logout").addEventListener("click", onLogout);
  document.addEventListener("click", event => { if (!container.contains(event.target)) setOpen(false); });
}
