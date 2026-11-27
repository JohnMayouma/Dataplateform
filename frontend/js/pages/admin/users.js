// Page "Utilisateurs" (administrateurs) : liste, recherche, création, modification, activation, mot de passe, suppression
import { createUser, deleteUser, listUsers, resetPassword, updateUser } from "../../services/users.js";
import { esc } from "../../utils/html.js";
import { formatDate } from "../../utils/format.js";
import { pageHeader } from "../../components/feedback.js";
import { icon } from "../../components/icons.js";
import { confirmAction, openModal } from "../../components/modal.js";
import { toast } from "../../components/toast.js";
import { getUser, initials, ROLE_LABELS } from "../../state/session.js";

const PASSWORD_RULE = "Au moins 8 caractères, avec au moins une lettre et un chiffre.";

export async function mount(ctx) {
  ctx.setTitle("Administration / Utilisateurs");
  const state = { users: [], search: "", role: "all" };

  const reload = async () => { state.users = await listUsers(); draw(); };
  const draw = () => ctx.render(view(state));
  const byId = id => state.users.find(u => u.id === Number(id));

  ctx.actions({
    create: () => openModal({
      title: "Nouvel utilisateur", submitLabel: "Créer le compte", body: userFields(null),
      onSubmit: async form => {
        const data = readFields(form);
        if (data.password !== form.elements.confirm.value) throw new Error("Les deux mots de passe ne sont pas identiques.");
        const user = await createUser(data);
        toast(`Compte « ${user.username} » créé`);
        await reload();
      },
    }),
    edit: el => {
      const user = byId(el.dataset.id);
      openModal({
        title: "Modifier " + user.username, body: userFields(user),
        onSubmit: async form => {
          const { full_name, email, role } = readFields(form);
          await updateUser(user.id, { full_name, email, role });
          toast("Utilisateur modifié");
          await reload();
        },
      });
    },
    password: el => {
      const user = byId(el.dataset.id);
      openModal({
        title: "Nouveau mot de passe pour " + user.username, submitLabel: "Changer le mot de passe",
        body: `<p class="muted">${PASSWORD_RULE} Communiquez-le à l'utilisateur de façon sûre.</p>
          <label>Nouveau mot de passe</label><input type="password" name="password" autocomplete="new-password" required>
          <label>Confirmer</label><input type="password" name="confirm" autocomplete="new-password" required>`,
        onSubmit: async form => {
          if (form.elements.password.value !== form.elements.confirm.value) throw new Error("Les deux mots de passe ne sont pas identiques.");
          await resetPassword(user.id, form.elements.password.value);
          toast("Mot de passe réinitialisé");
        },
      });
    },
    toggle: async el => {
      const user = byId(el.dataset.id);
      try {
        await updateUser(user.id, { active: !user.active });
        toast(user.active ? `Compte « ${user.username} » désactivé` : `Compte « ${user.username} » réactivé`);
        await reload();
      } catch (e) { toast(e.message, "error"); }
    },
    delete: el => {
      const user = byId(el.dataset.id);
      confirmAction({
        title: "Supprimer le compte", confirmLabel: "Supprimer",
        message: `Le compte <b>${esc(user.username)}</b> (${esc(user.full_name)}) sera supprimé définitivement. Ses actions restent visibles dans le journal d'activité.`,
        onConfirm: async () => { await deleteUser(user.id); toast("Compte supprimé"); await reload(); },
      });
    },
    role: el => { state.role = el.dataset.role; draw(); },
  });

  ctx.on("input", "#user-search", input => {
    state.search = input.value;
    draw();
    const field = ctx.$("#user-search");
    field.focus();
    field.setSelectionRange(state.search.length, state.search.length);
  });

  await reload();
}

function view({ users, search, role }) {
  const me = getUser();
  const query = search.toLowerCase();
  const shown = users.filter(u => (role === "all" || u.role === role) &&
    (u.username + " " + u.full_name + " " + (u.email || "")).toLowerCase().includes(query));
  const count = r => users.filter(u => u.role === r).length;
  const filter = (key, label, n) => `<button class="${role === key ? "active" : ""}" data-action="role" data-role="${key}">${label} ${n}</button>`;

  const rows = shown.map(u => {
    const self = u.id === me.id;
    return `
    <tr>
      <td><div class="identity"><span class="avatar">${esc(initials(u))}</span>
        <div><b>${esc(u.full_name)}${self ? ` <span class="muted">(vous)</span>` : ""}</b><span class="muted">@${esc(u.username)}${u.email ? " · " + esc(u.email) : ""}</span></div></div></td>
      <td><span class="badge plain ${u.role === "admin" ? "admin" : ""}">${ROLE_LABELS[u.role]}</span></td>
      <td><span class="badge ${u.active ? "connected" : "failed"}">${u.active ? "Actif" : "Désactivé"}</span></td>
      <td>${u.last_login ? formatDate(u.last_login) : `<span class="muted">Jamais</span>`}</td>
      <td>${formatDate(u.created_at)}</td>
      <td><div class="row-actions">
        <button class="small" data-action="edit" data-id="${u.id}">Modifier</button>
        <button class="small" data-action="password" data-id="${u.id}">Mot de passe</button>
        ${self ? "" : `<button class="small" data-action="toggle" data-id="${u.id}">${u.active ? "Désactiver" : "Activer"}</button>
        <button class="small danger" data-action="delete" data-id="${u.id}">Supprimer</button>`}
      </div></td>
    </tr>`;
  }).join("");

  return `
    ${pageHeader({ title: "Utilisateurs", subtitle: "Comptes qui peuvent se connecter à la plateforme. Les administrateurs gèrent les sources, les utilisateurs et les paramètres ; les utilisateurs explorent, extraient et interrogent les données.",
                   actions: `<button class="primary" data-action="create">${icon("plus", 16)} Nouvel utilisateur</button>` })}
    <div class="mini-stats">
      <span class="pill">Comptes<b>${users.length}</b></span>
      <span class="pill">Actifs<b>${users.filter(u => u.active).length}</b></span>
      <span class="pill">Administrateurs<b>${count("admin")}</b></span>
    </div>
    <div class="toolbar">
      <input type="search" id="user-search" placeholder="Rechercher par nom, identifiant ou e-mail" value="${esc(search)}">
      <div class="filters">${filter("all", "Tous", users.length)}${filter("admin", "Administrateurs", count("admin"))}${filter("user", "Utilisateurs", count("user"))}</div>
    </div>
    ${shown.length ? `<table><tr><th>Utilisateur</th><th>Rôle</th><th>Statut</th><th>Dernière connexion</th><th>Créé le</th><th></th></tr>${rows}</table>`
                   : `<div class="empty"><h2>Aucun utilisateur trouvé</h2><p>Modifiez la recherche ou le filtre.</p></div>`}`;
}

// Champs du formulaire de création (user = null) ou de modification
function userFields(user) {
  const value = key => esc(user ? user[key] || "" : "");
  const roleOption = (role, label) => `<option value="${role}" ${user && user.role === role ? "selected" : ""}>${label}</option>`;
  return `
    ${user ? "" : `<label>Identifiant</label><input type="text" name="username" placeholder="prenom.nom" required>
      <div class="muted">3 à 30 caractères : lettres minuscules, chiffres, point, tiret.</div>`}
    <label>Nom complet</label><input type="text" name="full_name" value="${value("full_name")}" required>
    <label>Adresse e-mail</label><input type="email" name="email" value="${value("email")}" placeholder="facultatif">
    <label>Rôle</label>
    <select name="role">${roleOption("user", "Utilisateur : explorer, extraire, interroger")}${roleOption("admin", "Administrateur : tous les droits")}</select>
    ${user ? "" : `<label>Mot de passe initial</label><input type="password" name="password" autocomplete="new-password" required>
      <div class="muted">${PASSWORD_RULE}</div>
      <label>Confirmer le mot de passe</label><input type="password" name="confirm" autocomplete="new-password" required>`}`;
}

function readFields(form) {
  const v = name => (form.elements[name] ? form.elements[name].value.trim() : undefined);
  return { username: v("username"), full_name: v("full_name"), email: v("email") || "", role: v("role"),
           password: form.elements.password ? form.elements.password.value : undefined };
}
