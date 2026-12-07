"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, ErrorBox, Field, PageTitle, Spinner, inputCls } from "@/components/ui";
import { CrudTable } from "@/components/admin/CrudTable";
import { RoomTypesAdmin } from "@/components/admin/RoomTypesAdmin";
import { ShiftSessionsAdmin } from "@/components/admin/ShiftSessionsAdmin";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { hhmm, money } from "@/lib/format";
import { STATUS_LABEL, type Product, type Promotion, type Room, type RoomType, type Shift, type User } from "@/lib/types";

const TABS = ["Habitaciones", "Tipos de habitación", "Productos", "Promociones", "Personal", "Turnos", "Turnos abiertos", "Tarifas extra"] as const;
type Tab = (typeof TABS)[number];

const active = (a: boolean) => <Badge tone={a ? "green" : "slate"}>{a ? "Activo" : "Inactivo"}</Badge>;

export default function AdminPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Habitaciones");
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);

  const loadRefs = useCallback(() => {
    api<RoomType[]>("/api/room-types").then(setRoomTypes);
    api<Shift[]>("/api/shifts").then(setShifts);
  }, []);

  useEffect(() => {
    if (user && user.role !== "ADMIN") router.replace("/rooms");
    else if (user) loadRefs();
  }, [user, router, loadRefs]);

  if (!user || user.role !== "ADMIN") return <Spinner />;

  return (
    <>
      <PageTitle title="Administración" />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${tab === t ? "bg-blue-700 text-white" : "bg-white text-blue-800 border border-blue-200"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Habitaciones" && (
        <CrudTable<Room>
          key="rooms"
          title="Habitación"
          endpoint="/api/rooms"
          select={(views: { room: Room }[]) => views.map((v) => v.room)}
          defaults={{ number: "", roomTypeId: "", active: true }}
          toForm={(r) => ({ number: r.number, roomTypeId: String(r.roomType.id), active: r.active })}
          fields={[
            { key: "number", label: "Número o nombre", type: "text", required: true },
            { key: "roomTypeId", label: "Tipo de habitación", type: "select", numeric: true, required: true, options: roomTypes.map((t) => ({ value: t.id, label: t.name })) },
            { key: "active", label: "Activa", type: "checkbox" },
          ]}
          columns={[
            { label: "Número", render: (r) => <strong>{r.number}</strong> },
            { label: "Tipo", render: (r) => r.roomType.name },
            { label: "Estado", render: (r) => STATUS_LABEL[r.status] },
            { label: "", render: (r) => active(r.active) },
          ]}
        />
      )}

      {tab === "Tipos de habitación" && <RoomTypesAdmin onChanged={loadRefs} />}

      {tab === "Productos" && (
        <CrudTable<Product>
          key="products"
          title="Producto"
          endpoint="/api/products"
          defaults={{ name: "", price: "", active: true }}
          toForm={(p) => ({ name: p.name, price: String(p.price), active: p.active })}
          fields={[
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "price", label: "Precio (S/)", type: "number", step: "0.01", required: true },
            { key: "active", label: "Activo", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (p) => <strong>{p.name}</strong> },
            { label: "Precio", render: (p) => money(p.price) },
            { label: "", render: (p) => active(p.active) },
          ]}
        />
      )}

      {tab === "Promociones" && (
        <CrudTable<Promotion>
          key="promos"
          title="Promoción"
          endpoint="/api/promotions"
          defaults={{ name: "", description: "", discountType: "PERCENT", discountValue: "", roomTypeId: "", validFrom: "", validTo: "", active: true }}
          toForm={(p) => ({
            name: p.name,
            description: p.description ?? "",
            discountType: p.discountType,
            discountValue: String(p.discountValue),
            roomTypeId: p.roomTypeId ? String(p.roomTypeId) : "",
            validFrom: p.validFrom ?? "",
            validTo: p.validTo ?? "",
            active: p.active,
          })}
          fields={[
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "description", label: "Descripción", type: "text" },
            { key: "discountType", label: "Tipo de descuento", type: "select", required: true, options: [{ value: "PERCENT", label: "Porcentaje (%)" }, { value: "AMOUNT", label: "Monto fijo (S/)" }] },
            { key: "discountValue", label: "Valor del descuento", type: "number", step: "0.01", required: true },
            { key: "roomTypeId", label: "Aplica a", type: "select", numeric: true, options: roomTypes.map((t) => ({ value: t.id, label: t.name })), hint: "Vacío = todos los tipos." },
            { key: "validFrom", label: "Válida desde", type: "date" },
            { key: "validTo", label: "Válida hasta", type: "date" },
            { key: "active", label: "Activa", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (p) => <strong>{p.name}</strong> },
            { label: "Descuento", render: (p) => (p.discountType === "PERCENT" ? `${p.discountValue}%` : money(p.discountValue)) },
            { label: "Vigencia", render: (p) => `${p.validFrom ?? "—"} a ${p.validTo ?? "—"}` },
            { label: "", render: (p) => active(p.active) },
          ]}
        />
      )}

      {tab === "Personal" && (
        <CrudTable<User>
          key="users"
          title="Personal"
          endpoint="/api/users"
          deleteConfirm={(u) =>
            `Se eliminará a ${u.name}. Ya no podrá ingresar y se cerrará su turno si está abierto. Sus registros, cobros y cierres de caja se conservan con su nombre.`
          }
          defaults={{ email: "", name: "", role: "WORKER", shiftId: "", active: true }}
          toForm={(u) => ({ email: u.email, name: u.name, role: u.role, shiftId: u.shift ? String(u.shift.id) : "", active: u.active })}
          fields={[
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "email", label: "Correo de Google", type: "email", required: true },
            { key: "role", label: "Rol", type: "select", required: true, options: [{ value: "WORKER", label: "Trabajador" }, { value: "ADMIN", label: "Administrador" }] },
            { key: "shiftId", label: "Turno", type: "select", numeric: true, options: shifts.filter((s) => s.active).map((s) => ({ value: s.id, label: `${s.name} (${hhmm(s.startTime)}–${hhmm(s.endTime)})` })), hint: "Obligatorio para trabajadores." },
            { key: "active", label: "Activo", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (u) => <strong>{u.name}</strong> },
            { label: "Correo", render: (u) => u.email },
            { label: "Rol", render: (u) => (u.role === "ADMIN" ? "Administrador" : "Trabajador") },
            { label: "Turno", render: (u) => u.shift?.name ?? "—" },
            { label: "", render: (u) => active(u.active) },
          ]}
        />
      )}

      {tab === "Turnos" && (
        <CrudTable<Shift>
          key="shifts"
          title="Turno"
          endpoint="/api/shifts"
          onSaved={loadRefs}
          defaults={{ name: "", startTime: "07:00", endTime: "15:00", active: true }}
          toForm={(s) => ({ name: s.name, startTime: hhmm(s.startTime), endTime: hhmm(s.endTime), active: s.active })}
          fields={[
            { key: "name", label: "Nombre", type: "text", required: true },
            { key: "startTime", label: "Hora de inicio", type: "time", required: true },
            { key: "endTime", label: "Hora de fin", type: "time", required: true, hint: "Si es menor al inicio, el turno cruza la medianoche." },
            { key: "active", label: "Activo", type: "checkbox" },
          ]}
          columns={[
            { label: "Nombre", render: (s) => <strong>{s.name}</strong> },
            { label: "Horario", render: (s) => `${hhmm(s.startTime)} – ${hhmm(s.endTime)}` },
            { label: "", render: (s) => active(s.active) },
          ]}
        />
      )}

      {tab === "Turnos abiertos" && <ShiftSessionsAdmin />}

      {tab === "Tarifas extra" && <ExtraRates />}
    </>
  );
}

function ExtraRates() {
  const [hour, setHour] = useState("");
  const [half, setHalf] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Record<string, number>>("/api/settings").then((s) => {
      setHour(String(s.extra_hour_price));
      setHalf(String(s.extra_half_hour_price));
    });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setError(null);
    try {
      await api("/api/settings", { method: "PUT", body: { extra_hour_price: Number(hour), extra_half_hour_price: Number(half) } });
      setMsg("Tarifas guardadas");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Card className="max-w-md">
      <form onSubmit={save} className="space-y-3">
        <h2 className="font-bold text-blue-900">Tarifas de tiempo extra</h2>
        <Field label="1 hora extra (S/)">
          <input className={inputCls} type="number" min="0" step="0.5" required value={hour} onChange={(e) => setHour(e.target.value)} />
        </Field>
        <Field label="30 minutos extra (S/)" hint="Cada fracción de 30 minutos, o parte de ella, se cobra completa.">
          <input className={inputCls} type="number" min="0" step="0.5" required value={half} onChange={(e) => setHalf(e.target.value)} />
        </Field>
        <ErrorBox message={error} />
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        <Button type="submit">Guardar</Button>
      </form>
    </Card>
  );
}
