// API : sources de données et exploration (Partie 1 et 4 du sujet)
import { get, post } from "./http.js";

export const listSources = () => get("/sources");
export const createSource = data => post("/sources", data);
export const testConnection = data => post("/sources/test", data);   // test avant enregistrement
export const testSource = id => post(`/sources/${id}/test`);          // test d'une source enregistrée
export const listTables = id => get(`/sources/${id}/tables`);
export const listColumns = (id, table) => get(`/sources/${id}/tables/${table}/columns`);
export const previewSelection = (id, table, selection) => post(`/sources/${id}/tables/${table}/preview`, selection);
