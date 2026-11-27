// Le "contexte" est l'objet donné à chaque page quand elle s'affiche.
// Il lui évite de toucher directement au DOM global et il est invalidé dès qu'on change de page :
// une requête qui répond trop tard ne peut donc pas écraser la page suivante.

export function createContext({ root, titleEl, params, signal, isCurrent, schedule }) {
  const detached = () => document.createElement("div");   // "poubelle" renvoyée aux pages périmées

  const ctx = {
    params,
    isCurrent,

    render(html) { if (isCurrent()) root.innerHTML = html; },
    setTitle(text) { if (isCurrent()) titleEl.textContent = text; },
    poll(callback, delay) { if (isCurrent()) schedule(callback, delay); },   // réaffichage automatique

    $(selector) { return isCurrent() ? root.querySelector(selector) : detached(); },
    $$(selector) { return isCurrent() ? [...root.querySelectorAll(selector)] : []; },

    // Écouteur délégué : un seul listener sur la page, supprimé automatiquement au changement de page
    on(type, selector, handler) {
      root.addEventListener(type, event => {
        const el = event.target.closest(selector);
        if (el && root.contains(el)) handler(el, event);
      }, { signal });
    },

    // Raccourci : <button data-action="nom"> appelle handlers.nom(bouton, événement)
    actions(handlers) {
      ctx.on("click", "[data-action]", (el, event) => {
        const handler = handlers[el.dataset.action];
        if (handler) handler(el, event);
      });
    },
  };
  return ctx;
}
