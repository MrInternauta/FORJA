"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import type { NotificationItem, NotificationPage } from "@forja/shared";
import { api } from "@/lib/api";
import { tiempoRelativo } from "@/lib/social/formato";
import { Avatar } from "@/components/social/avatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

/** Texto de cada notificacion; enlaza al post o al perfil del actor. */
function textoYLink(n: NotificationItem): { texto: string; href: string } {
  const nombre = n.actor.display_name ?? `@${n.actor.username}`;
  switch (n.type) {
    case "like":
      return {
        texto: `${nombre} le dio me gusta a tu publicación`,
        href: n.post_id ? `/post/${n.post_id}` : `/u/${n.actor.username}`,
      };
    case "comment":
      return {
        texto: `${nombre} comentó${n.comment_excerpt ? `: «${n.comment_excerpt}»` : ""}`,
        href: n.post_id ? `/post/${n.post_id}` : `/u/${n.actor.username}`,
      };
    case "follow":
      return { texto: `${nombre} empezó a seguirte`, href: `/u/${n.actor.username}` };
  }
}

/**
 * Bandeja in-app (plan fase 2 §8): sin push ni contadores ansiosos; un punto
 * --accent marca lo no leido. Tras cargar la primera pagina se marca todo leido.
 */
export default function NotificacionesPage() {
  const [page, setPage] = useState<NotificationPage | null>(null);
  const [sinConexion, setSinConexion] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const marcado = useRef(false);

  useEffect(() => {
    api<NotificationPage>("/notifications")
      .then((p) => {
        setPage(p);
        // Marcar leidas tras la primera carga: el punto desaparece al navegar.
        if (!marcado.current && p.unread_count > 0) {
          marcado.current = true;
          void api("/notifications/read", { method: "POST", body: {} }).catch(() => {});
        }
      })
      .catch(() => setSinConexion(true));
  }, []);

  async function cargarMas() {
    if (!page?.next_cursor) return;
    setCargandoMas(true);
    try {
      const next = await api<NotificationPage>(`/notifications?cursor=${page.next_cursor}`);
      setPage({
        items: [...page.items, ...next.items],
        next_cursor: next.next_cursor,
        unread_count: next.unread_count,
      });
    } catch {
      /* se reintenta con el mismo boton */
    } finally {
      setCargandoMas(false);
    }
  }

  if (sinConexion) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="texto-display text-xl text-[var(--fg)]">Notificaciones</h1>
        <Card className="py-10 text-center">
          <p className="font-semibold text-[var(--fg)]">Las notificaciones necesitan conexión</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="texto-display text-xl text-[var(--fg)]">Notificaciones</h1>

      {page === null ? (
        <div className="flex flex-col gap-2" aria-hidden>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="superficie h-16 animate-pulse" />
          ))}
        </div>
      ) : page.items.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <Bell size={32} strokeWidth={1.5} className="text-[var(--fg-muted)]" aria-hidden />
          <p className="text-sm text-[var(--fg-muted)]">
            Aquí verás quién te sigue, te da me gusta o te comenta.
          </p>
        </Card>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {page.items.map((n) => {
              const { texto, href } = textoYLink(n);
              const nombre = n.actor.display_name ?? n.actor.username;
              return (
                <li key={n.id}>
                  <Link href={href}>
                    <Card className="flex items-center gap-3 p-3 transition-colors duration-[var(--duration-fast)] hover:border-[var(--accent)]">
                      <div className="relative shrink-0">
                        <Avatar url={n.actor.avatar_url} name={nombre} size={40} />
                        {n.read_at === null && (
                          <span
                            aria-hidden
                            className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)]"
                          />
                        )}
                      </div>
                      <p className="min-w-0 flex-1 text-sm text-[var(--fg)]">{texto}</p>
                      <span className="texto-dato shrink-0 text-xs text-[var(--fg-muted)]">
                        {tiempoRelativo(n.created_at)}
                      </span>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
          {page.next_cursor && (
            <Button variant="ghost" onClick={cargarMas} disabled={cargandoMas}>
              {cargandoMas ? "Cargando…" : "Cargar más"}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
