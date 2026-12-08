"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Dialog } from "./Dialog";
import { api, errorMessage, tokenStore } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { hhmm, timeOnly } from "@/lib/format";
import { ROLE_LABEL, isAdminLike } from "@/lib/types";
import { Button, ErrorBox, Spinner } from "./ui";

const NAV = [
  { href: "/rooms", label: "Habitaciones" },
  { href: "/sales", label: "Ventas" },
  { href: "/reservations", label: "Reservas" },
  { href: "/stays", label: "Registro" },
  { href: "/blacklist", label: "Lista negra" },
  { href: "/caja", label: "Caja" },
  { href: "/dashboard", label: "Métricas", adminOnly: true },
  { href: "/admin", label: "Admin", adminOnly: true },
];

/** En el celular, estas van siempre visibles en la barra inferior; el resto se abre desde "Más". */
const MOBILE_MAIN = ["/rooms", "/sales", "/blacklist"];

/** Páginas que el trabajador no puede abrir. */
const ADMIN_PATHS = ["/dashboard", "/admin"];

interface ShiftSessionView {
  id: number;
  shift: string;
  openedAt: string;
  expiresAt: string;
  /** Acceso renovado hasta el vencimiento del turno. */
  token?: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const isWorker = user?.role === "WORKER";
  const [session, setSession] = useState<ShiftSessionView | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  // El trabajador no entra a Métricas ni a Admin
  const blocked = isWorker && ADMIN_PATHS.some((p) => path === p || path.startsWith(p + "/"));
  useEffect(() => {
    if (blocked) router.replace("/rooms");
  }, [blocked, router]);

  useEffect(() => {
    if (!isWorker) return;
    const refresh = () =>
      api<ShiftSessionView | null>("/api/shift-sessions/current")
        .then((s) => {
          if (s?.token) tokenStore.set(s.token); // el acceso dura hasta que vence el turno (se renueva si lo extienden)
          setSession(s ?? null);
        })
        .catch(() => setSession(null));
    refresh();
    const t = setInterval(refresh, 60000);
    return () => clearInterval(t);
  }, [isWorker]);

  if (loading || !user || blocked) return <Spinner />;

  const items = NAV.filter((n) => !n.adminOnly || isAdminLike(user.role));
  const active = (href: string) => path === href || path.startsWith(href + "/");
  const mainItems = items.filter((n) => MOBILE_MAIN.includes(n.href));
  const moreItems = items.filter((n) => !MOBILE_MAIN.includes(n.href));
  const moreActive = moreItems.some((n) => active(n.href));

  return (
    <div className="min-h-screen md:flex">
      {/* Barra lateral (PC) */}
      <aside className="hidden w-60 shrink-0 flex-col bg-blue-900 p-4 text-blue-50 md:flex">
        <div className="mb-6">
          <div className="text-lg font-bold leading-tight">Hostal Deluxe</div>
          <div className="text-sm text-blue-200">Miraflores</div>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {items.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`rounded-lg px-3 py-2.5 text-sm font-medium ${active(n.href) ? "bg-blue-500 text-white" : "text-blue-100 hover:bg-blue-800"}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-blue-800 pt-3 text-sm">
          <div className="font-semibold">{user.name}</div>
          <div className="text-xs text-blue-200">
            {user.role !== "WORKER" ? ROLE_LABEL[user.role] : `Turno ${user.shift?.name ?? "—"} ${user.shift ? `(${hhmm(user.shift.startTime)}–${hhmm(user.shift.endTime)})` : ""}`}
          </div>
          {session && (
            <div className="mt-1 text-xs text-blue-200">
              Abierto desde las {timeOnly(session.openedAt)} · vence {timeOnly(session.expiresAt)}
            </div>
          )}
          {isWorker ? (
            <button onClick={() => setCloseOpen(true)} className="mt-3 w-full rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/20">
              Cerrar turno
            </button>
          ) : (
            <button onClick={logout} className="mt-2 text-blue-200 underline">
              Cerrar sesión
            </button>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Cabecera (móvil) */}
        <header className="flex items-center justify-between gap-2 bg-blue-900 px-4 py-3 text-white md:hidden">
          <div className="min-w-0">
            <div className="truncate font-bold">Hostal Deluxe Miraflores</div>
            {session && (
              <div className="truncate text-[11px] text-blue-200">
                {session.shift} · desde {timeOnly(session.openedAt)} · vence {timeOnly(session.expiresAt)}
              </div>
            )}
            <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-white">
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden />
              <span className="truncate">
                {user.name}
                {user.role !== "WORKER" && <span className="font-normal text-blue-200"> · {ROLE_LABEL[user.role]}</span>}
              </span>
            </div>
          </div>
          {isWorker ? (
            <button onClick={() => setCloseOpen(true)} className="shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/20">
              Cerrar turno
            </button>
          ) : (
            <button onClick={logout} className="shrink-0 rounded-md px-2 py-1 text-sm text-blue-200 hover:bg-blue-800">
              Salir
            </button>
          )}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 pb-28 md:p-6 md:pb-6">{children}</main>
      </div>

      {/* Navegación inferior (móvil): tres secciones fijas y "Más" para el resto */}
      {moreOpen && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 md:hidden" onClick={() => setMoreOpen(false)} aria-hidden />
      )}
      {moreOpen && (
        <div
          role="menu"
          className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 overflow-hidden rounded-2xl border border-blue-100 bg-white p-2 shadow-2xl shadow-blue-900/20 md:hidden"
        >
          <div className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Más secciones</div>
          {moreItems.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              role="menuitem"
              onClick={() => setMoreOpen(false)}
              className={`flex min-h-12 items-center justify-between rounded-xl px-3 text-[15px] font-semibold ${active(n.href) ? "bg-blue-50 text-blue-800" : "text-slate-700 active:bg-slate-50"}`}
            >
              <span>{n.label}</span>
              <svg viewBox="0 0 20 20" className="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M8 5l5 5-5 5" />
              </svg>
            </Link>
          ))}
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-40 rounded-t-2xl border-t border-blue-100 bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(30,58,138,0.08)] backdrop-blur md:hidden">
        <div className="grid grid-cols-4 gap-1 py-1.5">
          {mainItems.map((n) => {
            const on = active(n.href) && !moreOpen;
            return (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setMoreOpen(false)}
                className={`relative flex min-h-12 items-center justify-center rounded-xl px-1 text-center text-[12px] font-semibold leading-tight transition-colors ${on ? "bg-blue-50 text-blue-700" : "text-slate-500 active:bg-slate-50"}`}
              >
                {on && <span className="absolute top-0 h-1 w-8 rounded-full bg-blue-600" aria-hidden />}
                {n.label}
              </Link>
            );
          })}
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((o) => !o)}
            className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[12px] font-semibold transition-colors ${moreOpen || moreActive ? "bg-blue-50 text-blue-700" : "text-slate-500 active:bg-slate-50"}`}
          >
            {(moreOpen || moreActive) && <span className="absolute top-0 h-1 w-8 rounded-full bg-blue-600" aria-hidden />}
            <svg viewBox="0 0 24 24" className={`h-5 w-5 transition-transform ${moreOpen ? "rotate-90" : ""}`} fill="currentColor" aria-hidden>
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
            Más
          </button>
        </div>
      </nav>
      {closeOpen && <CloseShiftDialog onClose={() => setCloseOpen(false)} onDone={logout} />}
    </div>
  );
}

function CloseShiftDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/shift-sessions/close", { method: "POST" });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Dialog title="¿Cerrar tu turno?" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-700">
          Al cerrar el turno ya no podrás ver los registros de este turno y se cerrará tu sesión. Las habitaciones que sigan en curso quedan para el
          siguiente turno.
        </p>
        <p className="text-xs text-slate-500">Si no lo cierras, tu turno sigue abierto hasta 1 hora después de tu horario.</p>
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={busy}>
            Volver
          </Button>
          <Button variant="danger" className="flex-1" onClick={confirm} disabled={busy}>
            Sí, cerrar turno
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
