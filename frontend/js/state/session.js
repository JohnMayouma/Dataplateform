// Utilisateur connecté et paramètres de la plateforme, partagés par toutes les pages
let currentUser = null;
let platformSettings = {};

export function setSession(user, settings) {
  currentUser = user;
  if (settings) platformSettings = settings;
}

export const getUser = () => currentUser;
export const isAdmin = () => !!currentUser && currentUser.role === "admin";
export const getSettings = () => platformSettings;
export const setSettings = settings => { platformSettings = settings; };

export const ROLE_LABELS = { admin: "Administrateur", user: "Utilisateur" };

export function initials(user) {
  const parts = (user.full_name || user.username).trim().split(/\s+/);
  return ((parts[0] || "")[0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
