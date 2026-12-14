import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { SocialService } from "./social.service";
import type { DatabaseService } from "../database/database.service";

// env.ts sale del proceso si falta DATABASE_URL: en unit tests se sustituye.
jest.mock("../config/env", () => ({ env: { SUPABASE_URL: "http://supa.test" } }));

const me = "11111111-1111-4111-8111-111111111111";

function make(): { service: SocialService; query: jest.Mock; tx: { query: jest.Mock } } {
  const query = jest.fn();
  const tx = { query: jest.fn().mockResolvedValue({ rows: [] }) };
  const db = {
    query,
    tx: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
  } as unknown as DatabaseService;
  return { service: new SocialService(db), query, tx };
}

describe("SocialService.follow", () => {
  it("seguirme a mi mismo -> 400", async () => {
    const { service, query } = make();
    query.mockResolvedValue([
      { id: me, username: "yo", display_name: null, avatar_url: null },
    ]);
    await expect(service.follow(me, "yo")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("perfil privado -> 404 (no revela existencia)", async () => {
    const { service, query } = make();
    query.mockResolvedValue([]);
    await expect(service.follow(me, "privado")).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("SocialService.createPost", () => {
  it("workout que no es mio -> 404", async () => {
    const { service, query } = make();
    query.mockResolvedValue([]);
    await expect(
      service.createPost(me, { workout_id: "22222222-2222-4222-8222-222222222222" }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("sesion sin terminar -> 422", async () => {
    const { service, query } = make();
    query.mockResolvedValueOnce([{ ended_at: null }]);
    await expect(
      service.createPost(me, { workout_id: "22222222-2222-4222-8222-222222222222" }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it("perfil privado -> 422", async () => {
    const { service, query } = make();
    query
      .mockResolvedValueOnce([{ ended_at: new Date() }])
      .mockResolvedValueOnce([{ is_public: false }]);
    await expect(
      service.createPost(me, { workout_id: "22222222-2222-4222-8222-222222222222" }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it("workout ya publicado (23505) -> 409", async () => {
    const { service, query } = make();
    query
      .mockResolvedValueOnce([{ ended_at: new Date() }])
      .mockResolvedValueOnce([{ is_public: true }])
      .mockRejectedValueOnce({ code: "23505" });
    await expect(
      service.createPost(me, { workout_id: "22222222-2222-4222-8222-222222222222" }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe("SocialService.like", () => {
  const post = "33333333-3333-4333-8333-333333333333";

  it("like sobre post invisible -> 404", async () => {
    const { service, tx } = make();
    tx.query.mockResolvedValueOnce({ rows: [] });
    await expect(service.like(me, post)).rejects.toBeInstanceOf(NotFoundException);
    // No se intento insertar: el unico query fue el de visibilidad.
    expect(tx.query).toHaveBeenCalledTimes(1);
  });

  it("la notificacion de like se inserta en la misma tx, con guarda anti-self y dedupe", async () => {
    const { service, tx } = make();
    tx.query
      .mockResolvedValueOnce({ rows: [{ user_id: "owner" }] }) // post visible
      .mockResolvedValue({ rows: [] });
    await service.like(me, post);
    expect(tx.query).toHaveBeenCalledTimes(3);
    const [sql, params] = tx.query.mock.calls[2];
    expect(sql).toContain("notifications");
    expect(sql).toContain("p.user_id <> $1"); // nunca auto-notificarse
    expect(sql).toContain("notification_prefs ->> 'like'");
    expect(sql).toContain("not exists"); // dedupe por (actor, post)
    expect(params).toEqual([me, post]);
  });
});

describe("SocialService.unlike", () => {
  it("borra el like y la notificacion no leida en la misma tx", async () => {
    const { service, tx } = make();
    await service.unlike(me, "33333333-3333-4333-8333-333333333333");
    expect(tx.query).toHaveBeenCalledTimes(2);
    expect(tx.query.mock.calls[1][0]).toContain("delete from public.notifications");
    expect(tx.query.mock.calls[1][0]).toContain("read_at is null");
  });
});

describe("SocialService.createPost texto libre", () => {
  it("perfil privado -> 422 sin tocar workouts", async () => {
    const { service, query } = make();
    query.mockResolvedValueOnce([{ is_public: false }]);
    await expect(service.createPost(me, { caption: "solo texto" })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain("profiles");
  });
});

describe("SocialService.deleteComment", () => {
  const commentId = "44444444-4444-4444-8444-444444444444";

  it("autor del comentario o dueno del post -> resuelve", async () => {
    const { service, query } = make();
    query.mockResolvedValue([{ "?column?": 1 }]);
    await expect(service.deleteComment(me, commentId)).resolves.toBeUndefined();
    expect(query.mock.calls[0][0]).toContain("c.user_id = $2 or p.user_id = $2");
  });

  it("un tercero -> 404", async () => {
    const { service, query } = make();
    query.mockResolvedValue([]);
    await expect(service.deleteComment(me, commentId)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("SocialService.follow notificacion", () => {
  it("inserta la notificacion con dedupe y check de prefs (misma tx)", async () => {
    const { service, query, tx } = make();
    const target = "99999999-9999-4999-8999-999999999999";
    query.mockResolvedValue([
      { id: target, username: "otro", display_name: null, avatar_url: null, bio: null },
    ]);
    await service.follow(me, "otro");
    const [sql] = tx.query.mock.calls[1];
    expect(sql).toContain("notifications");
    expect(sql).toContain("notification_prefs ->> 'follow'");
    expect(sql).toContain("not exists");
    expect(tx.query.mock.calls[1][1]).toEqual([me, target]);
  });

  it("unfollow borra la notificacion de follow no leida", async () => {
    const { service, query, tx } = make();
    query.mockResolvedValue([{ id: "99999999-9999-4999-8999-999999999999" }]);
    await service.unfollow(me, "otro");
    expect(tx.query.mock.calls[1][0]).toContain("type = 'follow'");
    expect(tx.query.mock.calls[1][0]).toContain("read_at is null");
  });
});
