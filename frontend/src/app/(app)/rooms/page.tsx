"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckInForm } from "@/components/rooms/CheckInForm";
import { StayPanel } from "@/components/rooms/StayPanel";
import { StayDetail } from "@/components/rooms/StayDetail";
import { CancelReservationDialog, OccupyForm, ReservationForm, reservationState } from "@/components/reservations/Reservations";
import { useAuth } from "@/lib/auth";
import { Badge, Button, ErrorBox, Modal, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { money, timeOnly } from "@/lib/format";
import { STATUS_LABEL, canEdit, rateLabel, type RoomStatus, type RoomView } from "@/lib/types";

type Tab = "available" | "occupied" | "other";

const TONE: Record<RoomStatus, string> = {
  AVAILABLE: "border-emerald-300 bg-emerald-50",
  OCCUPIED: "border-blue-400 bg-blue-50",
  CLEANING: "border-amber-300 bg-amber-50",
  MAINTENANCE: "border-slate-300 bg-slate-100",
};

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

const isMatrimonial = (v: RoomView) => /matrimonial/i.test(v.room.roomType.name);

export default function RoomsPage() {
  const [rooms, setRooms] = useState<RoomView[] | null>(null);
  const [selected, setSelected] = useState<RoomView | null>(null);
  const [tab, setTab] = useState<Tab>("available");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [reserving, setReserving] = useState(false);
  const [occupying, setOccupying] = useState(false);
  const [cancelRes, setCancelRes] = useState(false);
  const editable = canEdit(useAuth().user?.role);

  const load = useCallback(async () => {
    try {
      setRooms(await api<RoomView[]>("/api/rooms"));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial de datos
    load();
    const t = setInterval(() => {
      setNow(Date.now());
      load();
    }, 30000);
    return () => clearInterval(t);
  }, [load]);

  async function setStatus(id: number, status: RoomStatus) {
    try {
      await api(`/api/rooms/${id}/status`, { method: "PUT", body: { status } });
      setSelected(null);
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const close = useCallback(() => {
    setSelected(null);
    setReserving(false);
    setOccupying(false);
    setCancelRes(false);
  }, []);

  if (!rooms) return error ? <ErrorBox message={error} /> : <Spinner />;

  const active = rooms.filter((r) => r.room.active);
  // Las reservadas (bloqueadas hoy) se muestran junto a las ocupadas
  const available = active.filter((r) => r.room.status === "AVAILABLE" && !r.reservation);
  const occupied = active
    .filter((r) => r.room.status === "OCCUPIED" || (r.reservation && r.room.status !== "MAINTENANCE"))
    .sort((a, b) => (a.activeStay?.expectedCheckOut ?? "").localeCompare(b.activeStay?.expectedCheckOut ?? ""));
  const other = active.filter((r) => (r.room.status === "CLEANING" && !r.reservation) || r.room.status === "MAINTENANCE");

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "available", label: "Disponibles", count: available.length },
    { id: "occupied", label: "Ocupadas", count: occupied.length },
    { id: "other", label: "Otros", count: other.length },
  ];

  const card = (v: RoomView) => {
    const res = v.reservation && !v.activeStay ? reservationState(v.reservation, now) : null;
    const late = (v.activeStay && new Date(v.activeStay.expectedCheckOut).getTime() < now) || res?.late;
    const t = v.room.roomType;
    return (
      <button
        key={v.room.id}
        onClick={() => setSelected(v)}
        className={`rounded-xl border-2 p-3 text-left shadow-sm transition active:scale-[0.98] ${TONE[v.room.status]} ${late ? "!border-red-500" : ""}`}
      >
        <div className="flex items-start justify-between gap-1">
          <span className="text-xl font-extrabold text-blue-900">{v.room.number}</span>
          {res ? (
            <Badge tone="amber">Reservada</Badge>
          ) : (
            <Badge tone={v.room.status === "AVAILABLE" ? "green" : v.room.status === "OCCUPIED" ? "blue" : "amber"}>
              {STATUS_LABEL[v.room.status]}
            </Badge>
          )}
        </div>
        <div className="mt-1 text-xs text-slate-600">{t.name}</div>
        <div className="text-xs text-slate-500">
          {t.rates
            .filter((r) => r.active)
            .map((r) => `${rateLabel(r)} ${money(r.price)}`)
            .join(" · ")}
        </div>
        {res && v.reservation && (
          <div className="mt-2 text-xs text-slate-700">
            <div className="truncate font-medium">{v.reservation.customerName}</div>
            <div className={res.late ? "font-bold text-red-600" : res.tone === "amber" ? "font-semibold text-amber-700" : ""}>{res.text}</div>
          </div>
        )}
        {v.activeStay && v.reservation && <div className="mt-1 text-[11px] font-semibold text-amber-700">Reservada {timeOnly(v.reservation.arrivalAt)}</div>}
        {v.activeStay && (
          <div className="mt-2 text-xs text-slate-700">
            <div className="truncate font-medium">{v.activeStay.customerName}</div>
            <div className={late ? "font-bold text-red-600" : ""}>
              Sale {timeOnly(v.activeStay.expectedCheckOut)}
              {late ? " · excedido" : ""}
            </div>
          </div>
        )}
      </button>
    );
  };

  const matrimonial = available.filter(isMatrimonial);
  const smaller = available.filter((v) => !isMatrimonial(v));

  return (
    <>
      <PageTitle title="Habitaciones" />
      <ErrorBox message={error} />

      <div role="tablist" className="sticky top-0 z-30 -mx-4 mb-4 grid grid-cols-3 gap-2 bg-[var(--background)] px-4 py-2 md:static md:mx-0 md:max-w-xl md:px-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 rounded-lg px-2 text-sm font-semibold ${tab === t.id ? "bg-blue-700 text-white" : "border border-blue-200 bg-white text-blue-800"}`}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      {tab === "available" && (
        <div className="space-y-6">
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-blue-900">Matrimoniales ({matrimonial.length})</h2>
            <div className={GRID}>{matrimonial.map(card)}</div>
            {matrimonial.length === 0 && <p className="text-sm text-slate-500">No hay matrimoniales disponibles.</p>}
          </section>
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-blue-900">Triples / Dobles / Personales ({smaller.length})</h2>
            <div className={GRID}>{smaller.map(card)}</div>
            {smaller.length === 0 && <p className="text-sm text-slate-500">No hay habitaciones de este tipo disponibles.</p>}
          </section>
        </div>
      )}

      {tab === "occupied" && (
        <>
          <div className={GRID}>{occupied.map(card)}</div>
          {occupied.length === 0 && <p className="text-sm text-slate-500">No hay habitaciones ocupadas.</p>}
        </>
      )}

      {tab === "other" && (
        <>
          <div className={GRID}>{other.map(card)}</div>
          {other.length === 0 && <p className="text-sm text-slate-500">No hay habitaciones en limpieza ni mantenimiento.</p>}
        </>
      )}

      {active.length === 0 && <p className="mt-6 text-center text-slate-500">No hay habitaciones. El administrador debe crearlas en Admin.</p>}

      {selected && (
        <Modal title={`Habitación ${selected.room.number}`} onClose={close}>
          {selected.reservation && !selected.activeStay && (
            <div className="space-y-3">
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Reservada para <strong>{selected.reservation.customerName}</strong> · {reservationState(selected.reservation, now).text}
                <div className="text-xs">Adelanto pagado: {money(selected.reservation.advanceAmount)}</div>
              </div>
              {editable && !occupying && (
                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={() => setOccupying(true)}>Marcar como ocupada</Button>
                  <Button variant="secondary" className="!text-red-600" onClick={() => setCancelRes(true)}>
                    Quitar reserva
                  </Button>
                </div>
              )}
              {editable && occupying && (
                <OccupyForm
                  view={selected}
                  onDone={() => {
                    close();
                    load();
                  }}
                />
              )}
              {cancelRes && (
                <CancelReservationDialog
                  reservation={selected.reservation}
                  onClose={() => setCancelRes(false)}
                  onDone={() => {
                    close();
                    load();
                  }}
                />
              )}
            </div>
          )}
          {!editable && !selected.reservation && selected.room.status !== "OCCUPIED" && <p className="text-sm text-slate-600">Estado: {STATUS_LABEL[selected.room.status]}. (Solo lectura)</p>}
          {!editable && selected.room.status === "OCCUPIED" && selected.activeStay && <StayDetail stayId={selected.activeStay.id} />}
          {editable && selected.room.status === "AVAILABLE" && !selected.reservation && reserving && (
            <ReservationForm
              rooms={rooms}
              roomId={selected.room.id}
              onDone={() => {
                close();
                load();
              }}
            />
          )}
          {editable && selected.room.status === "AVAILABLE" && !selected.reservation && !reserving && (
            <CheckInForm
              room={selected.room}
              onDone={() => {
                close();
                load();
              }}
            />
          )}
          {editable && selected.room.status === "OCCUPIED" && selected.activeStay && (
            <StayPanel
              stayId={selected.activeStay.id}
              onChanged={load}
              onClosed={() => {
                close();
                load();
              }}
            />
          )}
          {editable && !selected.reservation && (selected.room.status === "CLEANING" || selected.room.status === "MAINTENANCE") && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">Estado actual: {STATUS_LABEL[selected.room.status]}.</p>
              <Button className="w-full" onClick={() => setStatus(selected.room.id, "AVAILABLE")}>
                Marcar como disponible
              </Button>
            </div>
          )}
          {editable && selected.room.status === "AVAILABLE" && !selected.reservation && (
            <div className="mt-3 flex justify-center gap-4">
              <button className="text-xs font-semibold text-blue-700 underline" onClick={() => setReserving((x) => !x)}>
                {reserving ? "Registrar ingreso" : "Reservar esta habitación"}
              </button>
              <button className="text-xs text-slate-500 underline" onClick={() => setStatus(selected.room.id, "MAINTENANCE")}>
                Poner en mantenimiento
              </button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
