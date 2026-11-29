// E2E de navegador — logger completo y flujo offline contra el build de PRODUCCIÓN (SW activo).
// Requisitos: `supabase start`, API en :3001 y web en :3000 con `pnpm build` + `pnpm --filter @forja/web start`
// (en dev el SW está desactivado). Chrome local (CHROME_PATH para otra ruta).
// Uso: pnpm --filter @forja/e2e e2e:web
import fs from "node:fs";
import puppeteer from "puppeteer-core";
import { call, check, config, finish, near, newUser, onboard, section, sleep } from "./lib.mjs";

const WEB = config.web;
const SHOTS = new URL("./shots/", import.meta.url).pathname;
fs.mkdirSync(SHOTS, { recursive: true });

/* ===== Usuario y rutina de prueba ===== */
const user = await newUser("web");
await onboard(user, `e2e_web_${String(Date.now()).slice(-8)}`);
const api = (method, path, body) => call(user.token, method, path, body);
// El catálogo son 876 ejercicios paginados; buscar por nombre exacto en vez de paginar todo.
const byQ = async (q, name) => (await api("GET", `/exercises?q=${encodeURIComponent(q)}`)).body.items.find((e) => e.name === name);
const BENCH = await byQ("press banca", "Press banca");
const SQUAT = await byQ("sentadilla trasera", "Sentadilla trasera");
const DEAD = await byQ("peso muerto", "Peso muerto");
const ROUTINE_NAME = "E2E Fuerza";
await api("POST", "/routines", {
  name: ROUTINE_NAME,
  exercises: [
    { exercise_id: BENCH.id, position: 1, sets: [{ position: 1, target_reps: 8, target_weight_kg: 60 }, { position: 2, target_reps: 8, target_weight_kg: 62.5 }] },
    { exercise_id: SQUAT.id, position: 2, sets: [{ position: 1, target_reps: 5, target_weight_kg: 80 }] },
  ],
});

/* ===== Navegador ===== */
const browser = await puppeteer.launch({ executablePath: config.chrome, headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));

const text = () => page.evaluate(() => document.body.innerText);
const waitText = (re, timeout = 15000) =>
  page.waitForFunction((src) => new RegExp(src, "i").test(document.body.innerText), { timeout }, re.source);
const shot = (n) => page.screenshot({ path: `${SHOTS}${n}.png` });
async function clickLabel(label) {
  const el = await page.waitForSelector(`[aria-label="${label}"]`, { visible: true, timeout: 10000 });
  await el.click();
}
async function clickText(t) {
  const h = await page.waitForFunction(
    (t) => [...document.querySelectorAll("button, a")].find((b) => b.innerText.trim() === t && b.offsetParent !== null),
    { timeout: 10000 },
    t,
  );
  await h.asElement().click();
}
/** IndexedDB "forja" leída directamente (Dexie no está expuesto en window). */
const idb = () =>
  page.evaluate(
    () =>
      new Promise((res, rej) => {
        const req = indexedDB.open("forja");
        req.onerror = () => rej(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const out = {};
          const tx = db.transaction(["workouts", "outbox"], "readonly");
          tx.objectStore("workouts").getAll().onsuccess = (e) => (out.workouts = e.target.result);
          tx.objectStore("outbox").getAll().onsuccess = (e) => (out.outbox = e.target.result);
          tx.oncomplete = () => {
            db.close();
            res(out);
          };
        };
      }),
  );
/** Sondea hasta que `fn` devuelva algo truthy; tolera navegaciones en curso. */
async function waitFor(fn, timeout = 15000, every = 300) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    let v = null;
    try {
      v = await fn();
    } catch {
      /* contexto destruido por una navegación */
    }
    if (v) return v;
    await sleep(every);
  }
  return null;
}
/** Cierra los diálogos de celebración uno por uno y devuelve su texto. */
async function drainDialogs(firstTimeout = 8000) {
  const textos = [];
  let timeout = firstTimeout;
  for (let i = 0; i < 8; i++) {
    const t = await waitFor(
      async () => ((await page.$('[role="dialog"]')) ? page.evaluate(() => document.querySelector('[role="dialog"]').innerText) : null),
      timeout,
    );
    if (!t) break;
    textos.push(t);
    await clickText("Continuar");
    await sleep(500);
    timeout = 2500; // la siguiente aparece enseguida si la hay
  }
  return textos;
}
const completedSets = (w) => w.exercises.flatMap((e) => e.sets).filter((s) => s.is_completed).length;

try {
  section("Login y service worker");
  await page.goto(`${WEB}/login`, { waitUntil: "networkidle0" });
  await page.type("input[type=email]", user.email);
  await page.type("input[type=password]", user.password);
  await Promise.all([page.waitForFunction(() => location.pathname === "/hoy", { timeout: 20000 }), page.click("button[type=submit]")]);
  check("login → /hoy", true);
  const swReady = await page.evaluate(async () => {
    const r = await Promise.race([navigator.serviceWorker.ready, new Promise((res) => setTimeout(() => res(null), 10000))]);
    return !!r?.active;
  });
  check("service worker activo", swReady);
  const loginHtml = await (await fetch(`${WEB}/login`)).text();
  const splashLinks = [...loginHtml.matchAll(/rel="apple-touch-startup-image"/g)].length;
  check("/login declara 32 apple-touch-startup-image", splashLinks === 32, splashLinks);
  const splashHref = loginHtml.match(/href="(\/splash\/[^"]+)"/)?.[1];
  const splashRes = splashHref ? await fetch(`${WEB}${splashHref}`) : null;
  check("la primera splash devuelve 200 image/png",
    splashRes?.status === 200 && splashRes.headers.get("content-type") === "image/png",
    `${splashRes?.status} ${splashRes?.headers.get("content-type")}`);
  // Precalentar el caché del SW con las rutas que se usarán offline
  for (const p of ["/entrenar", "/hoy", "/sesion"]) await page.goto(`${WEB}${p}`, { waitUntil: "networkidle0" });

  section("Sesión online desde rutina");
  await page.goto(`${WEB}/entrenar`, { waitUntil: "networkidle0" });
  await clickLabel(`Empezar ${ROUTINE_NAME}`);
  await page.waitForFunction(() => location.pathname === "/sesion", { timeout: 10000 });
  await waitText(/Press banca/);
  check("arranca en /sesion con la rutina", /Press banca/i.test(await text()));
  check("peso precargado de la rutina (60)", /\b60\b/.test(await text()));
  for (let i = 0; i < 3; i++) {
    await clickText("COMPLETAR SERIE");
    await sleep(400);
  }
  let local = await idb();
  check("cada serie escribe en IndexedDB (local-first)", local.workouts.length === 1 && completedSets(local.workouts[0]) === 3);
  await clickText("Finalizar entrenamiento");
  await waitText(/ENTRENAMIENTO TERMINADO/);
  await sleep(1500); // count-up
  await shot("01-online-resumen");
  let t = await text();
  check("resumen: volumen 1,380 kg", /1,380\s*kg/.test(t), t.slice(0, 200));
  check("resumen: 3 series", /\b3\s*\n?\s*series/.test(t));
  let prCards = 0;
  while (/Continuar/.test(await text()) && prCards < 5) {
    await clickText("Continuar");
    prCards++;
    await sleep(400);
  }
  check("2 tarjetas de PR (banca y sentadilla)", prCards === 2, prCards);
  local = await waitFor(async () => {
    const l = await idb();
    return l.outbox.length === 0 && l.workouts.every((w) => w.sync_status === "synced") ? l : null;
  });
  check("outbox vacío y workout synced", !!local);
  let server = (await api("GET", "/workouts")).body.items;
  check("servidor: 1 sesión terminada, 3 series, 1380 kg", server.length === 1 && server[0].ended_at && server[0].sets_completed === 3 && near(server[0].volume_kg, 1380), server);
  await clickText("Ir a Hoy");
  await page.waitForFunction(() => location.pathname === "/hoy", { timeout: 10000 });
  const enHoy = await drainDialogs();
  check("Hoy celebra las 2 medallas ganadas en la sesión", enHoy.length === 2 && enHoy.every((d) => /NUEVA MEDALLA/i.test(d)), enHoy);
  check("Hoy no repite los PRs ya celebrados en el resumen", !enHoy.some((d) => /Press banca|Sentadilla/i.test(d)), enHoy);
  check("servidor: sin recompensas pendientes", (await api("GET", "/me/rewards")).body.length === 0);
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(2500);
  check("tras recargar no se repite ninguna celebración", !(await page.$('[role="dialog"]')));

  section("Progreso: volumen semanal");
  await page.goto(`${WEB}/progreso`, { waitUntil: "networkidle0" }); // tambien deja /progreso en el cache del SW
  await waitText(/esta semana/);
  check("online: volumen de la semana 1,380 kg", /1,380\s*kg\s*esta semana/.test(await text()), (await text()).slice(0, 300));

  section("Sesión con corte de red a mitad");
  await page.goto(`${WEB}/entrenar`, { waitUntil: "networkidle0" });
  await clickLabel(`Empezar ${ROUTINE_NAME}`);
  await page.waitForFunction(() => location.pathname === "/sesion", { timeout: 10000 });
  await waitText(/Press banca/);
  await clickText("COMPLETAR SERIE"); // 1ª serie, online
  await waitFor(async () => (await idb()).outbox.length === 0, 10000);
  const W2 = (await idb()).workouts.find((w) => !w.ended_at)?.id;
  check("2ª sesión: la 1ª serie ya está en el servidor", (await api("GET", "/workouts")).body.items.some((w) => w.id === W2 && w.sets_completed === 1));

  await page.setOfflineMode(true);
  await sleep(300);
  check("navegador offline", await page.evaluate(() => !navigator.onLine));
  await clickLabel("Aumentar peso"); // 62.5 → 65: PR al reconectar
  await sleep(200);
  await clickText("COMPLETAR SERIE");
  await sleep(400);
  check("offline: la serie queda en el outbox", (await idb()).outbox.length >= 1);

  // Recarga dura sin red con la URL de arranque (?routine=): debe reanudar en su sitio
  check("la URL de la sesión sigue siendo ?routine=", /\/sesion\?routine=/.test(page.url()), page.url());
  await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
  await waitFor(async () => /Sentadilla trasera/i.test(await text()), 10000);
  await shot("02-offline-recarga");
  t = await text();
  check("recarga offline: la sesión se reanuda (Sentadilla pendiente)", /Sentadilla trasera/i.test(t), t.slice(0, 200));
  check("recarga offline: la URL pasa a ?resume=<id> sin navegar", page.url().endsWith(`/sesion?resume=${W2}`), page.url());
  check("recarga offline: el outbox sobrevive", (await idb()).outbox.length >= 1);

  await clickText("COMPLETAR SERIE"); // sentadilla, offline
  await sleep(400);
  await clickText("Finalizar entrenamiento");
  await waitText(/ENTRENAMIENTO TERMINADO/);
  await sleep(1500);
  await shot("03-offline-resumen");
  t = await text();
  check("resumen offline: copy sin culpa de sin conexión", /Sin conexión: tu entrenamiento se guardó/.test(t), t.slice(0, 300));
  check("resumen offline: volumen local 1,400 kg", /1,400\s*kg/.test(t), t.slice(0, 200));
  server = (await api("GET", "/workouts")).body.items.find((w) => w.id === W2);
  check("servidor aún sin la sesión terminada", server && !server.ended_at && server.sets_completed === 1, server);

  await clickText("Ir a Hoy");
  await waitFor(async () => /Sin conexión/.test(await text()), 10000);
  await shot("04-offline-hoy");
  t = await text();
  check("offline: Hoy carga", /Empezar|ÚLTIMA SESIÓN/i.test(t), t.slice(0, 200));
  check("offline: BarraSync en singular (1 sesión guardada aquí)", /Sin conexión · 1 sesión guardada aquí/.test(t), t.slice(0, 120));

  // La grafica viene del cache del SW (sin la sesion nueva): se le suma la sesion local sin sincronizar.
  await clickText("Progreso");
  await waitText(/esta semana|No pudimos cargar/).catch(() => {});
  await shot("04b-offline-progreso");
  t = await text();
  check("offline: Progreso suma la sesión sin sincronizar (1,380 + 1,400 = 2,780 kg)", /2,780\s*kg\s*esta semana/.test(t), t.slice(0, 300));

  section("Reconexión");
  await page.setOfflineMode(false);
  local = await waitFor(async () => ((await idb()).outbox.length === 0 ? true : null), 20000);
  check("al reconectar el outbox se vacía solo", !!local);
  server = (await api("GET", "/workouts")).body.items.find((w) => w.id === W2);
  check("servidor: sesión terminada, 3 series, 1400 kg", server?.ended_at && server.sets_completed === 3 && near(server.volume_kg, 1400), server);
  await shot("05-reconexion");
  const alReconectar = await drainDialogs(12000);
  check("celebración diferida del PR (banca 65) al reconectar", alReconectar.some((d) => /Press banca/i.test(d) && /65/.test(d)), alReconectar);
  check("servidor: sin recompensas pendientes tras celebrarlas", (await api("GET", "/me/rewards")).body.length === 0);
  const prs = (await api("GET", "/analytics/prs")).body;
  check("analytics: PR banca 65×8", prs.some((p) => p.exercise_id === BENCH.id && p.weight_kg === 65 && p.reps === 8), prs);
  const stats = (await api("GET", "/me")).body.stats;
  check("stats: 2 sesiones, 2780 kg", stats.total_workouts === 2 && near(stats.total_volume_kg, 2780), stats);
  await sleep(1500);
  check("BarraSync desaparece cuando no hay nada que decir", !/Sin conexión|Sincronizando|pendiente/i.test(await text()));
  await page.goto(`${WEB}/progreso`, { waitUntil: "networkidle0" });
  await waitText(/esta semana/);
  check("tras sincronizar: Progreso 2,780 kg, sin contar la sesión dos veces", /2,780\s*kg\s*esta semana/.test(await text()), (await text()).slice(0, 300));

  section("Píldora de sesión (liveQuery, sin sondeo)");
  await page.goto(`${WEB}/entrenar`, { waitUntil: "networkidle0" });
  await clickLabel(`Empezar ${ROUTINE_NAME}`);
  await page.waitForFunction(() => location.pathname === "/sesion", { timeout: 10000 });
  await waitText(/Press banca/);
  await clickText("COMPLETAR SERIE"); // la sesión vive en Dexie desde la primera serie
  await sleep(400);
  await page.goto(`${WEB}/hoy`, { waitUntil: "networkidle0" });
  const pildora = () => page.$('button[aria-label="Descartar entrenamiento"]');
  check("al salir de /sesion aparece la píldora", !!(await waitFor(pildora, 5000)));
  // Otra pestaña descarta la sesión: Dexie avisa a esta sin esperar el sondeo de 3 s de antes.
  const otra = await browser.newPage();
  await otra.goto(`${WEB}/hoy`, { waitUntil: "networkidle0" });
  const enOtra = await waitFor(() => otra.$('button[aria-label="Descartar entrenamiento"]'), 5000);
  const t0 = Date.now();
  await enOtra.click();
  const gone = await waitFor(async () => ((await pildora()) ? null : true), 1500, 50);
  check("descartar en otra pestaña la quita aquí en < 1.5 s", !!gone, `${Date.now() - t0} ms`);
  await otra.close();

  section("Zona horaria del dispositivo");
  // El perfil nació sin zona (America/Mexico_City); un dispositivo en Bogotá la alinea al abrir la app.
  await page.emulateTimezone("America/Bogota");
  await page.goto(`${WEB}/perfil`, { waitUntil: "networkidle0" });
  const zonaAlineada = await waitFor(async () => ((await api("GET", "/me")).body.profile.time_zone === "America/Bogota" ? true : null), 10000);
  check("AuthGate guarda la zona del dispositivo en el perfil", !!zonaAlineada, (await api("GET", "/me")).body.profile.time_zone);
  check("Perfil muestra la zona", /America\/Bogota/.test(await text()), (await text()).slice(0, 300));
  await shot("06-perfil-zona");

  section("Builder: reordenar con handle y flechas");
  const rutinaOrden = await api("POST", "/routines", {
    name: "E2E Orden",
    exercises: [
      { exercise_id: BENCH.id, position: 1, sets: [{ position: 1 }] },
      { exercise_id: SQUAT.id, position: 2, sets: [{ position: 1 }] },
      { exercise_id: DEAD.id, position: 3, sets: [{ position: 1 }] },
    ],
  });
  const RID = rutinaOrden.body.id;
  const ordenLista = () =>
    page.$$eval('[aria-label$="para reordenar"]', (els) =>
      els.map((b) => b.getAttribute("aria-label").replace(/^Arrastrar | para reordenar$/g, "")),
    );
  await page.goto(`${WEB}/entrenar/${RID}/editar`, { waitUntil: "networkidle0" });
  await waitText(/Peso muerto/);
  check("builder: orden inicial [banca, sentadilla, peso muerto]",
    JSON.stringify(await ordenLista()) === JSON.stringify(["Press banca", "Sentadilla trasera", "Peso muerto"]),
    await ordenLista());
  const handle = await page.waitForSelector('[aria-label="Arrastrar Peso muerto para reordenar"]', { visible: true });
  // La 3ª tarjeta puede quedar bajo la barra fija de "Guardar": centrarla antes de arrastrar.
  await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await sleep(300);
  const hb = await handle.boundingBox();
  const cx = hb.x + hb.width / 2;
  let py = hb.y + hb.height / 2;
  await page.mouse.move(cx, py);
  await page.mouse.down();
  for (let guard = 0; guard < 40; guard++) {
    const firstMid = await page.$eval("li[data-key]", (li) => {
      const r = li.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    if (py <= firstMid + 2) break;
    py = Math.max(firstMid - 8, py - 40);
    await page.mouse.move(cx, py, { steps: 3 });
    await sleep(120);
  }
  await page.mouse.up();
  await sleep(300);
  check("arrastre: peso muerto queda primero en la lista",
    JSON.stringify(await ordenLista()) === JSON.stringify(["Peso muerto", "Press banca", "Sentadilla trasera"]),
    await ordenLista());
  await shot("07-builder-drag");
  await clickText("Guardar rutina");
  await page.waitForFunction(() => location.pathname === "/entrenar", { timeout: 15000 });
  let saved = (await api("GET", `/routines/${RID}`)).body;
  check("API: orden guardado [peso muerto, banca, sentadilla]",
    saved.exercises.map((e) => e.exercise_name).join("|") === "Peso muerto|Press banca|Sentadilla trasera",
    saved.exercises.map((e) => e.exercise_name));

  await page.goto(`${WEB}/entrenar/${RID}/editar`, { waitUntil: "networkidle0" });
  await waitText(/Peso muerto/);
  await clickLabel("Bajar Peso muerto");
  await sleep(300);
  await clickText("Guardar rutina");
  await page.waitForFunction(() => location.pathname === "/entrenar", { timeout: 15000 });
  saved = (await api("GET", `/routines/${RID}`)).body;
  check("flecha 'Bajar' sigue funcionando: [banca, peso muerto, sentadilla]",
    saved.exercises.map((e) => e.exercise_name).join("|") === "Press banca|Peso muerto|Sentadilla trasera",
    saved.exercises.map((e) => e.exercise_name));

  section("Catálogo /ejercicios con media");
  await page.goto(`${WEB}/ejercicios`, { waitUntil: "networkidle0" });
  // Miniaturas del catálogo (free-exercise-db en el bucket exercise-media).
  await page.waitForSelector("ul img", { visible: true, timeout: 15000 });
  const thumbOk = await page.evaluate(() => {
    const img = [...document.querySelectorAll("ul img")].find((i) => i.src.includes("exercise-media"));
    return img ? img.complete && img.naturalWidth > 0 : false;
  });
  check("miniatura del catálogo carga (naturalWidth > 0)", thumbOk);
  // Detalle: buscar por nombre en inglés y abrir la ficha.
  await page.type('input[aria-label="Buscar ejercicio"]', "press banca");
  await waitText(/Press banca/);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll("ul li button")].find((x) => x.innerText.includes("Press banca"));
    b.click();
  });
  await page.waitForSelector("ol li", { visible: true, timeout: 10000 });
  const ficha = await text();
  check("detalle muestra instrucciones e imágenes Inicio/Final",
    /Inicio/.test(ficha) && /Final/.test(ficha) && /En inglés: Barbell Bench Press/.test(ficha));
  await shot("08-ejercicio-detalle");

  check("sin errores de JS en la página", pageErrors.length === 0, pageErrors);
} catch (e) {
  // Un paso que no se pudo dar (p. ej. pantalla en blanco) cuenta como falla y no oculta el resumen.
  check("la corrida llegó al final", false, String(e.message).split("\n")[0]);
} finally {
  await browser.close();
  finish();
}
