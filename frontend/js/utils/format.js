// Fonctions d'affichage (dates, tailles, durées, nombres) au format français

export function formatNumber(n) {
  return n == null ? "–" : Number(n).toLocaleString("fr-FR");
}

export function formatDate(iso) {
  if (!iso) return "Jamais";
  return new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatBytes(n) {
  if (n == null) return "–";
  if (n < 1024) return n + " o";
  const units = ["Ko", "Mo", "Go"];
  let value = n / 1024, i = 0;
  while (value >= 1024 && i < units.length - 1) { value /= 1024; i++; }
  return value.toFixed(value < 10 ? 2 : 1).replace(".", ",") + " " + units[i];
}

export function formatDuration(seconds) {
  if (seconds < 60) return seconds.toFixed(1).replace(".", ",") + " s";
  return Math.floor(seconds / 60) + " min " + Math.round(seconds % 60) + " s";
}
