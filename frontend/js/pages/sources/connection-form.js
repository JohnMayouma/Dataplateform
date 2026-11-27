// Formulaire "Ajouter une connexion SQL Server" : HTML, lecture des champs et validation

export const formHtml = `
  <form class="card" id="form">
    <div class="section">
      <h3>Connexion</h3><p class="hint">La façon dont cette source apparaît dans la plateforme.</p>
      <div class="row">
        <div><label>Type de base de données</label><input type="text" value="Microsoft SQL Server" disabled data-fixed></div>
        <div><label>Nom de la connexion</label><input type="text" name="name" placeholder="erp-production">
          <div class="muted">Nom unique, affiché dans les listes et les jobs.</div></div>
      </div>
    </div>
    <div class="section">
      <h3>Serveur</h3><p class="hint">L'emplacement où la base est hébergée.</p>
      <div class="row">
        <div><label>Serveur / Hôte</label><input type="text" name="host" placeholder="sql-erp-prod.corp.internal"><div class="muted">Nom d'hôte ou adresse IP.</div></div>
        <div class="small"><label>Port</label><input type="number" name="port" value="1433"><div class="muted">1433 par défaut.</div></div>
      </div>
      <label>Nom de la base de données</label><input type="text" name="database" placeholder="ERP_PROD">
    </div>
    <div class="section">
      <h3>Authentification</h3><p class="hint">Le compte utilisé par la plateforme pour lire la base.</p>
      <label>Méthode d'authentification</label>
      <select disabled data-fixed><option>Authentification SQL Server</option></select>
      <div class="row">
        <div><label>Nom d'utilisateur</label><input type="text" name="username"></div>
        <div><label>Mot de passe</label>
          <div class="pwd"><input type="password" name="password"><button type="button" data-action="toggle-password">👁</button></div></div>
      </div>
    </div>
    <details class="section">
      <summary>Paramètres avancés (facultatif)</summary>
      <p class="hint">Chiffrement et délai de connexion. Les valeurs par défaut conviennent à la plupart des serveurs.</p>
      <label class="check"><input type="checkbox" name="encrypt"> Chiffrer la connexion</label>
      <label class="check"><input type="checkbox" name="trust_cert" checked> Faire confiance au certificat du serveur</label>
      <label>Délai de connexion (secondes)</label><input type="number" name="timeout" value="30">
    </details>
    <div class="actions">
      <a class="btn" href="#/sources">Annuler</a>
      <div class="right">
        <span class="muted" id="test-state">Pas encore testée</span>
        <button type="button" id="btn-test" data-action="test">⚡ Tester la connexion</button>
        <button type="button" class="primary" id="btn-save" data-action="save" disabled>Enregistrer la connexion</button>
      </div>
    </div>
  </form>`;

export const idlePanelHtml = `
  <h3>Test de connexion</h3>
  <p class="muted">Pas encore testée</p>
  <p>Lancez un test pour vérifier que la plateforme peut joindre ce serveur et s'y authentifier avec ces identifiants.</p>
  <p class="muted">Le test se déroule en quatre étapes : joindre le serveur, sécuriser la connexion, s'authentifier, puis ouvrir la base. Rien n'est enregistré tant que vous n'avez pas choisi Enregistrer la connexion.</p>`;

export function readForm(form) {
  const text = name => form.elements[name].value.trim();
  return {
    name: text("name"), host: text("host"), port: parseInt(text("port")) || 1433, database: text("database"),
    username: text("username"), password: form.elements.password.value,
    encrypt: form.elements.encrypt.checked, trust_cert: form.elements.trust_cert.checked,
    timeout: parseInt(text("timeout")) || 30,
  };
}

const REQUIRED = {
  name: "Saisissez un nom de connexion.", host: "Saisissez le serveur.", database: "Saisissez le nom de la base.",
  username: "Vérifiez le nom d'utilisateur.", password: "Vérifiez le mot de passe.",
};

// Affiche une erreur sous chaque champ obligatoire vide. Retourne true si tout est rempli.
export function validate(form, data) {
  let valid = true;
  form.querySelectorAll(".field-error").forEach(e => e.remove());
  for (const field in REQUIRED) {
    const input = form.elements[field];
    input.classList.remove("invalid");
    if (data[field]) continue;
    valid = false;
    input.classList.add("invalid");
    input.parentElement.insertAdjacentHTML("beforeend", `<div class="field-error">${REQUIRED[field]}</div>`);
  }
  return valid;
}

// Bloque le formulaire pendant un test (les champs marqués data-fixed restent toujours désactivés)
export function setLocked(form, locked) {
  form.querySelectorAll("input, select").forEach(el => { el.disabled = locked || el.hasAttribute("data-fixed"); });
  const button = form.querySelector("#btn-test");
  button.disabled = locked;
  button.textContent = locked ? "Test en cours…" : "⚡ Tester la connexion";
}
