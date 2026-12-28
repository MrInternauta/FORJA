import { UnprocessableEntityException } from "@nestjs/common";
import { RoutinesService } from "./routines.service";
import type { DatabaseService } from "../database/database.service";

// env.ts sale del proceso si falta DATABASE_URL: en unit tests se sustituye.
jest.mock("../config/env", () => ({ env: { SUPABASE_URL: "http://supa.test" } }));

const me = "11111111-1111-4111-8111-111111111111";
const routineId = "22222222-2222-4222-8222-222222222222";

describe("RoutinesService.copy", () => {
  it("sobre el limite FREE -> 422 con el mismo copy sin culpa que crear", async () => {
    const tx = { query: jest.fn().mockResolvedValue({ rows: [{ n: 5 }] }) };
    const db = {
      query: jest.fn().mockResolvedValue([{ name: "Fuerza base", description: null }]),
      tx: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
    };
    const service = new RoutinesService(db as unknown as DatabaseService);

    await expect(service.copy(me, "FREE", routineId)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    // Solo se consulto el conteo: no se inserto la rutina.
    expect(tx.query).toHaveBeenCalledTimes(1);
  });
});
