import { BadRequestException } from "@nestjs/common";
import { MeService } from "./me.service";
import type { DatabaseService } from "../database/database.service";

// env.ts sale del proceso si falta DATABASE_URL: en unit tests se sustituye.
jest.mock("../config/env", () => ({
  env: { SUPABASE_URL: "http://supa.test", STORAGE_PUBLIC_URL: "" },
}));

const me = "11111111-1111-4111-8111-111111111111";
const otro = "99999999-9999-4999-8999-999999999999";

describe("MeService.updateMe avatar_path", () => {
  const make = () => {
    const tx = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const db = { tx: jest.fn((fn: (t: unknown) => unknown) => fn(tx)) };
    return {
      service: new MeService(db as unknown as DatabaseService),
      tx,
    };
  };

  it("ruta en la carpeta de otro usuario -> 400", async () => {
    const { service } = make();
    await expect(
      service.updateMe(me, { avatar_path: `${otro}/foto.webp` }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("ruta propia -> avatar_url publica del bucket avatars", async () => {
    const { service, tx } = make();
    await service.updateMe(me, { avatar_path: `${me}/foto.webp` });
    const [sql, params] = tx.query.mock.calls[0];
    expect(sql).toContain("avatar_url");
    expect(params[3]).toBe(`http://supa.test/storage/v1/object/public/avatars/${me}/foto.webp`);
  });

  it("null -> quita la foto", async () => {
    const { service, tx } = make();
    await service.updateMe(me, { avatar_path: null });
    const [, params] = tx.query.mock.calls[0];
    expect(params[2]).toBe(true); // la bandera "actualizar avatar_url" se enciende
    expect(params[3]).toBeNull();
  });
});
