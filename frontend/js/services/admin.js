// API : paramètres, état des services, journal d'activité et tableau de bord
import { get, request } from "./http.js";

export const getSettings = () => get("/settings");
export const saveSettings = values => request("PUT", "/settings", { values });
export const getHealth = () => get("/system/health");
// search : texte cherché partout ; action : type d'action (début de son nom)
export function getActivity({ search = "", action = "", limit = 200 } = {}) {
  const params = new URLSearchParams({ limit });
  if (search) params.set("search", search);
  if (action) params.set("action", action);
  return get("/activity?" + params);
}
export const getDashboard = () => get("/dashboard");
