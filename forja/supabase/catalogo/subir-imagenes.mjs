#!/usr/bin/env node
/**
 * Sube las imagenes del dataset al bucket publico `exercise-media` de Supabase
 * Storage, en free-exercise-db/<path>. Idempotente: si el objeto ya existe se
 * omite. Sin dependencias nuevas: fetch + REST de Storage.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node subir-imagenes.mjs
 *
 * Exit 1 si alguna imagen falla tras los reintentos.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mediaPath } from "./mapeo.mjs";

const DIR = dirname(fileURLToPath(import.meta.url));
const DATASET = JSON.parse(readFileSync(join(DIR, "free-exercise-db.f00c92c.json"), "utf8"));

const SHA = "f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5";
const RAW = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${SHA}/exercises`;
const BUCKET = "exercise-media";
const CONCURRENCIA = 8;
const REINTENTOS = 3;

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !KEY) {
  console.error("Faltan SUPABASE_URL y/o SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const headers = { apikey: KEY, authorization: `Bearer ${KEY}` };

const imagenes = DATASET.flatMap((e) => e.images);

async function existe(path) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "HEAD",
    headers,
  });
  // Storage local devuelve 400 (no 404) para objetos inexistentes.
  if (r.status === 404 || r.status === 400) return false;
  if (!r.ok) throw new Error(`HEAD ${path} -> ${r.status}`);
  return true;
}

async function subir(image) {
  const path = mediaPath(image);
  if (await existe(path)) return "skipped";
  const img = await fetch(`${RAW}/${image}`);
  if (!img.ok) throw new Error(`descarga ${image} -> ${img.status}`);
  const body = Buffer.from(await img.arrayBuffer());
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: {
      ...headers,
      "content-type": "image/jpeg",
      "cache-control": "31536000",
      "x-upsert": "false",
    },
    body,
  });
  if (!r.ok) throw new Error(`upload ${path} -> ${r.status} ${await r.text()}`);
  return "uploaded";
}

async function conReintentos(image) {
  for (let i = 1; i <= REINTENTOS; i++) {
    try {
      return await subir(image);
    } catch (e) {
      if (i === REINTENTOS) throw e;
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
}

let uploaded = 0,
  skipped = 0;
const fallos = [];
let i = 0;
async function worker() {
  while (i < imagenes.length) {
    const image = imagenes[i++];
    try {
      const r = await conReintentos(image);
      if (r === "uploaded") uploaded++;
      else skipped++;
    } catch (e) {
      fallos.push(`${image}: ${e.message}`);
    }
    if ((uploaded + skipped + fallos.length) % 100 === 0)
      console.log(`  ${uploaded + skipped + fallos.length}/${imagenes.length}…`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCIA }, worker));

console.log(`Listo: ${uploaded} subidas, ${skipped} ya existian, ${fallos.length} fallidas`);
fallos.forEach((f) => console.error(`  - ${f}`));
if (fallos.length) process.exit(1);
