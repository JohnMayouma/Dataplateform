// API : connexion, déconnexion, profil et mot de passe de l'utilisateur connecté
import { get, post, request } from "./http.js";

export const login = (username, password) => post("/auth/login", { username, password });
export const logout = () => post("/auth/logout");
export const getMe = () => get("/auth/me");
export const updateProfile = data => request("PUT", "/auth/me", data);
export const changePassword = (currentPassword, newPassword) =>
  post("/auth/me/password", { current_password: currentPassword, new_password: newPassword });
