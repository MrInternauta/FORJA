"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Minus, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/social/avatar";
import { ThemeToggle } from "@/components/theme-toggle";
import { useMe } from "@/components/auth/auth-gate";
import { api } from "@/lib/api";
import { getSupabase } from "@/lib/supabase/client";

const ROLE_LABEL = { ADMIN: "Admin", PRO: "PRO", FREE: "Free" } as const;

export default function PerfilPage() {
  const router = useRouter();
  const { profile, stats, refreshMe } = useMe();
  const [goal, setGoal] = useState(stats.weekly_goal);
  const [saving, setSaving] = useState(false);
  const [publico, setPublico] = useState(profile.is_public);

  async function saveGoal(next: number) {
    const clamped = Math.min(Math.max(next, 1), 7);
    if (clamped === goal) return;
    setGoal(clamped); // optimista
    setSaving(true);
    try {
      await api("/me", { method: "PATCH", body: { weekly_goal: clamped } });
      await refreshMe();
    } catch {
      setGoal(goal); // revertir
    } finally {
      setSaving(false);
    }
  }

  async function togglePublico() {
    const next = !publico;
    setPublico(next); // optimista
    try {
      await api("/me", { method: "PATCH", body: { is_public: next } });
      await refreshMe();
    } catch {
      setPublico(!next);
    }
  }

  async function logout() {
    await getSupabase()?.auth.signOut();
    router.replace("/login");
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="texto-display text-xl text-[var(--fg)]">Perfil</h1>

      <Card className="flex items-center gap-4">
        <SelectorAvatar />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-[var(--fg)]">
            {profile.display_name ?? profile.username}
          </p>
          <p className="texto-dato truncate text-sm text-[var(--fg-muted)]">@{profile.username}</p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
            profile.role === "FREE"
              ? "border-[var(--border)] text-[var(--fg-muted)]"
              : "border-[var(--accent)] text-[var(--accent)]"
          }`}
        >
          {ROLE_LABEL[profile.role]}
        </span>
      </Card>

      <section aria-labelledby="objetivo">
        <h2
          id="objetivo"
          className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
        >
          Objetivo semanal
        </h2>
        <Card className="flex items-center justify-between">
          <p className="text-sm text-[var(--fg-muted)]">
            Sesiones por semana para mantener la racha
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => saveGoal(goal - 1)}
              disabled={saving || goal <= 1}
              aria-label="Reducir objetivo"
              className="superficie flex h-11 w-11 items-center justify-center text-[var(--fg)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--accent)] disabled:opacity-40"
            >
              <Minus size={16} strokeWidth={2} />
            </button>
            <span className="texto-dato w-6 text-center text-xl font-bold text-[var(--fg)]">
              {goal}
            </span>
            <button
              type="button"
              onClick={() => saveGoal(goal + 1)}
              disabled={saving || goal >= 7}
              aria-label="Aumentar objetivo"
              className="superficie flex h-11 w-11 items-center justify-center text-[var(--fg)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--accent)] disabled:opacity-40"
            >
              <Plus size={16} strokeWidth={2} />
            </button>
          </div>
        </Card>
      </section>

      <section aria-labelledby="zona-horaria">
        <h2
          id="zona-horaria"
          className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
        >
          Zona horaria
        </h2>
        <Card>
          <p className="texto-dato text-sm font-medium text-[var(--fg)]">
            {profile.time_zone.replace(/_/g, " ")}
          </p>
          <p className="text-xs text-[var(--fg-muted)]">
            Tu semana empieza el lunes a las 00:00 en esta zona. Se toma de tu dispositivo.
          </p>
        </Card>
      </section>

      <BioCard />

      <section aria-labelledby="privacidad">
        <h2
          id="privacidad"
          className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
        >
          Privacidad
        </h2>
        <Card className="flex items-center justify-between gap-4">
          <div>
            <p id="perfil-publico-label" className="text-sm font-medium text-[var(--fg)]">Perfil público</p>
            <p id="perfil-publico-desc" className="text-xs text-[var(--fg-muted)]">
              Otros podrán ver tu perfil y lo que publiques. Nada se publica solo.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={publico}
            aria-labelledby="perfil-publico-label"
            aria-describedby="perfil-publico-desc"
            onClick={togglePublico}
            className={`relative h-7 w-12 shrink-0 rounded-full border after:absolute after:-inset-2 after:content-[''] transition-colors duration-[var(--duration-fast)] ${
              publico ? "border-[var(--accent)] bg-[var(--accent)]" : "border-[var(--border)] bg-[var(--bg)]"
            }`}
          >
            <span
              className={`absolute top-0.5 h-[22px] w-[22px] rounded-full bg-[var(--fg)] transition-[left] duration-[var(--duration-fast)] ${
                publico ? "left-[24px] bg-[var(--accent-contrast)]" : "left-0.5"
              }`}
            />
          </button>
        </Card>
      </section>

      <NotifPrefsCard />

      <section aria-labelledby="ajustes">
        <h2
          id="ajustes"
          className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
        >
          Apariencia
        </h2>
        <ThemeToggle />
      </section>

      <div>
        <Button variant="ghost" onClick={logout}>
          <LogOut size={16} strokeWidth={1.75} aria-hidden />
          Cerrar sesión
        </Button>
      </div>
    </div>
  );
}

/** Switch accesible compartido por privacidad y preferencias. */
function Switch({
  checked,
  onChange,
  labelId,
  descId,
}: {
  checked: boolean;
  onChange: () => void;
  labelId: string;
  descId: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={descId}
      onClick={onChange}
      className={`relative h-7 w-12 shrink-0 rounded-full border after:absolute after:-inset-2 after:content-[''] transition-colors duration-[var(--duration-fast)] ${
        checked ? "border-[var(--accent)] bg-[var(--accent)]" : "border-[var(--border)] bg-[var(--bg)]"
      }`}
    >
      <span
        className={`absolute top-0.5 h-[22px] w-[22px] rounded-full bg-[var(--fg)] transition-[left] duration-[var(--duration-fast)] ${
          checked ? "left-[24px] bg-[var(--accent-contrast)]" : "left-0.5"
        }`}
      />
    </button>
  );
}

/** Bio publica (max. 160, vacio = quitar). */
function BioCard() {
  const { profile, refreshMe } = useMe();
  const [bio, setBio] = useState(profile.bio ?? "");
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  async function guardar() {
    setGuardando(true);
    setMensaje(null);
    try {
      await api("/me", { method: "PATCH", body: { bio } });
      await refreshMe();
      setMensaje("Guardada.");
    } catch {
      setMensaje("No se pudo guardar. Inténtalo de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section aria-labelledby="bio">
      <h2
        id="bio"
        className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
      >
        Bio
      </h2>
      <Card className="flex flex-col gap-2">
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={160}
          rows={2}
          placeholder="Cuéntale a otros cómo entrenas"
          aria-label="Bio"
          className="superficie texto-dato w-full rounded-[var(--radius-control)] p-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        />
        <div className="flex items-center justify-between">
          <span className="texto-dato text-xs text-[var(--fg-muted)]">{bio.length}/160</span>
          <Button
            variant="ghost"
            className="min-h-11 px-4"
            onClick={guardar}
            disabled={guardando || bio === (profile.bio ?? "")}
          >
            {guardando ? "Guardando…" : "Guardar"}
          </Button>
        </div>
        {mensaje && <p className="text-xs text-[var(--fg-muted)]">{mensaje}</p>}
      </Card>
    </section>
  );
}

const PREF_ITEMS = [
  { key: "like", label: "Me gusta", desc: "Cuando alguien reacciona a tus publicaciones" },
  { key: "comment", label: "Comentarios", desc: "Cuando alguien comenta en tus publicaciones" },
  { key: "follow", label: "Seguidores", desc: "Cuando alguien empieza a seguirte" },
] as const;

/** Preferencias de notificacion in-app (no hay push, §8.2). */
function NotifPrefsCard() {
  const { profile, refreshMe } = useMe();
  const [prefs, setPrefs] = useState(profile.notification_prefs);
  const [ocupado, setOcupado] = useState(false);

  async function toggle(key: keyof typeof prefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next); // optimista
    setOcupado(true);
    try {
      await api("/me", { method: "PATCH", body: { notification_prefs: next } });
      await refreshMe();
    } catch {
      setPrefs(prefs); // rollback
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section aria-labelledby="notif-prefs">
      <h2
        id="notif-prefs"
        className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
      >
        Notificaciones
      </h2>
      <Card className="flex flex-col gap-3">
        {PREF_ITEMS.map(({ key, label, desc }) => (
          <div key={key} className="flex items-center justify-between gap-4">
            <div>
              <p id={`pref-${key}-label`} className="text-sm font-medium text-[var(--fg)]">
                {label}
              </p>
              <p id={`pref-${key}-desc`} className="text-xs text-[var(--fg-muted)]">
                {desc}
              </p>
            </div>
            <Switch
              checked={prefs[key]}
              onChange={() => !ocupado && toggle(key)}
              labelId={`pref-${key}-label`}
              descId={`pref-${key}-desc`}
            />
          </div>
        ))}
        <p className="text-xs text-[var(--fg-muted)]">
          Solo dentro de la app; no enviamos push por esto.
        </p>
      </Card>
    </section>
  );
}

const TIPOS_IMAGEN = ["image/jpeg", "image/png", "image/webp"];

/** Redimensiona la imagen a 256x256 webp (~q0.85) con canvas. */
async function aWebp256(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("sin canvas");
  // Recorte cuadrado centrado antes de escalar (como un crop de avatar).
  const lado = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(
    bitmap,
    (bitmap.width - lado) / 2,
    (bitmap.height - lado) / 2,
    lado,
    lado,
    0,
    0,
    256,
    256,
  );
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.85),
  );
  if (!blob) throw new Error("sin blob");
  return blob;
}

/** Ruta del objeto actual en el bucket, derivada de avatar_url (o null). */
function rutaActual(avatarUrl: string | null): string | null {
  const marca = "/storage/v1/object/public/avatars/";
  if (!avatarUrl?.includes(marca)) return null;
  return avatarUrl.split(marca)[1];
}

/**
 * Foto de perfil: sube a `avatars/{uid}/{uuid}.webp` con el cliente de
 * Supabase (Storage RLS deja escribir solo en la carpeta propia) y guarda
 * `avatar_path` en la API. El objeto anterior se borra a mejor esfuerzo.
 */
function SelectorAvatar() {
  const { profile, refreshMe } = useMe();
  const inputRef = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function subir(file: File) {
    const supabase = getSupabase();
    setError(null);
    if (!supabase) {
      setError("Falta configurar Supabase en este entorno.");
      return;
    }
    if (!TIPOS_IMAGEN.includes(file.type)) {
      setError("Usa una imagen JPEG, PNG o WebP.");
      return;
    }
    setOcupado(true);
    try {
      const blob = await aWebp256(file);
      const path = `${profile.id}/${crypto.randomUUID()}.webp`;
      const previa = rutaActual(profile.avatar_url);
      const { error: errSubida } = await supabase.storage
        .from("avatars")
        .upload(path, blob, { contentType: "image/webp" });
      if (errSubida) throw errSubida;
      await api("/me", { method: "PATCH", body: { avatar_path: path } });
      if (previa && previa !== path) {
        void supabase.storage.from("avatars").remove([previa]);
      }
      await refreshMe();
    } catch {
      setError("No se pudo subir la foto. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  async function quitar() {
    const supabase = getSupabase();
    setError(null);
    setOcupado(true);
    try {
      const previa = rutaActual(profile.avatar_url);
      await api("/me", { method: "PATCH", body: { avatar_path: null } });
      if (supabase && previa) {
        void supabase.storage.from("avatars").remove([previa]);
      }
      await refreshMe();
    } catch {
      setError("No se pudo quitar la foto. Inténtalo de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  const nombre = profile.display_name ?? profile.username;
  return (
    <div className="flex flex-col items-center gap-1">
      <Avatar url={profile.avatar_url} name={nombre} size={56} />
      <div className="flex items-center">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={ocupado}
          className="min-h-11 px-3 text-xs font-medium text-[var(--accent)] disabled:opacity-50"
        >
          {ocupado ? "Subiendo…" : "Cambiar foto"}
        </button>
        {profile.avatar_url && (
          <button
            type="button"
            onClick={quitar}
            disabled={ocupado}
            className="min-h-11 px-3 text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] disabled:opacity-50"
          >
            Quitar foto
          </button>
        )}
      </div>
      {error && <p className="max-w-48 text-center text-xs text-[var(--danger)]">{error}</p>}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label="Elegir foto de perfil"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void subir(file);
        }}
      />
    </div>
  );
}
