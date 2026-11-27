// API : jobs d'extraction (Partie 2 et 4 du sujet)
import { get, post } from "./http.js";

export const listJobs = () => get("/storage/jobs");
export const getJob = id => get(`/storage/jobs/${id}`);
export const getJobResult = id => get(`/storage/jobs/${id}/result`);
export const createJob = payload => post("/storage/jobs", payload);
export const retryJob = id => post(`/storage/jobs/${id}/retry`);
