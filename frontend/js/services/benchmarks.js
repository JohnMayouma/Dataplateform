// API : benchmark de performance (Partie 5)
import { get, post } from "./http.js";

export const latestBenchmark = () => get("/benchmarks/latest");
export const listScenarios = () => get("/benchmarks/scenarios");
export const runBenchmark = () => post("/benchmarks/run", {});
