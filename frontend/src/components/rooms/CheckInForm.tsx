"use client";

import { Select } from "@/components/Select";
import { PaymentPicker, emptyPay, payPayload, payValid, type PayState } from "@/components/PaymentPicker";
import { useEffect, useState } from "react";
import { Button, ErrorBox, Field, inputCls } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { hhmm, money, todayISO } from "@/lib/format";
import { rateLabel, type BillingMode, type DniLookup, type Parking, type ParkingStatus, type Promotion, type Room } from "@/lib/types";

export function CheckInForm({ room, onDone }: { room: Room; onDone: () => void }) {
  const type = room.roomType;
  const rates = type.rates.filter((r) => r.active);

  const [promos, setPromos] = useState<Promotion[]>([]);
  const [dni, setDni] = useState("");
  const [name, setName] = useState("");
  const [lookup, setLookup] = useState<DniLookup | null>(null);
  const [ignoreBlacklist, setIgnoreBlacklist] = useState(false);
  const [promotionId, setPromotionId] = useState("");
  const [rateId, setRateId] = useState<number | null>(rates.length === 1 ? rates[0].id : null);
  const [pay, setPay] = useState<PayState>(emptyPay);
  const [parking, setParking] = useState<Parking | null>(null);
  const [parkingNote, setParkingNote] = useState("");
  const [parkingInfo, setParkingInfo] = useState<ParkingStatus | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const rate = rates.find((r) => r.id === rateId) ?? null;

  // Tarifa personalizada: solo aparece si se elige esa opción.
  const [custom, setCustom] = useState(false);
  const [customMode, setCustomMode] = useState<BillingMode>("HOURLY");
  const [customPrice, setCustomPrice] = useState("");
  const [customHours, setCustomHours] = useState("");
  const customValid = customPrice !== "" && Number(customPrice) >= 0 && (customMode === "NIGHT" || Number(customHours) >= 1);
  const chosenPrice = custom ? Number(customPrice || 0) : rate?.price;
  const hasTariff = custom ? customValid : !!rate;

  // Descuento de la promoción elegida (misma regla que el servidor: porcentaje o monto fijo, sin pasar del precio).
  const promo = promos.find((p) => String(p.id) === promotionId) ?? null;
  const basePrice = chosenPrice ?? 0;
  const discount = promo
    ? Math.min(basePrice, promo.discountType === "PERCENT" ? Math.round(basePrice * promo.discountValue) / 100 : promo.discountValue)
    : 0;
  const finalPrice = Math.max(0, basePrice - discount);

  useEffect(() => {
    api<Promotion[]>("/api/promotions").then((all) => {
      const today = todayISO();
      setPromos(
        all.filter(
          (p) =>
            p.active &&
            (p.roomTypeId == null || p.roomTypeId === type.id) && // el servidor omite los campos vacíos (llegan como undefined)
            (!p.validFrom || p.validFrom <= today) &&
            (!p.validTo || p.validTo >= today),
        ),
      );
    });
  }, [type.id]);

  useEffect(() => {
    api<ParkingStatus>("/api/stays/parking").then(setParkingInfo).catch(() => setParkingInfo(null));
  }, []);

  const carFree = parkingInfo ? parkingInfo.carSpaces - parkingInfo.carUsed : 0;
  const motoFree = parkingInfo ? parkingInfo.motoSpaces - parkingInfo.motoUsed : 0;

  async function search() {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await api<DniLookup>(`/api/customers/dni/${dni}`);
      setLookup(res);
      if (res.fullName) setName(res.fullName);
      if (!res.found) {
        setInfo(
          res.lookupConfigured
            ? "No se encontró ese DNI en la consulta. Escribe el nombre manualmente."
            : "La consulta automática de DNI no está activada (falta el token). Escribe el nombre manualmente.",
        );
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!hasTariff || !payValid(pay, finalPrice)) return;
    const p = payPayload(pay, finalPrice);
    setError(null);
    setBusy(true);
    try {
      await api("/api/stays", {
        method: "POST",
        body: {
          roomId: room.id,
          dni,
          customerName: name,
          rateId: custom ? null : rate?.id,
          custom: custom ? { mode: customMode, price: Number(customPrice), hours: customMode === "HOURLY" ? Number(customHours) : null } : null,
          entryPaymentMethod: p.paymentMethod,
          entrySplit: p.split,
          cash: p.cash,
          parking,
          parkingNote: parking ? parkingNote || null : null,
          promotionId: promotionId ? Number(promotionId) : null,
          // La hora de ingreso la pone el servidor (no se puede alterar cambiando la hora del dispositivo).
          notes: notes || null,
          ignoreBlacklist,
        },
      });
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const blocked = lookup?.blacklisted && !ignoreBlacklist;

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-900">{type.name}</div>

      <Field label="Tarifa">
        {rates.length === 0 && <p className="mb-2 text-sm text-red-600">Este tipo de habitación no tiene tarifas. Puedes usar una personalizada.</p>}
        {(
          <div className="grid auto-rows-fr grid-cols-2 gap-2">
            {rates.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setCustom(false);
                  setRateId(r.id);
                }}
                className={`flex h-full min-h-20 flex-col items-center justify-center rounded-lg border px-2 py-1 text-center text-sm font-semibold ${!custom && rateId === r.id ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
              >
                <div>{rateLabel(r)}</div>
                <div className="text-base">{money(r.price)}</div>
                {r.mode === "NIGHT" && <div className="text-[11px] font-normal opacity-80">salida {hhmm(r.checkoutTime ?? "12:00")}</div>}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setCustom(true);
                setRateId(null);
              }}
              className={`flex h-full min-h-20 flex-col items-center justify-center rounded-lg border border-dashed px-2 py-1 text-center text-sm font-semibold ${custom ? "border-amber-600 bg-amber-500 text-white" : "border-amber-400 bg-amber-50 text-amber-800"}`}
            >
              Personalizada
            </button>
          </div>
        )}
      </Field>

      {custom && (
        <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Tarifa personalizada</p>
          <div className="grid grid-cols-2 gap-2">
            {(["HOURLY", "NIGHT"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setCustomMode(m)}
                className={`min-h-11 rounded-lg border text-sm font-semibold ${customMode === m ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
              >
                {m === "HOURLY" ? "Por horas" : "Por noche"}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monto (S/)">
              <input className={inputCls} type="number" min="0" step="0.5" required value={customPrice} onChange={(e) => setCustomPrice(e.target.value)} />
            </Field>
            {customMode === "HOURLY" ? (
              <Field label="Horas">
                <input className={inputCls} type="number" min="1" required value={customHours} onChange={(e) => setCustomHours(e.target.value)} />
              </Field>
            ) : (
              <Field label="Salida">
                <div className="flex min-h-11 items-center rounded-lg bg-white px-3 text-sm text-slate-700">
                  {hhmm(type.rates.find((r) => r.mode === "NIGHT" && r.checkoutTime)?.checkoutTime ?? "12:00")} (día siguiente)
                </div>
              </Field>
            )}
          </div>
        </div>
      )}

      <Field label="DNI del cliente">
        <div className="flex gap-2">
          <input
            className={inputCls}
            inputMode="numeric"
            maxLength={8}
            pattern="\d{8}"
            required
            value={dni}
            onChange={(e) => {
              setDni(e.target.value.replace(/\D/g, ""));
              setLookup(null);
              setInfo(null);
            }}
          />
          <Button type="button" variant="secondary" disabled={dni.length !== 8 || busy} onClick={search}>
            Buscar
          </Button>
        </div>
      </Field>

      {info && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{info}</div>}

      {lookup?.blacklisted && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          <strong>Cliente en lista negra.</strong> Motivo: {lookup.blacklistReason}
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" checked={ignoreBlacklist} onChange={(e) => setIgnoreBlacklist(e.target.checked)} />
            Permitir el ingreso de todas formas
          </label>
        </div>
      )}

      <Field label="Nombre completo">
        <input className={inputCls} required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>

      <Field label="Promoción">
        <Select value={promotionId} onChange={(e) => setPromotionId(e.target.value)}>
          <option value="">Sin promoción</option>
          {promos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.discountType === "PERCENT" ? `${p.discountValue}%` : money(p.discountValue)})
            </option>
          ))}
        </Select>
      </Field>

      {promo && hasTariff && (
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <div className="flex justify-between">
            <span>Tarifa</span>
            <span>{money(basePrice)}</span>
          </div>
          <div className="flex justify-between">
            <span>Descuento · {promo.name}</span>
            <span>- {money(discount)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-emerald-200 pt-1 font-bold">
            <span>Total a pagar</span>
            <span>{money(finalPrice)}</span>
          </div>
        </div>
      )}

      <PaymentPicker total={finalPrice} value={pay} onChange={setPay} />

      <div className="space-y-2 rounded-lg border border-slate-200 p-3">
        <span className="block text-sm font-medium text-slate-700">Cochera (gratis)</span>
        <div className="grid grid-cols-3 gap-2">
          {([null, "CAR", "MOTO"] as const).map((k) => {
            const free = k === "CAR" ? carFree : k === "MOTO" ? motoFree : 1;
            return (
              <button
                key={k ?? "none"}
                type="button"
                disabled={k !== null && free <= 0}
                onClick={() => setParking(k)}
                className={`min-h-11 rounded-lg border px-1 text-sm font-semibold disabled:opacity-40 ${parking === k ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}
              >
                {k === null ? "No usa" : k === "CAR" ? "Carro" : "Moto"}
                {k !== null && <span className="block text-[11px] font-normal">{free > 0 ? `${free} libre${free === 1 ? "" : "s"}` : "sin espacio"}</span>}
              </button>
            );
          })}
        </div>
        {parkingInfo && parkingInfo.carSpaces === 0 && parkingInfo.motoSpaces === 0 && (
          <p className="text-xs text-slate-500">El administrador aún no configuró los espacios de cochera.</p>
        )}
        {parking && (
          <input className={inputCls} placeholder="Nota: placa, color, modelo…" value={parkingNote} onChange={(e) => setParkingNote(e.target.value)} maxLength={120} />
        )}
      </div>

      <Field label="Notas">
        <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      </Field>

      <p className="text-xs text-slate-500">
        Los datos personales se usan solo para el registro de hospedaje (Ley N.° 29733). Informa al cliente.
      </p>

      <ErrorBox message={error} />
      <Button type="submit" className="w-full" disabled={busy || !!blocked || dni.length !== 8 || !hasTariff || !payValid(pay, finalPrice)}>
        {hasTariff ? `Registrar ingreso · ${money(finalPrice)}` : "Registrar ingreso"}
      </Button>
    </form>
  );
}
