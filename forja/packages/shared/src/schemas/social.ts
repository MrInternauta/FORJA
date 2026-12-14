import { z } from "zod";
import { NOTIFICATION_TYPES } from "../enums";
import { UsernameSchema } from "./profile";

/** Caption opcional de un post (mismo tope que el CHECK de la BD). */
const CaptionSchema = z.string().trim().max(280).nullable().optional();

/* ===== Entrada ===== */

/** Post: workout compartido O texto libre (uno de los dos, el workout puede llevar caption). */
export const CreatePostSchema = z
  .object({
    workout_id: z.string().uuid().nullable().optional(),
    caption: CaptionSchema,
  })
  .refine(
    (v) => v.workout_id != null || (v.caption != null && v.caption.trim().length > 0),
    "Escribe algo o elige un entrenamiento",
  );
export type CreatePostInput = z.infer<typeof CreatePostSchema>;

export const CreateCommentSchema = z.object({
  body: z.string().trim().min(1).max(280),
});
export type CreateCommentInput = z.infer<typeof CreateCommentSchema>;

/** Marcar notificaciones como leidas: `ids` ausente = todas. */
export const MarkNotificationsReadSchema = z.object({
  ids: z.array(z.string().uuid()).max(100).optional(),
});
export type MarkNotificationsReadInput = z.infer<typeof MarkNotificationsReadSchema>;

export const CursorQuerySchema = z.object({
  cursor: z.string().uuid().optional(),
});
export type CursorQuery = z.infer<typeof CursorQuerySchema>;

/** Busqueda por prefijo de username: mismo alfabeto que el onboarding. */
export const UserSearchQuerySchema = z.object({
  q: z
    .string()
    .min(1)
    .max(30)
    .regex(/^[a-z0-9_]+$/, "Busca por nombre de usuario: minusculas, numeros o guion bajo"),
});
export type UserSearchQuery = z.infer<typeof UserSearchQuerySchema>;

/* ===== Salida ===== */

export const PostAuthorSchema = z.object({
  username: UsernameSchema,
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
});
export type PostAuthor = z.infer<typeof PostAuthorSchema>;

/** Resumen del workout publicado: solo cuentan series completadas. */
export const PostWorkoutSummarySchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  started_at: z.string(),
  duration_seconds: z.number().nullable(),
  volume_kg: z.number(),
  set_count: z.number().int(),
  exercise_count: z.number().int(),
  /** Nombres de los primeros 3 ejercicios por posicion. */
  exercises: z.array(z.string()),
  /** PRs logrados en ese workout (de pr_events). */
  pr_count: z.number().int(),
});
export type PostWorkoutSummary = z.infer<typeof PostWorkoutSummarySchema>;

export const FeedItemSchema = z.object({
  id: z.string().uuid(),
  created_at: z.string(),
  caption: z.string().nullable(),
  author: PostAuthorSchema,
  /** null en posts de texto libre. */
  workout: PostWorkoutSummarySchema.nullable(),
  like_count: z.number().int(),
  comment_count: z.number().int(),
  liked_by_me: z.boolean(),
  is_mine: z.boolean(),
});
export type FeedItem = z.infer<typeof FeedItemSchema>;

export const FEED_PAGE_SIZE = 20;

/* ===== Comentarios ===== */

export const CommentSchema = z.object({
  id: z.string().uuid(),
  body: z.string(),
  created_at: z.string(),
  author: PostAuthorSchema,
  /** El autor del comentario o el dueno del post pueden borrarlo. */
  can_delete: z.boolean(),
});
export type Comment = z.infer<typeof CommentSchema>;

export const COMMENT_PAGE_SIZE = 50;

/** Mas antiguos primero; cursor keyset (created_at, id) > cursor. */
export const CommentPageSchema = z.object({
  items: z.array(CommentSchema),
  next_cursor: z.string().nullable(),
});
export type CommentPage = z.infer<typeof CommentPageSchema>;

export const PostDetailSchema = z.object({
  post: FeedItemSchema,
  comments: CommentPageSchema,
});
export type PostDetail = z.infer<typeof PostDetailSchema>;

/* ===== Notificaciones ===== */

export const NotificationItemSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(NOTIFICATION_TYPES),
  created_at: z.string(),
  read_at: z.string().nullable(),
  actor: PostAuthorSchema,
  post_id: z.string().uuid().nullable(),
  /** Primeros 80 caracteres del comentario (solo type=comment). */
  comment_excerpt: z.string().nullable(),
});
export type NotificationItem = z.infer<typeof NotificationItemSchema>;

export const NOTIFICATION_PAGE_SIZE = 20;

export const NotificationPageSchema = z.object({
  items: z.array(NotificationItemSchema),
  next_cursor: z.string().nullable(),
  unread_count: z.number().int(),
});
export type NotificationPage = z.infer<typeof NotificationPageSchema>;

/* ===== Sugerencias de a quien seguir ===== */

export const UserSuggestionSchema = z.object({
  username: UsernameSchema,
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  bio: z.string().nullable(),
  mutual_count: z.number().int(),
});
export type UserSuggestion = z.infer<typeof UserSuggestionSchema>;

export const FeedPageSchema = z.object({
  items: z.array(FeedItemSchema),
  next_cursor: z.string().nullable(),
});
export type FeedPage = z.infer<typeof FeedPageSchema>;

export const PublicRoutineSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  exercise_count: z.number().int(),
});
export type PublicRoutineSummary = z.infer<typeof PublicRoutineSummarySchema>;

export const PublicProfileSchema = z.object({
  username: UsernameSchema,
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  bio: z.string().nullable(),
  follower_count: z.number().int(),
  following_count: z.number().int(),
  post_count: z.number().int(),
  following_by_me: z.boolean(),
  is_me: z.boolean(),
  posts: FeedPageSchema,
  routines: z.array(PublicRoutineSummarySchema),
});
export type PublicProfile = z.infer<typeof PublicProfileSchema>;

export const UserSearchResultSchema = z.object({
  username: UsernameSchema,
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
  following_by_me: z.boolean(),
});
export type UserSearchResult = z.infer<typeof UserSearchResultSchema>;
