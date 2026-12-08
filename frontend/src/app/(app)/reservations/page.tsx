"use client";

import { useCallback, useEffect, useState } from "react";
import { payLabel } from "@/components/PaymentPicker";
import { CancelReservationDialog, OccupyForm, ReservationForm, reservationState } from "@/components/reservations/Reservations";
import { Badge, Button, Card, ErrorBox, Modal, PageTitle, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dateTime, money } from "@/lib/format";
import { PAYMENT_LABEL, canEdit, type Reservation, type RoomView } from "@/lib/types";

export default function ReservationsPage() {
  const editable = canEdit(useAuth().user?.role);
  const [list, setList] = useState<Reservation[] | null>(null);
  const [rooms, setRooms] = useState<RoomView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [occupy, setOccupy] = useState<Reservation | null>(null);
  const [cancel, setCancel] = useState<Reservation | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const [r, v] = await Promise.all([api<Reservation[]>("/api/reservations"), api<RoomView[]>("/api/rooms")]);
      setList(r);
      setRooms(v);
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

  const done = () => {
    setCreating(false);
    setOccupy(null);
    setCancel(null);
    load();
  };

  if (!list) return error ? <ErrorBox message={error} /> : <Spinner />;
  const active = list.filter((r) => r.status === "ACTIVE");
  const closed = list.filter((r) => r.status !== "ACTIVE");
  const occupyView = occupy ? rooms.find((v) => v.room.id === occupy.room.id) : null;

  return (
    <>
      <PageTitle title="Reservas">{editable && <Button onClick={() => setCreating(true)}>+ Nueva reserva</Button>}</PageTitle>
      <ErrorBox message={error} />

      <div className="space-y-2">
        {active.map((r) => {
          const st = reservationState(r, now);
          const room = rooms.find((v) => v.room.id === r.room.id);
          const occupiedNow = room?.room.status === "OCCUPIED";
          return (
            <Card key={r.id} className={`!p-3 text-sm ${st.late ? "border-2 !border-red-500 bg-red-50" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-blue-900">
                    Hab. {r.room.number} · {r.customerName}
                  </div>
                  <div className="text-slate-600">
                    Llegada {dateTime(r.arrivalAt)}
                    {r.phone ? ` · ${r.phone}` : ""}
                    {r.dni ? ` · DNI ${r.dni}` : ""}
                  </div>
                  <div className="text-slate-600">
                    Adelanto {money(r.advanceAmount)}
                    {r.paymentMethod ? ` · ${payLabel(r.paymentMethod, r.advanceAmount, r.paymentMethod2, r.amount2)}` : ""}
                    {r.createdByName ? ` · ${r.createdByName}` : ""}
                  </div>
                  {r.notes && <div className="text-slate-500">Notas: {r.notes}</div>}
                </div>
                <Badge tone={st.tone}>{st.text}</Badge>
              </div>
              {editable && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button className="!min-h-9" disabled={occupiedNow} onClick={() => setOccupy(r)}>
                    Marcar como ocupada
                  </Button>
                  <Button variant="ghost" className="!min-h-9 !text-red-600" onClick={() => setCancel(r)}>
                    Quitar reserva
                  </Button>
                  {occupiedNow && <span className="self-center text-xs text-amber-700">La habitación aún está ocupada.</span>}
                </div>
              )}
            </Card>
          );
        })}
        {active.length === 0 && <p className="text-sm text-slate-500">No hay reservas activas.</p>}
      </div>

      {closed.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 font-bold text-blue-900">Últimos 7 días</h2>
          <div className="space-y-2">
            {closed.map((r) => (
              <Card key={r.id} className="!p-3 text-sm text-slate-700">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">
                    Hab. {r.room.number} · {r.customerName}
                  </span>
                  <Badge tone={r.status === "CONVERTED" ? "green" : "slate"}>{r.status === "CONVERTED" ? "Ocupada" : "Quitada"}</Badge>
                </div>
                <div className="text-slate-500">
                  Llegada {dateTime(r.arrivalAt)} · adelanto {money(r.advanceAmount)}
                  {r.status === "CANCELLED" &&
                    ` · ${r.refundMethod ? `devuelto por ${PAYMENT_LABEL[r.refundMethod]}` : "adelanto no devuelto"} · motivo: ${r.cancelReason}`}
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {creating && (
        <Modal title="Nueva reserva" onClose={() => setCreating(false)}>
          <ReservationForm rooms={rooms} onDone={done} />
        </Modal>
      )}
      {occupy && occupyView && (
        <Modal title={`Ocupar habitación ${occupy.room.number}`} onClose={() => setOccupy(null)}>
          <OccupyForm view={{ ...occupyView, reservation: occupy }} onDone={done} />
        </Modal>
      )}
      {cancel && <CancelReservationDialog reservation={cancel} onClose={() => setCancel(null)} onDone={done} />}
    </>
  );
}
