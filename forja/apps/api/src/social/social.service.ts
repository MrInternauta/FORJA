import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  COMMENT_PAGE_SIZE,
  FEED_PAGE_SIZE,
  NOTIFICATION_PAGE_SIZE,
} from "@forja/shared";
import type {
  Comment,
  CommentPage,
  CreateCommentInput,
  CreatePostInput,
  FeedItem,
  FeedPage,
  NotificationItem,
  NotificationPage,
  PostDetail,
  PublicProfile,
  UserSearchResult,
  UserSuggestion,
} from "@forja/shared";
import { DatabaseService } from "../database/database.service";

const NOT_FOUND_PROFILE = "Este perfil no existe o es privado";
const NOT_FOUND_POST = "Esta publicación no existe o ya no es visible";

interface FeedRow {
  post_id: string;
  caption: string | null;
  created_at: Date;
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  workout_id: string | null;
  title: string | null;
  started_at: Date | null;
  duration_seconds: number | null;
  volume_kg: number;
  set_count: number;
  exercise_count: number;
  exercises: string[] | null;
  pr_count: number;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  is_mine: boolean;
}

interface CommentRow {
  id: string;
  body: string;
  created_at: Date;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  can_delete: boolean;
}

interface NotificationRow {
  id: string;
  type: NotificationItem["type"];
  created_at: Date;
  read_at: Date | null;
  post_id: string | null;
  comment_excerpt: string | null;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

/**
 * Capa social (plan fase 2). Regla de visibilidad en TODO el modulo:
 * un post/perfil/rutina es visible para el visitante si es suyo O el perfil del
 * dueno es publico. Lo invisible responde 404, nunca 403: no se revela existencia.
 * Los likes no generan recompensas (§8: gamificacion ligada a esfuerzo real).
 *
 * Notificaciones (§8.2): in-app, se crean en la misma transaccion que la accion,
 * nunca a uno mismo, deduplicadas por (actor, tipo, post) y respetando
 * notification_prefs del destinatario. Deshacer la accion borra la notificacion
 * SI aun no se leyo (una leida es historial del usuario).
 */
@Injectable()
export class SocialService {
  constructor(private readonly db: DatabaseService) {}

  /* ===== Feed ===== */

  /** Seguidos + propios, solo autores visibles; keyset (created_at, id). */
  async feed(userId: string, cursor?: string): Promise<FeedPage> {
    const params: unknown[] = [userId];
    let cursorWhere = "";
    if (cursor) {
      params.push(cursor);
      cursorWhere = `and (p.created_at, p.id) < (select created_at, id from public.posts where id = $${params.length})`;
    }
    const rows = await this.db.query<FeedRow>(
      `${this.feedSelect()}
       where (p.user_id = $1
              or exists (select 1 from public.follows f
                         where f.follower_id = $1 and f.followee_id = p.user_id))
         and (p.user_id = $1 or pr.is_public)
         ${cursorWhere}
       order by p.created_at desc, p.id desc
       limit ${FEED_PAGE_SIZE}`,
      params,
    );
    return this.toPage(rows);
  }

  /** Posts de un autor concreto (ya validado visible por getProfile/postsOf). */
  async postsOf(viewerId: string, authorId: string, cursor?: string): Promise<FeedPage> {
    const params: unknown[] = [viewerId, authorId];
    let cursorWhere = "";
    if (cursor) {
      params.push(cursor);
      cursorWhere = `and (p.created_at, p.id) < (select created_at, id from public.posts where id = $${params.length})`;
    }
    const rows = await this.db.query<FeedRow>(
      `${this.feedSelect()}
       where p.user_id = $2 ${cursorWhere}
       order by p.created_at desc, p.id desc
       limit ${FEED_PAGE_SIZE}`,
      params,
    );
    return this.toPage(rows);
  }

  /* ===== Posts ===== */

  async createPost(userId: string, input: CreatePostInput): Promise<FeedItem> {
    if (input.workout_id != null) {
      const [workout] = await this.db.query<{ ended_at: Date | null }>(
        "select ended_at from public.workouts where id = $1 and user_id = $2",
        [input.workout_id, userId],
      );
      if (!workout) throw new NotFoundException("Entrenamiento no encontrado");
      if (!workout.ended_at) {
        throw new UnprocessableEntityException("Termina la sesión para publicarla");
      }
    }

    const [profile] = await this.db.query<{ is_public: boolean }>(
      "select is_public from public.profiles where id = $1",
      [userId],
    );
    if (!profile?.is_public) {
      throw new UnprocessableEntityException("Activa tu perfil público para publicar");
    }

    let postId: string;
    try {
      const [{ id }] = await this.db.query<{ id: string }>(
        `insert into public.posts (user_id, workout_id, caption)
         values ($1, $2, $3) returning id`,
        [userId, input.workout_id ?? null, input.caption ?? null],
      );
      postId = id;
    } catch (err) {
      // unique(workout_id): el entrenamiento ya se publico antes.
      if ((err as { code?: string }).code === "23505") {
        throw new ConflictException("Ese entrenamiento ya está publicado");
      }
      throw err;
    }

    return this.feedItem(userId, postId);
  }

  async deletePost(userId: string, postId: string): Promise<void> {
    const res = await this.db.query(
      "delete from public.posts where id = $1 and user_id = $2 returning 1",
      [postId, userId],
    );
    if (res.length === 0) throw new NotFoundException(NOT_FOUND_POST);
  }

  /* ===== Detalle + comentarios ===== */

  async postDetail(viewerId: string, postId: string): Promise<PostDetail> {
    const post = await this.visiblePostItem(viewerId, postId);
    return { post, comments: await this.comments(viewerId, postId) };
  }

  /** Mas antiguos primero; keyset ascendente (created_at, id) > cursor. */
  async comments(viewerId: string, postId: string, cursor?: string): Promise<CommentPage> {
    await this.ensureVisiblePost(viewerId, postId);
    const params: unknown[] = [viewerId, postId];
    let cursorWhere = "";
    if (cursor) {
      params.push(cursor);
      cursorWhere = `and (c.created_at, c.id) > (select created_at, id from public.post_comments where id = $${params.length})`;
    }
    const rows = await this.db.query<CommentRow>(
      `select c.id, c.body, c.created_at,
              pr.username, pr.display_name, pr.avatar_url,
              (c.user_id = $1 or p.user_id = $1) as can_delete
       from public.post_comments c
       join public.profiles pr on pr.id = c.user_id
       join public.posts p on p.id = c.post_id
       where c.post_id = $2 ${cursorWhere}
       order by c.created_at, c.id
       limit ${COMMENT_PAGE_SIZE}`,
      params,
    );
    const items = rows.map((r) => this.toComment(r));
    return {
      items,
      next_cursor: items.length === COMMENT_PAGE_SIZE ? items[items.length - 1].id : null,
    };
  }

  async createComment(
    viewerId: string,
    postId: string,
    input: CreateCommentInput,
  ): Promise<Comment> {
    return this.db.tx(async (tx) => {
      const [post] = await tx
        .query<{ user_id: string }>(
          `select p.user_id from public.posts p
           join public.profiles pr on pr.id = p.user_id
           where p.id = $1 and (p.user_id = $2 or pr.is_public)`,
          [postId, viewerId],
        )
        .then((r) => r.rows);
      if (!post) throw new NotFoundException(NOT_FOUND_POST);

      const {
        rows: [row],
      } = await tx.query<CommentRow>(
        `insert into public.post_comments (post_id, user_id, body)
         values ($1, $2, $3)
         returning id, body, created_at,
           (select username from public.profiles where id = $2) as username,
           (select display_name from public.profiles where id = $2) as display_name,
           (select avatar_url from public.profiles where id = $2) as avatar_url`,
        [postId, viewerId, input.body],
      );

      // Notificacion al dueno del post si su prefs lo permite (nunca a uno mismo).
      await tx.query(
        `insert into public.notifications (recipient_id, actor_id, type, post_id, comment_id)
         select p.user_id, $1::uuid, 'comment', p.id, $3::uuid
         from public.posts p
         join public.profiles o on o.id = p.user_id
         where p.id = $2 and p.user_id <> $1
           and coalesce((o.notification_prefs ->> 'comment')::boolean, true)`,
        [viewerId, postId, row.id],
      );

      return this.toComment({ ...row, can_delete: true });
    });
  }

  /** Borra el autor del comentario o el dueno del post; el resto es 404. */
  async deleteComment(userId: string, commentId: string): Promise<void> {
    const res = await this.db.query(
      `delete from public.post_comments c
       using public.posts p
       where c.id = $1 and p.id = c.post_id
         and (c.user_id = $2 or p.user_id = $2)
       returning 1`,
      [commentId, userId],
    );
    if (res.length === 0) throw new NotFoundException("Comentario no encontrado");
  }

  /* ===== Likes (idempotentes, sin recompensas) ===== */

  async like(userId: string, postId: string): Promise<void> {
    await this.db.tx(async (tx) => {
      const [post] = await tx
        .query<{ user_id: string }>(
          `select p.user_id from public.posts p
           join public.profiles pr on pr.id = p.user_id
           where p.id = $1 and (p.user_id = $2 or pr.is_public)`,
          [postId, userId],
        )
        .then((r) => r.rows);
      if (!post) throw new NotFoundException(NOT_FOUND_POST);

      await tx.query(
        `insert into public.post_likes (post_id, user_id) values ($1, $2)
         on conflict do nothing`,
        [postId, userId],
      );

      // Una sola notificacion de like por (actor, post); respeta prefs.like.
      await tx.query(
        `insert into public.notifications (recipient_id, actor_id, type, post_id)
         select p.user_id, $1::uuid, 'like', p.id
         from public.posts p
         join public.profiles o on o.id = p.user_id
         where p.id = $2 and p.user_id <> $1
           and coalesce((o.notification_prefs ->> 'like')::boolean, true)
           and not exists (
             select 1 from public.notifications n
             where n.recipient_id = p.user_id and n.actor_id = $1
               and n.type = 'like' and n.post_id = p.id
           )`,
        [userId, postId],
      );
    });
  }

  async unlike(userId: string, postId: string): Promise<void> {
    await this.db.tx(async (tx) => {
      await tx.query("delete from public.post_likes where post_id = $1 and user_id = $2", [
        postId,
        userId,
      ]);
      // Deshacer el like borra SU notificacion solo si aun no se leyo.
      await tx.query(
        `delete from public.notifications
         where type = 'like' and actor_id = $1 and post_id = $2 and read_at is null`,
        [userId, postId],
      );
    });
  }

  /* ===== Notificaciones ===== */

  async notifications(userId: string, cursor?: string): Promise<NotificationPage> {
    const params: unknown[] = [userId];
    let cursorWhere = "";
    if (cursor) {
      params.push(cursor);
      cursorWhere = `and (n.created_at, n.id) < (select created_at, id from public.notifications where id = $${params.length})`;
    }
    const rows = await this.db.query<NotificationRow>(
      `select n.id, n.type, n.created_at, n.read_at, n.post_id,
              left(c.body, 80) as comment_excerpt,
              pr.username, pr.display_name, pr.avatar_url
       from public.notifications n
       join public.profiles pr on pr.id = n.actor_id
       left join public.post_comments c on c.id = n.comment_id
       where n.recipient_id = $1 ${cursorWhere}
       order by n.created_at desc, n.id desc
       limit ${NOTIFICATION_PAGE_SIZE}`,
      params,
    );
    const items = rows.map((r) => this.toNotification(r));
    const { unread_count } = await this.unreadCount(userId);
    return {
      items,
      next_cursor: items.length === NOTIFICATION_PAGE_SIZE ? items[items.length - 1].id : null,
      unread_count,
    };
  }

  async unreadCount(userId: string): Promise<{ unread_count: number }> {
    const [row] = await this.db.query<{ unread_count: number }>(
      `select count(*)::int as unread_count
       from public.notifications where recipient_id = $1 and read_at is null`,
      [userId],
    );
    return { unread_count: row.unread_count };
  }

  /** ids ausente = marcar todas. Ids ajenos o ya leidos se ignoran (idempotente). */
  async markNotificationsRead(userId: string, ids?: string[]): Promise<void> {
    if (ids) {
      await this.db.query(
        `update public.notifications set read_at = now()
         where recipient_id = $1 and id = any($2::uuid[]) and read_at is null`,
        [userId, ids],
      );
    } else {
      await this.db.query(
        `update public.notifications set read_at = now()
         where recipient_id = $1 and read_at is null`,
        [userId],
      );
    }
  }

  /* ===== Perfiles publicos ===== */

  async getProfile(viewerId: string, username: string): Promise<PublicProfile> {
    const target = await this.visibleProfileByUsername(viewerId, username);
    if (!target) throw new NotFoundException(NOT_FOUND_PROFILE);

    const [counts] = await this.db.query<{
      follower_count: number;
      following_count: number;
      post_count: number;
      following_by_me: boolean;
    }>(
      `select
         (select count(*)::int from public.follows f where f.followee_id = $2) as follower_count,
         (select count(*)::int from public.follows f where f.follower_id = $2) as following_count,
         (select count(*)::int from public.posts p where p.user_id = $2) as post_count,
         exists (select 1 from public.follows f
                 where f.follower_id = $1 and f.followee_id = $2) as following_by_me`,
      [viewerId, target.id],
    );

    const routines = await this.db.query<{
      id: string;
      name: string;
      description: string | null;
      exercise_count: number;
    }>(
      `select r.id, r.name, r.description,
              count(re.id)::int as exercise_count
       from public.routines r
       left join public.routine_exercises re on re.routine_id = r.id
       where r.owner_id = $1 and r.is_public
       group by r.id
       order by r.updated_at desc`,
      [target.id],
    );

    return {
      username: target.username,
      display_name: target.display_name,
      avatar_url: target.avatar_url,
      bio: target.bio,
      follower_count: counts.follower_count,
      following_count: counts.following_count,
      post_count: counts.post_count,
      following_by_me: counts.following_by_me,
      is_me: target.id === viewerId,
      posts: await this.postsOf(viewerId, target.id),
      routines,
    };
  }

  /** Muro del usuario. 404 si el perfil no es visible para el visitante. */
  async profilePosts(viewerId: string, username: string, cursor?: string): Promise<FeedPage> {
    const target = await this.visibleProfileByUsername(viewerId, username);
    if (!target) throw new NotFoundException(NOT_FOUND_PROFILE);
    return this.postsOf(viewerId, target.id, cursor);
  }

  /* ===== Follows ===== */

  async follow(userId: string, username: string): Promise<void> {
    const target = await this.visibleProfileByUsername(userId, username);
    if (!target) throw new NotFoundException(NOT_FOUND_PROFILE);
    if (target.id === userId) {
      throw new BadRequestException("No puedes seguirte a ti mismo");
    }
    await this.db.tx(async (tx) => {
      await tx.query(
        `insert into public.follows (follower_id, followee_id) values ($1, $2)
         on conflict do nothing`,
        [userId, target.id],
      );
      // Una sola notificacion de follow por actor; respeta prefs.follow.
      await tx.query(
        `insert into public.notifications (recipient_id, actor_id, type)
         select $2::uuid, $1::uuid, 'follow'
         where $1::uuid <> $2::uuid
           and coalesce(((select notification_prefs ->> 'follow'
                         from public.profiles where id = $2::uuid))::boolean, true)
           and not exists (
             select 1 from public.notifications n
             where n.recipient_id = $2::uuid and n.actor_id = $1::uuid
               and n.type = 'follow' and n.post_id is null
           )`,
        [userId, target.id],
      );
    });
  }

  /** Dejar de seguir funciona aunque el perfil se haya vuelto privado. */
  async unfollow(userId: string, username: string): Promise<void> {
    const [target] = await this.db.query<{ id: string }>(
      "select id from public.profiles where username = $1",
      [username],
    );
    if (!target) throw new NotFoundException(NOT_FOUND_PROFILE);
    await this.db.tx(async (tx) => {
      await tx.query(
        "delete from public.follows where follower_id = $1 and followee_id = $2",
        [userId, target.id],
      );
      // Borra la notificacion de follow solo si aun no se leyo.
      await tx.query(
        `delete from public.notifications
         where type = 'follow' and actor_id = $1 and recipient_id = $2 and read_at is null`,
        [userId, target.id],
      );
    });
  }

  /* ===== Busqueda y sugerencias ===== */

  /** Prefijo de username sobre perfiles publicos (indice de 0008), excluyendome. */
  async searchUsers(userId: string, q: string): Promise<UserSearchResult[]> {
    const escaped = q.replace(/[\\%_]/g, (m) => `\\${m}`);
    return this.db.query<UserSearchResult>(
      `select pr.username, pr.display_name, pr.avatar_url,
              exists (select 1 from public.follows f
                      where f.follower_id = $1 and f.followee_id = pr.id) as following_by_me
       from public.profiles pr
       where pr.is_public and pr.id <> $1 and pr.username like $2 escape '\\'
       order by pr.username
       limit 20`,
      [userId, `${escaped}%`],
    );
  }

  /**
   * A quien seguir: perfiles publicos no seguidos ni yo, ordenados por
   * amigos en comun (seguidos de mis seguidos), actividad reciente (sesiones
   * terminadas en 30 d) y antiguedad. Maximo 5.
   */
  async suggestions(userId: string): Promise<UserSuggestion[]> {
    return this.db.query<UserSuggestion>(
      `select username, display_name, avatar_url, bio, mutual_count
       from (
         select pr.username, pr.display_name, pr.avatar_url, pr.bio, pr.created_at,
           (select count(*)::int from public.follows f1
            where f1.followee_id = pr.id
              and f1.follower_id in (select f2.followee_id from public.follows f2
                                     where f2.follower_id = $1)) as mutual_count,
           (select count(*)::int from public.workouts w
            where w.user_id = pr.id and w.ended_at is not null
              and w.started_at > now() - interval '30 days') as recent_workouts
         from public.profiles pr
         where pr.is_public and pr.id <> $1
           and not exists (select 1 from public.follows f
                           where f.follower_id = $1 and f.followee_id = pr.id)
       ) s
       order by mutual_count desc, recent_workouts desc, created_at desc
       limit 5`,
      [userId],
    );
  }

  /* ===== Internos ===== */

  /** SELECT compartido del item de feed (feed, muro y respuesta de POST /posts). */
  private feedSelect(): string {
    return `select p.id as post_id, p.caption, p.created_at, p.user_id,
              pr.username, pr.display_name, pr.avatar_url,
              w.id as workout_id, w.title, w.started_at, w.duration_seconds,
              agg.volume_kg, agg.set_count, agg.exercise_count,
              exn.exercises,
              prc.pr_count,
              (select count(*)::int from public.post_likes pl where pl.post_id = p.id) as like_count,
              (select count(*)::int from public.post_comments cm where cm.post_id = p.id) as comment_count,
              exists (select 1 from public.post_likes pl
                      where pl.post_id = p.id and pl.user_id = $1) as liked_by_me,
              (p.user_id = $1) as is_mine
       from public.posts p
       join public.profiles pr on pr.id = p.user_id
       left join public.workouts w on w.id = p.workout_id
       cross join lateral (
         select coalesce(sum(ws.weight_kg * ws.reps), 0)::float8 as volume_kg,
                count(ws.id)::int as set_count,
                count(distinct we.id)::int as exercise_count
         from public.workout_exercises we
         join public.workout_sets ws
           on ws.workout_exercise_id = we.id and ws.is_completed
         where we.workout_id = w.id
       ) agg
       left join lateral (
         select array_agg(t.name order by t.position) as exercises
         from (
           select e.name, we.position
           from public.workout_exercises we
           join public.exercises e on e.id = we.exercise_id
           where we.workout_id = w.id
             and exists (select 1 from public.workout_sets ws
                         where ws.workout_exercise_id = we.id and ws.is_completed)
           order by we.position
           limit 3
         ) t
       ) exn on true
       cross join lateral (
         select count(*)::int as pr_count
         from public.pr_events pe where pe.workout_id = w.id
       ) prc`;
  }

  private async feedItem(viewerId: string, postId: string): Promise<FeedItem> {
    const rows = await this.db.query<FeedRow>(`${this.feedSelect()} where p.id = $2`, [
      viewerId,
      postId,
    ]);
    return this.toItem(rows[0]);
  }

  /** Item por id aplicando la regla de visibilidad (404 si no es visible). */
  private async visiblePostItem(viewerId: string, postId: string): Promise<FeedItem> {
    const rows = await this.db.query<FeedRow>(
      `${this.feedSelect()} where p.id = $2 and (p.user_id = $1 or pr.is_public)`,
      [viewerId, postId],
    );
    if (rows.length === 0) throw new NotFoundException(NOT_FOUND_POST);
    return this.toItem(rows[0]);
  }

  private toItem(r: FeedRow): FeedItem {
    return {
      id: r.post_id,
      created_at: r.created_at.toISOString(),
      caption: r.caption,
      author: {
        username: r.username,
        display_name: r.display_name,
        avatar_url: r.avatar_url,
      },
      workout:
        r.workout_id === null
          ? null
          : {
              id: r.workout_id,
              title: r.title ?? "Entrenamiento",
              started_at: (r.started_at ?? r.created_at).toISOString(),
              duration_seconds: r.duration_seconds,
              volume_kg: r.volume_kg,
              set_count: r.set_count,
              exercise_count: r.exercise_count,
              exercises: r.exercises ?? [],
              pr_count: r.pr_count,
            },
      like_count: r.like_count,
      comment_count: r.comment_count,
      liked_by_me: r.liked_by_me,
      is_mine: r.is_mine,
    };
  }

  private toPage(rows: FeedRow[]): FeedPage {
    const items = rows.map((r) => this.toItem(r));
    return {
      items,
      next_cursor: items.length === FEED_PAGE_SIZE ? items[items.length - 1].id : null,
    };
  }

  private toComment(r: CommentRow): Comment {
    return {
      id: r.id,
      body: r.body,
      created_at: r.created_at.toISOString(),
      author: {
        username: r.username,
        display_name: r.display_name,
        avatar_url: r.avatar_url,
      },
      can_delete: r.can_delete,
    };
  }

  private toNotification(r: NotificationRow): NotificationItem {
    return {
      id: r.id,
      type: r.type,
      created_at: r.created_at.toISOString(),
      read_at: r.read_at ? r.read_at.toISOString() : null,
      actor: {
        username: r.username,
        display_name: r.display_name,
        avatar_url: r.avatar_url,
      },
      post_id: r.post_id,
      comment_excerpt: r.comment_excerpt,
    };
  }

  /** Post visible = propio o de autor con perfil publico. */
  private async ensureVisiblePost(viewerId: string, postId: string): Promise<void> {
    const [row] = await this.db.query(
      `select 1 from public.posts p
       join public.profiles pr on pr.id = p.user_id
       where p.id = $1 and (p.user_id = $2 or pr.is_public)`,
      [postId, viewerId],
    );
    if (!row) throw new NotFoundException(NOT_FOUND_POST);
  }

  /** Perfil visible = propio o publico. Devuelve null si no existe o no es visible. */
  private async visibleProfileByUsername(viewerId: string, username: string) {
    const [row] = await this.db.query<{
      id: string;
      username: string;
      display_name: string | null;
      avatar_url: string | null;
      bio: string | null;
    }>(
      `select id, username, display_name, avatar_url, bio
       from public.profiles
       where username = $1 and (id = $2 or is_public)`,
      [username, viewerId],
    );
    return row ?? null;
  }
}
