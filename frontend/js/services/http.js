// Client HTTP unique : toutes les pages passent par ici pour parler à l'API.
// Le cookie de session est envoyé automatiquement par le navigateur (même origine).

export async function request(method, url, body) {
  const options = { method, credentials: "same-origin" };
  if (body !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) {
    // session expirée ou compte désactivé : l'application revient à l'écran de connexion
    if (response.status === 401 && !url.startsWith("/auth/")) {
      window.dispatchEvent(new CustomEvent("session-expired"));
    }
    const detail = typeof data.detail === "string" ? data.detail : "Erreur serveur";
    throw new Error(detail);
  }
  return data;
}

export const get = url => request("GET", url);
export const post = (url, body) => request("POST", url, body);
export const del = url => request("DELETE", url);
