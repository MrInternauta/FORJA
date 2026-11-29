"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Share2, X } from "lucide-react";
import type { Exercise, SyncResponse } from "@forja/shared";
import { CreatePostSchema } from "@forja/shared";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/components/auth/auth-gate";
import { Dialogo } from "@/components/ui/dialogo";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExercisePicker } from "@/components/rutinas/exercise-picker";
import { CountUp } from "@/components/sesion/count-up";
import { SetRow } from "@/components/sesion/set-row";
import { Stepper } from "@/components/sesion/stepper";
import { TarjetaPR } from "@/components/sesion/tarjeta-pr";
import { TimerDescanso } from "@/components/sesion/timer-descanso";
import { confirmarRecompensas, leerPendientes, prsDelResumen, type TarjetaPrResumen } from "@/lib/offline/recompensas";
import {
  type DraftExercise,
  type DraftSet,
  type SessionSummary,
  useActiveSession,
} from "@/components/sesion/use-active-session";

const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

const fmtKg = (kg: number) => (Number.isInteger(kg) ? kg.toString() : kg.toFixed(1));
const fmtClock = (totalSeconds: number) => {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
};

export default function SesionPage() {
  return (
    <Suspense fallback={<FullScreenMessage>Preparando tu sesión…</FullScreenMessage>}>
      <SesionInner />
    </Suspense>
  );
}

function SesionInner() {
  const router = useRouter();
  const params = useSearchParams();
  const routineId = params.get("routine") ?? undefined;
  const resumeId = params.get("resume") ?? undefined;

  const session = useActiveSession({ routineId, resumeId });
  const [picking, setPicking] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [finishResult, setFinishResult] = useState<{
    rewards: SyncResponse["rewards"] | null;
    summary: SessionSummary;
  } | null>(null);
  const [prQueue, setPrQueue] = useState<TarjetaPrResumen[]>([]);

  const s = session.state;

  useEffect(() => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission();
    }
  }, []);

  useEffect(() => {
    if (!s) return;
    const startedAtMs = new Date(s.startedAt).getTime();
    setElapsed(Math.round((Date.now() - startedAtMs) / 1000));
    const id = setInterval(() => setElapsed(Math.round((Date.now() - startedAtMs) / 1000)), 1000);
    return () => clearInterval(id);
  }, [s?.startedAt]);

  if (session.status === "loading") return <FullScreenMessage>Preparando tu sesión…</FullScreenMessage>;
  if (session.status === "error") {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-[var(--fg-muted)]">No se pudo cargar la sesión.</p>
        <button
          type="button"
          onClick={() => router.replace("/entrenar")}
          className="text-sm text-[var(--accent)] underline underline-offset-4"
        >
          Volver a Entrenar
        </button>
      </main>
    );
  }
  if (session.status === "finishing" && !finishResult) {
    return <FullScreenMessage>Guardando tu entrenamiento…</FullScreenMessage>;
  }

  if (finishResult) {
    return (
      <ResumenSesion
        summary={finishResult.summary}
        rewards={finishResult.rewards}
        workoutId={s?.id ?? null}
        prQueue={prQueue}
        onDismissPr={() => {
          const card = prQueue[0];
          if (card?.confirmar) void confirmarRecompensas([card.key]);
          setPrQueue((q) => q.slice(1));
        }}
        onDone={() => router.replace("/hoy")}
      />
    );
  }

  if (!s) return <FullScreenMessage>Preparando tu sesión…</FullScreenMessage>;

  const currentExercise: DraftExercise | undefined = s.exercises[s.activeExerciseIdx];
  const currentSet: DraftSet | undefined = currentExercise?.sets[s.activeSetIdx];
  const nextExercise =
    s.activeExerciseIdx + 1 < s.exercises.length ? s.exercises[s.activeExerciseIdx + 1] : null;
  const empty = s.exercises.length === 0;
  const allDone = !empty && !currentSet;

  async function handleFinish() {
    const result = await session.finish();
    setFinishResult(result);
    // Sin recompensas (offline) no hay tarjetas: el shell las celebra al reconectar.
    if (result.rewards) setPrQueue(prsDelResumen(await leerPendientes(), result.rewards.new_prs));
  }

  return (
    <div className="flex min-h-dvh flex-col gap-6 px-4 pb-6 pt-4">
      <header className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => router.push("/hoy")}
          aria-label="Minimizar entrenamiento"
          className="superficie flex h-14 w-14 items-center justify-center text-[var(--fg-muted)]"
        >
          <X size={18} strokeWidth={2} />
        </button>
        <span className="texto-dato text-lg text-[var(--fg-muted)]">{fmtClock(elapsed)}</span>
        {s.restResetKey > 0 ? (
          <TimerDescanso initialSeconds={90} resetKey={s.restResetKey} />
        ) : (
          <span className="w-10" aria-hidden />
        )}
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        {empty ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="text-[var(--fg-muted)]">Sesión libre: añade el primer ejercicio.</p>
            <button
              type="button"
              onClick={() => setPicking(true)}
              className="flex min-h-14 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-6 font-semibold text-[var(--accent-contrast)]"
            >
              <Plus size={18} strokeWidth={2.25} aria-hidden />
              Añadir ejercicio
            </button>
          </div>
        ) : allDone ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="texto-display text-lg text-[var(--fg)]">Rutina completa</p>
            <p className="text-sm text-[var(--fg-muted)]">
              Puedes añadir otra serie, sumar un ejercicio o cerrar tu entrenamiento.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={session.addSetToCurrent}
                className="superficie flex min-h-11 items-center px-4 text-sm text-[var(--fg)]"
              >
                + Serie extra
              </button>
              <button
                type="button"
                onClick={() => setPicking(true)}
                className="superficie flex min-h-11 items-center px-4 text-sm text-[var(--fg)]"
              >
                + Ejercicio
              </button>
            </div>
          </div>
        ) : (
          currentExercise &&
          currentSet && (
            <ActivePanel
              exercise={currentExercise}
              set={currentSet}
              activeIndex={s.activeSetIdx}
              nextExerciseName={nextExercise?.name}
              onUpdate={session.updateCurrentSet}
              onComplete={session.completeCurrentSet}
              onAddSet={session.addSetToCurrent}
              onSkipToNext={() => session.jumpToExercise(s.activeExerciseIdx + 1)}
            />
          )
        )}
      </div>

      <div className="flex flex-col gap-2">
        {!empty && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={s.activeExerciseIdx === 0}
              onClick={() => session.jumpToExercise(s.activeExerciseIdx - 1)}
              className="inline-flex min-h-14 items-center pr-4 text-sm text-[var(--fg-muted)] disabled:opacity-30"
            >
              ← Ejercicio anterior
            </button>
            <button
              type="button"
              onClick={() => setPicking(true)}
              className="inline-flex min-h-14 items-center pl-4 text-sm text-[var(--fg-muted)] hover:text-[var(--fg)]"
            >
              + Añadir ejercicio
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={handleFinish}
          className={`flex min-h-14 items-center justify-center rounded-[var(--radius-control)] text-sm font-semibold transition-[filter] duration-[var(--duration-fast)] ${
            allDone
              ? "bg-[var(--accent)] text-[var(--accent-contrast)] hover:brightness-110"
              : "superficie text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
        >
          Finalizar entrenamiento
        </button>
      </div>

      {picking && (
        <ExercisePicker
          onSelect={(ex: Exercise) => {
            void session.addExercise(ex);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

function ActivePanel({
  exercise,
  set,
  activeIndex,
  nextExerciseName,
  onUpdate,
  onComplete,
  onAddSet,
  onSkipToNext,
}: {
  exercise: DraftExercise;
  set: DraftSet;
  activeIndex: number;
  nextExerciseName?: string;
  onUpdate: (patch: Partial<Pick<DraftSet, "weight_kg" | "reps" | "rpe">>) => void;
  onComplete: () => void;
  onAddSet: () => void;
  onSkipToNext: () => void;
}) {
  return (
    <div className="flex w-full max-w-sm flex-col items-center gap-6">
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="texto-display text-sm tracking-wide text-[var(--fg-muted)]">
          {exercise.name.toUpperCase()} · serie {activeIndex + 1}
        </p>
        <p className="texto-dato text-6xl font-bold text-[var(--fg)]">
          {fmtKg(set.weight_kg)} <span className="text-2xl text-[var(--fg-muted)]">kg</span>
        </p>
      </div>

      <Stepper
        value={set.weight_kg}
        onChange={(v) => onUpdate({ weight_kg: v })}
        step={2.5}
        min={0}
        max={500}
        format={fmtKg}
        label="peso"
      />

      <div className="flex flex-col items-center gap-2">
        <span className="text-xs uppercase tracking-wide text-[var(--fg-muted)]">Repeticiones</span>
        <Stepper
          value={set.reps}
          onChange={(v) => onUpdate({ reps: Math.round(v) })}
          step={1}
          min={0}
          max={200}
          label="repeticiones"
        />
      </div>

      <div className="flex flex-col items-center gap-2">
        <span id="rpe-label" className="text-xs uppercase tracking-wide text-[var(--fg-muted)]">RPE</span>
        {/* 56px en sesion activa (CLAUDE.md §8): 3x3 de 56px (184px) cabe a 320px; 5 por fila no */}
        <div role="group" aria-labelledby="rpe-label" className="grid grid-cols-[repeat(3,3.5rem)] gap-2">
          {RPE_OPTIONS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={set.rpe === v}
              aria-label={`RPE ${v}`}
              onClick={() => onUpdate({ rpe: set.rpe === v ? null : v })}
              className={`superficie texto-dato flex h-14 items-center justify-center rounded-[var(--radius-control)] text-sm transition-colors duration-[var(--duration-fast)] ${
                set.rpe === v ? "border-2 border-[var(--accent)] font-bold text-[var(--accent)]" : "text-[var(--fg-muted)]"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onComplete}
        className="flex min-h-16 w-full items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] text-lg font-bold uppercase tracking-wide text-[var(--accent-contrast)] transition-[filter] duration-[var(--duration-fast)] hover:brightness-110 active:brightness-95"
      >
        Completar serie
      </button>

      {exercise.sets.length > 1 && (
        <ul className="flex w-full flex-col gap-1.5">
          {exercise.sets.map((st, i) => (
            <SetRow
              key={st.id}
              index={i}
              weightKg={st.weight_kg}
              reps={st.reps}
              rpe={st.rpe}
              state={st.is_completed ? "done" : i === activeIndex ? "active" : "pending"}
              onComplete={i === activeIndex ? onComplete : undefined}
            />
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={onAddSet}
        className="inline-flex min-h-14 items-center justify-center px-4 text-sm text-[var(--fg-muted)] underline-offset-4 hover:text-[var(--fg)] hover:underline"
      >
        + Añadir serie
      </button>

      {nextExerciseName && (
        <button type="button" onClick={onSkipToNext} className="inline-flex min-h-14 items-center justify-center px-4 text-sm text-[var(--fg-muted)]">
          Siguiente: {nextExerciseName} →
        </button>
      )}
    </div>
  );
}

function ResumenSesion({
  summary,
  rewards,
  workoutId,
  prQueue,
  onDismissPr,
  onDone,
}: {
  summary: SessionSummary;
  rewards: SyncResponse["rewards"] | null;
  workoutId: string | null;
  prQueue: TarjetaPrResumen[];
  onDismissPr: () => void;
  onDone: () => void;
}) {
  const activePr = prQueue[0];
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center gap-8 px-6 text-center"
    >
      <p className="texto-display text-sm tracking-widest text-[var(--fg-muted)]">ENTRENAMIENTO TERMINADO</p>

      <div>
        <p className="texto-dato text-5xl font-bold text-[var(--fg)]">
          <CountUp value={Math.round(summary.volumeKg)} format={(n) => n.toLocaleString("es-MX")} /> kg
        </p>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">volumen total</p>
      </div>

      <div className="flex justify-center gap-8">
        <div>
          <p className="texto-dato text-2xl font-bold text-[var(--fg)]">
            <CountUp value={Math.round(summary.durationSeconds / 60)} delayMs={150} /> min
          </p>
          <p className="text-xs text-[var(--fg-muted)]">duración</p>
        </div>
        <div>
          <p className="texto-dato text-2xl font-bold text-[var(--fg)]">
            <CountUp value={summary.setsCompleted} delayMs={300} />
          </p>
          <p className="text-xs text-[var(--fg-muted)]">series</p>
        </div>
        <div>
          <p className="texto-dato text-2xl font-bold text-[var(--fg)]">
            <CountUp value={rewards?.new_prs.length ?? 0} delayMs={450} />
          </p>
          <p className="text-xs text-[var(--fg-muted)]">PRs</p>
        </div>
      </div>

      {!rewards && (
        <p className="max-w-xs text-sm text-[var(--fg-muted)]">
          Sin conexión: tu entrenamiento se guardó y se sincronizará solo. Las recompensas llegarán al reconectar.
        </p>
      )}

      {workoutId && (
        <PublicarEnFeed workoutId={workoutId} synced={rewards !== null} />
      )}

      <button
        type="button"
        onClick={onDone}
        className="flex min-h-12 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-8 font-semibold text-[var(--accent-contrast)] transition-[filter] duration-[var(--duration-fast)] hover:brightness-110"
      >
        Ir a Hoy
      </button>

      {activePr && (
        <TarjetaPR
          key={activePr.key}
          exerciseName={activePr.exerciseName}
          weightKg={activePr.weightKg}
          reps={activePr.reps}
          onClose={onDismissPr}
        />
      )}
    </div>
  );
}

/**
 * "Publicar en el feed" en el resumen (plan fase 2 §5). Disabled con la razon
 * visible cuando no aplica: sin conexion, workout aun sin sincronizar o perfil
 * privado. 409 = ya publicado (sync perdido + reintento, p. ej.).
 */
function PublicarEnFeed({ workoutId, synced }: { workoutId: string; synced: boolean }) {
  const { profile } = useMe();
  const [abierto, setAbierto] = useState(false);
  const [caption, setCaption] = useState("");
  const [estado, setEstado] = useState<"idle" | "enviando" | "publicado" | "error">("idle");
  const [mensaje, setMensaje] = useState<string | null>(null);

  const bloqueo = !synced
    ? "Publica cuando el entrenamiento se haya sincronizado."
    : !profile.is_public
      ? "Activa tu perfil público en Perfil para publicar."
      : typeof navigator !== "undefined" && !navigator.onLine
        ? "Publicar necesita conexión."
        : null;

  async function publicar() {
    const parsed = CreatePostSchema.safeParse({
      workout_id: workoutId,
      caption: caption.trim() || undefined,
    });
    if (!parsed.success) return;
    setEstado("enviando");
    setMensaje(null);
    try {
      await api("/posts", { method: "POST", body: parsed.data });
      setEstado("publicado");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setEstado("publicado");
        return;
      }
      setEstado("error");
      if (err instanceof ApiError && err.status === 422) {
        setMensaje("Activa tu perfil público para publicar.");
      } else {
        setMensaje("No se pudo publicar. Inténtalo de nuevo.");
      }
    }
  }

  if (estado === "publicado") {
    return <p className="text-sm font-semibold text-[var(--accent)]">Ya está en el feed</p>;
  }

  return (
    <>
      {bloqueo ? (
        <p className="max-w-xs text-sm text-[var(--fg-muted)]">{bloqueo}</p>
      ) : (
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] px-8 text-sm text-[var(--fg)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          <Share2 size={16} strokeWidth={1.75} aria-hidden />
          Publicar en el feed
        </button>
      )}

      {abierto && (
        <Dialogo
          label="Publicar en el feed"
          onClose={() => setAbierto(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <Card onClick={(e) => e.stopPropagation()} className="flex w-full max-w-md flex-col gap-4">
            <p className="font-semibold text-[var(--fg)]">Publicar en el feed</p>
            <label className="flex flex-col gap-1 text-left">
              <span className="text-xs text-[var(--fg-muted)]">Comentario (opcional)</span>
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={280}
                rows={3}
                placeholder="¿Cómo salió la sesión?"
                className="superficie texto-dato w-full rounded-[var(--radius-control)] p-3 text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              />
              <span className="texto-dato text-right text-xs text-[var(--fg-muted)]">
                {caption.length}/280
              </span>
            </label>
            {mensaje && <p className="text-sm text-[var(--danger)]">{mensaje}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setAbierto(false)}>
                Cancelar
              </Button>
              <Button onClick={publicar} disabled={estado === "enviando"}>
                {estado === "enviando" ? "Publicando…" : "Publicar"}
              </Button>
            </div>
          </Card>
        </Dialogo>
      )}
    </>
  );
}

function FullScreenMessage({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 px-6 text-center">
      <span className="texto-display animate-pulse text-2xl text-[var(--fg-muted)]">{children}</span>
    </main>
  );
}
