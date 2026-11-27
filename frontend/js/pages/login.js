// Écran de connexion (affiché tant que personne n'est connecté)
import { login } from "../services/auth.js";
import { banner } from "../components/feedback.js";
import { icon } from "../components/icons.js";

const FEATURES = [
  ["database", "Connexion à SQL Server et exploration des tables"],
  ["layers", "Extraction par lots vers Parquet, partitionnée, dans un stockage S3"],
  ["terminal", "Tables cataloguées et interrogeables en SQL avec Trino"],
];

export function showLoginScreen(container, onSuccess) {
  container.innerHTML = `
    <div class="login">
      <section class="login-brand">
        <div class="brand"><span class="brand-logo">${icon("logo", 18)}</span><span>Data Platform</span></div>
        <div>
          <h1>Vos données relationnelles, prêtes pour l'analyse.</h1>
          <p>Extrayez vos tables, stockez-les au format Parquet et interrogez-les en SQL, le tout avec des outils open source.</p>
          <ul class="login-features">
            ${FEATURES.map(([name, text]) => `<li><span class="feature-icon">${icon(name)}</span>${text}</li>`).join("")}
          </ul>
        </div>
        <div class="pipeline">SQL Server → Parquet → S3 → Hive Metastore → Trino</div>
      </section>

      <section class="login-panel">
        <div class="login-card">
          <h2>Connexion</h2>
          <p class="subtitle">Bienvenue ! Connectez-vous pour accéder à la plateforme.</p>
          <div id="login-error"></div>
          <form id="login-form" novalidate>
            <label for="login-username">Identifiant</label>
            <input type="text" id="login-username" name="username" autocomplete="username" placeholder="ex : admin" required>
            <label for="login-password">Mot de passe</label>
            <div class="pwd">
              <input type="password" id="login-password" name="password" autocomplete="current-password" required>
              <button type="button" id="toggle-password" aria-label="Afficher le mot de passe">👁</button>
            </div>
            <button type="submit" class="primary">Se connecter</button>
          </form>
          <p class="muted login-note">${icon("shield", 14)} Accès réservé aux comptes créés par un administrateur.</p>
        </div>
      </section>
    </div>`;

  const form = container.querySelector("#login-form");
  const error = container.querySelector("#login-error");
  container.querySelector("#toggle-password").addEventListener("click", () => {
    const input = form.elements.password;
    input.type = input.type === "password" ? "text" : "password";
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const username = form.elements.username.value.trim();
    const password = form.elements.password.value;
    if (!username || !password) {
      error.innerHTML = banner("Saisissez votre identifiant et votre mot de passe.");
      return;
    }
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    button.textContent = "Connexion…";
    try {
      await login(username, password);
      onSuccess();
    } catch (e) {
      error.innerHTML = banner(e.message);
      form.elements.password.value = "";
      form.elements.password.focus();
      button.disabled = false;
      button.textContent = "Se connecter";
    }
  });
  form.elements.username.focus();
}
