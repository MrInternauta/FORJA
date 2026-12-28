/** Espejo exacto de los enums de PostgreSQL (supabase/migrations/00000000000001_esquema_inicial.sql). */
export const APP_ROLES = ["ADMIN", "PRO", "FREE"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const MUSCLE_GROUPS = [
  "chest", "back", "shoulders", "biceps", "triceps", "forearms",
  "quads", "hamstrings", "glutes", "calves", "core", "full_body", "cardio",
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EQUIPMENT_TYPES = [
  "barbell", "dumbbell", "machine", "cable", "bodyweight",
  "kettlebell", "band", "cardio_machine", "other",
] as const;
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const SUBSCRIPTION_STATUSES = ["active", "past_due", "canceled", "incomplete"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const ACHIEVEMENT_TIERS = ["hierro", "bronce", "plata", "oro", "platino"] as const;
export type AchievementTier = (typeof ACHIEVEMENT_TIERS)[number];

/** Espejo de `pending_rewards.kind` (supabase/migrations/00000000000005_recompensas_pendientes.sql). */
export const REWARD_KINDS = ["pr", "achievement", "streak"] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

/** Espejo de `notification_type` (supabase/migrations/00000000000010_social_comentarios_notificaciones.sql). */
export const NOTIFICATION_TYPES = ["like", "comment", "follow"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Espejo de `exercise_level` / `exercise_category` (supabase/migrations/00000000000012_catalogo_free_exercise_db.sql). */
export const EXERCISE_LEVELS = ["beginner", "intermediate", "expert"] as const;
export type ExerciseLevel = (typeof EXERCISE_LEVELS)[number];

export const EXERCISE_CATEGORIES = [
  "strength", "stretching", "plyometrics", "powerlifting",
  "olympic_weightlifting", "strongman", "cardio",
] as const;
export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];
