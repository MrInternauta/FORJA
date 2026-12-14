import { describe, expect, it } from "vitest";
import { formatoDuracion, formatoVolumen, tiempoRelativo } from "./formato";

const ahora = new Date("2026-03-10T12:00:00Z");
const haceMin = (iso: string) => tiempoRelativo(iso, ahora);

describe("tiempoRelativo", () => {
  it("recien publicado", () => {
    expect(haceMin("2026-03-10T11:59:40Z")).toBe("ahora");
  });
  it("minutos", () => {
    expect(haceMin("2026-03-10T11:45:00Z")).toBe("hace 15 min");
  });
  it("horas", () => {
    expect(haceMin("2026-03-10T08:00:00Z")).toBe("hace 4 h");
  });
  it("dias hasta 6", () => {
    expect(haceMin("2026-03-08T12:00:00Z")).toBe("hace 2 d");
  });
  it("mas de una semana: fecha corta sin anio si es el mismo", () => {
    expect(haceMin("2026-02-01T12:00:00Z")).toBe("1 feb");
  });
  it("anio distinto: incluye el anio", () => {
    expect(haceMin("2025-11-20T12:00:00Z")).toBe("20 nov 2025");
  });
});

describe("formatoDuracion", () => {
  it("menos de una hora en minutos", () => {
    expect(formatoDuracion(2700)).toBe("45 min");
  });
  it("horas exactas", () => {
    expect(formatoDuracion(3600)).toBe("1 h");
  });
  it("horas y minutos", () => {
    expect(formatoDuracion(3900)).toBe("1 h 5 min");
  });
  it("sin duracion", () => {
    expect(formatoDuracion(null)).toBe("—");
  });
});

describe("formatoVolumen", () => {
  it("miles agrupados y redondeo, con sufijo kg", () => {
    expect(formatoVolumen(12450.4)).toBe(`${(12450).toLocaleString("es-MX")} kg`);
  });
  it("cero", () => {
    expect(formatoVolumen(0)).toBe("0 kg");
  });
});
