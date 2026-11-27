// Page "Mon profil" : informations du compte, modification du nom / e-mail et du mot de passe
import { changePassword, getMe, updateProfile } from "../services/auth.js";
import { esc } from "../utils/html.js";
import { formatDate } from "../utils/format.js";
import { banner } from "../components/feedback.js";
import { toast } from "../components/toast.js";
import { getUser, initials, ROLE_LABELS, setSession } from "../state/session.js";

export async function mount(ctx) {
  ctx.setTitle("Mon profil");
  const user = await getMe();
  ctx.render(`
    <div class="card profile-head">
      <span class="avatar large">${esc(initials(user))}</span>
      <div><h2>${esc(user.full_name)}</h2>
        <div class="muted">@${esc(user.username)} · <span class="badge ${user.role === "admin" ? "admin" : ""}">${ROLE_LABELS[user.role]}</span></div>
        <div class="muted mt-8">Compte créé le ${formatDate(user.created_at)} · dernière connexion ${formatDate(user.last_login)}</div></div>
    </div>

    <div class="grid2 mt-24">
      <form class="card" id="profile-form">
        <h3>Informations personnelles</h3><p class="hint">Votre nom apparaît dans le menu et dans le journal d'activité.</p>
        <div id="profile-msg"></div>
        <label>Identifiant</label><input type="text" value="${esc(user.username)}" disabled>
        <label>Nom complet</label><input type="text" name="full_name" value="${esc(user.full_name)}" required>
        <label>Adresse e-mail</label><input type="email" name="email" value="${esc(user.email || "")}" placeholder="prenom.nom@entreprise.fr">
        <div class="actions mt-20"><span></span><button type="submit" class="primary">Enregistrer</button></div>
      </form>

      <form class="card" id="password-form">
        <h3>Mot de passe</h3><p class="hint">Au moins 8 caractères, avec au moins une lettre et un chiffre. Vos autres sessions seront déconnectées.</p>
        <div id="password-msg"></div>
        <label>Mot de passe actuel</label><input type="password" name="current" autocomplete="current-password" required>
        <label>Nouveau mot de passe</label><input type="password" name="next" autocomplete="new-password" required>
        <label>Confirmer le nouveau mot de passe</label><input type="password" name="confirm" autocomplete="new-password" required>
        <div class="actions mt-20"><span></span><button type="submit" class="primary">Changer le mot de passe</button></div>
      </form>
    </div>`);

  ctx.on("submit", "#profile-form", async (form, event) => {
    event.preventDefault();
    try {
      const updated = await updateProfile({ full_name: form.elements.full_name.value.trim(), email: form.elements.email.value.trim() });
      setSession({ ...getUser(), ...updated });
      window.dispatchEvent(new CustomEvent("user-changed"));   // met à jour le menu utilisateur
      ctx.$(".profile-head h2").textContent = updated.full_name;
      ctx.$("#profile-msg").innerHTML = "";
      toast("Profil mis à jour");
    } catch (e) {
      ctx.$("#profile-msg").innerHTML = banner(e.message);
    }
  });

  ctx.on("submit", "#password-form", async (form, event) => {
    event.preventDefault();
    const { current, next, confirm } = form.elements;
    if (next.value !== confirm.value) {
      ctx.$("#password-msg").innerHTML = banner("Les deux nouveaux mots de passe ne sont pas identiques.");
      return;
    }
    try {
      await changePassword(current.value, next.value);
      form.reset();
      ctx.$("#password-msg").innerHTML = "";
      toast("Mot de passe modifié");
    } catch (e) {
      ctx.$("#password-msg").innerHTML = banner(e.message);
    }
  });
}
