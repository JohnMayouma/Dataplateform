// API : tables du catalogue et requêtes SQL via Trino (Partie 3)
import { get, post, del } from "./http.js";

export const listCatalogTables = () => get("/storage/tables");
export const getCatalogTable = (catalog, schema, table) => get(`/storage/tables/${catalog}/${schema}/${table}`);
export const deleteCatalogTable = (catalog, schema, table) => del(`/storage/tables/${catalog}/${schema}/${table}`);
export const runQuery = (sql, catalog) => post("/query", { sql, catalog });
