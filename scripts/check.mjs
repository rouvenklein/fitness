// Prüft, dass das Skript in index.html fehlerfrei geparst wird.
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (!scripts.length) throw new Error("Kein Skript gefunden");
scripts.forEach((s, i) => { new Function(s); console.log(`Skript ${i + 1}: ok (${s.length} Zeichen)`); });
