// API : gestion des utilisateurs (administrateurs)
import { get, post, del, request } from "./http.js";

export const listUsers = () => get("/users");
export const createUser = data => post("/users", data);
export const updateUser = (id, data) => request("PUT", `/users/${id}`, data);
export const resetPassword = (id, newPassword) => post(`/users/${id}/password`, { new_password: newPassword });
export const deleteUser = id => del(`/users/${id}`);
