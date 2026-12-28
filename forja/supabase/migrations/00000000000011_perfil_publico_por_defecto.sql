-- Perfiles publicos por defecto (decision del founder, 2026-11-29).
--
-- Los perfiles nuevos nacen publicos para que otros usuarios los encuentren;
-- el usuario puede hacerse privado en Perfil. Es aditiva y compatible con la
-- API anterior: solo cambia el default de la columna.
--
-- NO toca las filas existentes a proposito: quien hoy es privado nunca opto
-- por ser publico, y exponerlo sin consentimiento violaria esa expectativa.
alter table public.profiles
  alter column is_public set default true;
