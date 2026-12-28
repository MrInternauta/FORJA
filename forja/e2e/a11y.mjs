// E2E de accesibilidad — axe-core (WCAG 2.x A+AA) sobre las rutas sociales,
// en tema oscuro y claro, con un usuario logueado y datos reales.
// Requisitos: `supabase start`, API en :3001 y web en :3000 (build de produccion).
// Uso: pnpm --filter @forja/e2e exec node a11y.mjs   (o API_URL/WEB_URL/CHROME_PATH)
import { createRequire } from "node:module";
import fs from "node:fs";
import puppeteer from "puppeteer-core";
import { call, check, config, finish, newUser, onboard, section, sleep } from "./lib.mjs";

const WEB = config.web;
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const RULES = { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } };

/* ===== Datos: A publica (workout + texto + bio), B ve su feed y notificaciones ===== */
const iso = (d) => new Date(d).toISOString();
const now = Date.now();
const A = await newUser("axa");
const B = await newUser("axb");
const nameA = `axe_a_${String(now).slice(-8)}`;
const nameB = `axe_b_${String(now).slice(-8)}`;
await onboard(A, nameA);
await onboard(B, nameB);
await call(A.token, "PATCH", "/me", { is_public: true, bio: "Fuerza y calma" });
await call(B.token, "PATCH", "/me", { is_public: true });

const EX = (await call(A.token, "GET", "/exercises")).body.items[0];
const w = {
  id: crypto.randomUUID(), routine_id: null, title: "E2E a11y",
  started_at: iso(now - 3600_000), ended_at: iso(now - 3000_000), client_updated_at: iso(now),
  exercises: [{ id: crypto.randomUUID(), exercise_id: EX.id, position: 1,
    sets: [{ id: crypto.randomUUID(), position: 1, weight_kg: 60, reps: 8, rpe: null, is_completed: true }] }],
};
await call(A.token, "POST", "/sync/workouts", { operations: [{ op: "upsert", workout: w }] });
const postW = (await call(A.token, "POST", "/posts", { workout_id: w.id, caption: "Buen lunes de banca" })).body;
await call(A.token, "POST", "/posts", { caption: "Semana de volumen, vamos bien" });
const postB = (await call(B.token, "POST", "/posts", { caption: "Post de B" })).body;

// B sigue a A (feed con contenido); A devuelve follow, like y comentario (bandeja de B llena).
await call(B.token, "POST", `/users/${nameA}/follow`);
await call(A.token, "POST", `/users/${nameB}/follow`);
await call(A.token, "POST", `/posts/${postB.id}/like`);
await call(A.token, "POST", `/posts/${postB.id}/comments`, { body: "Vamos con todo" });
await call(B.token, "POST", `/posts/${postW.id}/comments`, { body: "Buena sesión" });

/* ===== Navegador ===== */
const browser = await puppeteer.launch({ executablePath: config.chrome, headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });

await page.goto(`${WEB}/login`, { waitUntil: "networkidle0" });
await page.type("input[type=email]", B.email);
await page.type("input[type=password]", B.password);
await Promise.all([page.waitForFunction(() => location.pathname === "/hoy", { timeout: 20000 }), page.click("button[type=submit]")]);

const axe = fs.readFileSync(AXE, "utf8");

/** Botones/enlaces/inputs visibles con caja < 44x44 (WCAG 2.5.8 en mobile).
 *  Se omiten los sr-only y los enlaces en flujo dentro de parrafos. */
async function smallTargets() {
  return page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false;
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none" && el.offsetParent !== null;
    };
    const srOnly = (el) => {
      const r = el.getBoundingClientRect();
      return (r.width <= 1 && r.height <= 1) || el.closest(".sr-only");
    };
    const inlineLink = (el) => el.tagName === "A" && el.closest("p");
    return [...document.querySelectorAll("button, a, input, select, textarea, [role=button], [tabindex]")]
      .filter((el) => {
        if (!vis(el) || srOnly(el) || inlineLink(el)) return false;
        const r = el.getBoundingClientRect();
        return r.width < 44 || r.height < 44;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return `${el.tagName.toLowerCase()}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : el.id ? `#${el.id}` : ""} ${Math.round(r.width)}x${Math.round(r.height)} ${el.outerHTML.slice(0, 80)}`;
      });
  });
}

async function audit(path, theme, mobile, setup) {
  await page.setViewport(
    mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1280, height: 800 },
  );
  await page.evaluate((t) => localStorage.setItem("theme", t), theme);
  await page.goto(`${WEB}${path}`, { waitUntil: "networkidle0" });
  if (setup) await setup();
  await sleep(1200); // deja terminar la hidratacion y las animaciones
  const res = await page.evaluate(
    async (src, rules) => {
      // eslint-disable-next-line no-eval
      eval(src);
      return globalThis.axe.run(document, rules);
    },
    axe,
    RULES,
  );
  const tag = `${theme} ${mobile ? "mobile" : "desktop"}`;
  const pathTag = setup ? `${path} (ficha)` : path;
  const desc = res.violations
    .map((v) => `${v.id}(${v.impact}): ${v.nodes.length} nodos — ${v.nodes[0]?.target?.join(" ")}`)
    .join(" | ");
  check(`axe ${tag} ${pathTag}: 0 violaciones`, res.violations.length === 0, desc || undefined);
  if (mobile) {
    const small = await smallTargets();
    check(`objetivos ≥44px ${tag} ${pathTag}`, small.length === 0, small.join(" | "));
  }
}

// Abre la ficha del primer ejercicio con media (detalle en sheet).
async function abrirFichaEjercicio() {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll("ul li button")].find((x) => x.innerText.trim().length > 0);
    b?.click();
  });
  await sleep(600);
}

const ROUTES = ["/feed", `/u/${nameA}`, `/post/${postW.id}`, "/notificaciones", "/ejercicios"];
for (const mobile of [false, true]) {
  for (const theme of ["dark", "light"]) {
    section(`axe ${theme} · ${mobile ? "mobile 390x844" : "desktop 1280x800"}`);
    for (const r of ROUTES) await audit(r, theme, mobile);
    await audit("/ejercicios", theme, mobile, abrirFichaEjercicio);
  }
}

await browser.close();
finish();
