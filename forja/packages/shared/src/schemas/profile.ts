import { z } from "zod";
import { APP_ROLES } from "../enums";
import { esZonaHorariaValida } from "../zona-horaria";

export const UsernameSchema = z
  .string()
  .regex(/^[a-z0-9_]{3,30}$/, "3-30 caracteres: minusculas, numeros o guion bajo");

/** Zona IANA en la que se cortan las semanas del usuario (lunes 00:00 local). */
export const TimeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(esZonaHorariaValida, "Zona horaria desconocida: usa un nombre IANA como America/Mexico_City");

export const OnboardingSchema = z.object({
  username: UsernameSchema,
  display_name: z.string().min(1).max(60).optional(),
  /** La del dispositivo; sin ella queda DEFAULT_TIME_ZONE. */
  time_zone: TimeZoneSchema.optional(),
});
export type OnboardingInput = z.infer<typeof OnboardingSchema>;

/**
 * PATCH /me. `avatar_path` es la ruta del objeto en el bucket `avatars`
 * (`{uid}/{archivo}`): nunca una URL libre — el servidor arma la URL publica.
 * `null` = quitar la foto.
 */
export const AvatarPathSchema = z
  .string()
  .regex(/^[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,64}\.(jpe?g|png|webp)$/, "Ruta de imagen invalida");

/** Preferencias de notificacion in-app (profiles.notification_prefs). */
export const NotificationPrefsSchema = z.object({
  like: z.boolean(),
  comment: z.boolean(),
  follow: z.boolean(),
});
export type NotificationPrefs = z.infer<typeof NotificationPrefsSchema>;

export const PatchMeSchema = z.object({
  display_name: z.string().min(1).max(60).optional(),
  avatar_path: AvatarPathSchema.nullable().optional(),
  is_public: z.boolean().optional(),
  weekly_goal: z.number().int().min(1).max(7).optional(),
  time_zone: TimeZoneSchema.optional(),
  /** Texto libre; "" se guarda como null. */
  bio: z
    .string()
    .trim()
    .max(160)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  notification_prefs: NotificationPrefsSchema.optional(),
});
export type PatchMeInput = z.infer<typeof PatchMeSchema>;

export const ProfileSchema = z.object({
  id: z.string().uuid(),
  username: UsernameSchema,
  display_name: z.string().nullable(),
  avatar_url: z.string().url().nullable(),
  role: z.enum(APP_ROLES),
  is_public: z.boolean(),
  time_zone: z.string(),
  bio: z.string().nullable(),
  notification_prefs: NotificationPrefsSchema,
});
export type Profile = z.infer<typeof ProfileSchema>;

export const UserStatsSchema = z.object({
  weekly_goal: z.number().int().min(1).max(7),
  current_streak: z.number().int().min(0),
  longest_streak: z.number().int().min(0),
  grace_weeks: z.number().int().min(0),
  total_volume_kg: z.number().min(0),
  total_workouts: z.number().int().min(0),
});
export type UserStats = z.infer<typeof UserStatsSchema>;
