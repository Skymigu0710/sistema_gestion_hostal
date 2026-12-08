package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.*;
import com.hostaldeluxe.api.repo.*;
import com.hostaldeluxe.api.web.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Caja: todos los movimientos de dinero (cobros, devoluciones y vueltos) con su hora y forma de pago.
 * El cierre de un turno es la suma de los movimientos dentro de su horario.
 */
@Service
public class CashRegisterService {
    /** Tipo de movimiento: ingresos por habitación, tiempo extra o productos; devoluciones; ajustes de vuelto. */
    /** ADVANCE_VOID = adelanto de una reserva que luego se devolvió: mueve caja pero no cuenta como ingreso. */
    public enum Category { ROOM, EXTRA, PRODUCT, REFUND, CHANGE, ADVANCE_VOID }

    /** by = usuario que registró el movimiento. */
    public record Movement(Instant at, String concept, String detail, PaymentMethod method, BigDecimal amount,
                           Long stayId, Category category, Long by) {}

    public record MethodTotal(PaymentMethod method, BigDecimal income, BigDecimal outflow, BigDecimal net) {}

    public record Pickup(Long id, Instant at, BigDecimal balanceBefore, BigDecimal collected, BigDecimal left,
                         String by, String note) {}

    public record Amount(PaymentMethod method, BigDecimal amount) {}

    /** Efectivo movido por otra persona mientras este turno estaba abierto (turnos cruzados). */
    public record OtherCash(String by, BigDecimal amount) {}

    /**
     * Cierre de turno. Caja física: openingCash + entradas de efectivo - salidas de efectivo - recogido = closingCash.
     * Ingresos (revenue*): cobros por habitación, horas extra y productos, sin estadías canceladas. No cambian al recoger caja.
     */
    public record Register(Instant from, Instant to, String shiftName, boolean finished, Instant generatedAt,
                           List<MethodTotal> totals, BigDecimal netTotal, BigDecimal cashExpected, List<Movement> movements,
                           BigDecimal openingCash, BigDecimal closingCash, BigDecimal collectedTotal, List<Pickup> pickups,
                           BigDecimal roomRevenue, BigDecimal extraRevenue, BigDecimal productRevenue, BigDecimal revenueTotal,
                           List<Amount> revenueByMethod, BigDecimal yapeChange, BigDecimal refunds,
                           Instant cuadreFrom, Instant cuadreTo, BigDecimal ownCashIn, BigDecimal ownCashOut,
                           BigDecimal otherCash, List<OtherCash> otherCashBy, Map<Long, String> userNames) {}

    public record PickupReq(@jakarta.validation.constraints.NotNull @jakarta.validation.constraints.DecimalMin("0.00") BigDecimal left,
                            @jakarta.validation.constraints.Size(max = 200) String note) {}

    private final StayRepository stays;
    private final SaleRepository sales;
    private final StayExtraRepository extras;
    private final StayPaymentRepository payments;
    private final CashChangeRepository changes;
    private final ShiftRepository shiftRepo;
    private final ShiftService shifts;
    private final CashPickupRepository pickups;
    private final UserRepository users;
    private final ShiftSessionRepository sessionRepo;
    private final ReservationRepository reservations;

    public CashRegisterService(StayRepository stays, SaleRepository sales, StayExtraRepository extras,
                               StayPaymentRepository payments, CashChangeRepository changes,
                               ShiftRepository shiftRepo, ShiftService shifts, CashPickupRepository pickups,
                               UserRepository users, ShiftSessionRepository sessionRepo, ReservationRepository reservations) {
        this.reservations = reservations;
        this.sessionRepo = sessionRepo;
        this.pickups = pickups;
        this.users = users;
        this.stays = stays;
        this.sales = sales;
        this.extras = extras;
        this.payments = payments;
        this.changes = changes;
        this.shiftRepo = shiftRepo;
        this.shifts = shifts;
    }

    /** Trabajador: su turno actual. Administrador: el turno y fecha elegidos (sin turno = todo el día). */
    @Transactional(readOnly = true)
    public Register register(AppUser user, LocalDate date, Long shiftId) {
        ShiftService.Window w;
        String name;
        List<Movement> list;
        Shift selShift = null;
        if (user.getRole() == Role.WORKER) {
            // Trabajador: solo lo que registró él desde que abrió su turno
            w = shifts.scope(user);
            name = shifts.currentSession(user).map(x -> x.getShift().getName()).orElse("Mi turno");
            list = movements(w.start(), w.end()).stream().filter(m -> user.getId().equals(m.by())).toList();
        } else if (shiftId != null) {
            Shift s = shiftRepo.findById(shiftId).orElseThrow(() -> ApiException.notFound("Turno no encontrado"));
            LocalDate d = date != null ? date : shifts.window(s, Instant.now()).start().atZone(shifts.zone()).toLocalDate();
            w = shifts.windowOn(s, d);
            name = s.getName();
            selShift = s;
            // Incluye lo registrado fuera del horario (margen de entrada/salida y extensiones del administrador) por el personal de este turno
            list = attributedTo(s, movements(w.start().minus(ShiftService.EXPAND), w.end().plus(ShiftService.EXPAND)));
        } else {
            // Día de operación completo (p. ej. 07:30 a 07:30 del día siguiente)
            java.time.LocalTime ds = shifts.dayStart();
            LocalDate d = date != null ? date : shifts.businessDate(Instant.now(), ds);
            w = new ShiftService.Window(shifts.dayStartAt(d, ds), shifts.dayStartAt(d.plusDays(1), ds));
            name = "Todo el día";
            list = movements(w.start(), w.end());
        }
        Map<PaymentMethod, MethodTotal> totals = totals(list);
        BigDecimal net = totals.values().stream().map(MethodTotal::net).reduce(BigDecimal.ZERO, BigDecimal::add);

        Instant now = Instant.now();
        boolean worker = user.getRole() == Role.WORKER;
        boolean finished = !worker && !now.isBefore(w.end());

        // Ventana del cuadre: cuando el turno trabajó realmente.
        // Trabajador: desde que abrió su turno hasta ahora. Turno (admin): su horario, ampliado si su personal entró antes o salió después.
        Instant from = w.start();
        Instant to = w.end();
        if (selShift != null) {
            for (ShiftSession ss : sessionRepo.findByShift_IdAndOpenedAtGreaterThanEqualAndOpenedAtLessThan(
                    selShift.getId(), w.start().minus(ShiftService.EXPAND), w.end())) {
                if (ss.getOpenedAt().isBefore(from)) from = ss.getOpenedAt();
                Instant end = ss.getClosedAt() != null ? ss.getClosedAt() : ss.getExpiresAt();
                if (end.isAfter(to)) to = end;
            }
        }
        if (to.isAfter(now)) to = now;
        if (to.isBefore(from)) to = from;

        BigDecimal opening = balanceAt(from);
        BigDecimal closing = balanceAt(to);
        List<Pickup> pickupList = pickupsOf(pickups.findByAtGreaterThanEqualAndAtLessThanOrderByAt(from, to));
        BigDecimal collected = pickupList.stream().map(Pickup::collected).reduce(BigDecimal.ZERO, BigDecimal::add);

        // Efectivo en la ventana: lo propio del turno y lo de otros turnos (si se cruzaron)
        List<Movement> cashAll = movements(from, to).stream().filter(m -> m.method() == PaymentMethod.CASH).toList();
        final Shift sel = selShift;
        List<Movement> ownCash = worker ? cashAll.stream().filter(m -> user.getId().equals(m.by())).toList()
                : sel != null ? attributedTo(sel, cashAll) : cashAll;
        BigDecimal ownIn = ownCash.stream().map(Movement::amount).filter(a -> a.signum() > 0).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal ownOut = ownCash.stream().map(Movement::amount).filter(a -> a.signum() < 0).map(BigDecimal::negate).reduce(BigDecimal.ZERO, BigDecimal::add);
        Set<Movement> ownSet = Collections.newSetFromMap(new IdentityHashMap<>());
        ownSet.addAll(ownCash);
        List<Movement> others = cashAll.stream().filter(m -> !ownSet.contains(m)).toList();
        BigDecimal otherCash = others.stream().map(Movement::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        Map<Long, String> names = users.findAllById(others.stream().map(Movement::by).filter(Objects::nonNull).collect(Collectors.toSet()))
                .stream().collect(Collectors.toMap(AppUser::getId, AppUser::getName));
        Map<String, BigDecimal> byName = new TreeMap<>();
        others.forEach(m -> byName.merge(m.by() == null ? "Sin usuario" : names.getOrDefault(m.by(), "Usuario"), m.amount(), BigDecimal::add));
        List<OtherCash> otherBy = byName.entrySet().stream().map(e -> new OtherCash(e.getKey(), e.getValue())).toList();

        // Ingresos del turno (sin estadías canceladas)
        Set<Long> ids = list.stream().map(Movement::stayId).filter(Objects::nonNull).collect(Collectors.toSet());
        Set<Long> cancelled = stays.findAllById(ids).stream().filter(s -> s.getStatus() == Stay.Status.CANCELLED)
                .map(Stay::getId).collect(Collectors.toSet());
        List<Movement> revenue = list.stream()
                .filter(m -> m.category() == Category.ROOM || m.category() == Category.EXTRA || m.category() == Category.PRODUCT)
                .filter(m -> m.stayId() == null || !cancelled.contains(m.stayId()))
                .toList();
        BigDecimal roomRev = sumOf(revenue, Category.ROOM);
        BigDecimal extraRev = sumOf(revenue, Category.EXTRA);
        BigDecimal productRev = sumOf(revenue, Category.PRODUCT);
        List<Amount> byMethod = new ArrayList<>();
        for (PaymentMethod m : PaymentMethod.values()) {
            byMethod.add(new Amount(m, revenue.stream().filter(x -> x.method() == m).map(Movement::amount).reduce(BigDecimal.ZERO, BigDecimal::add)));
        }
        BigDecimal yapeChange = list.stream().filter(m -> m.category() == Category.CHANGE && m.method() == PaymentMethod.YAPE)
                .map(m -> m.amount().negate()).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal refunds = list.stream().filter(m -> m.category() == Category.REFUND || (m.category() == Category.ADVANCE_VOID && m.amount().signum() < 0))
                .map(m -> m.amount().negate()).reduce(BigDecimal.ZERO, BigDecimal::add);

        return new Register(w.start(), w.end(), name, finished, now, new ArrayList<>(totals.values()), net,
                totals.get(PaymentMethod.CASH).net(), list, opening, closing, collected, pickupList,
                roomRev, extraRev, productRev, roomRev.add(extraRev).add(productRev), byMethod, yapeChange, refunds,
                from, to, ownIn, ownOut, otherCash, otherBy, namesOf(list));
    }

    // ---------- Caja física ----------

    /** Efectivo en caja en un momento: sencillo del último recojo + efectivo movido desde entonces. */
    @Transactional(readOnly = true)
    public BigDecimal balanceAt(Instant t) {
        Optional<CashPickup> last = pickups.findFirstByAtLessThanEqualOrderByAtDescIdDesc(t);
        BigDecimal base = last.map(CashPickup::getLeftAmount).orElse(BigDecimal.ZERO);
        Instant since = last.map(CashPickup::getAt).orElse(Instant.EPOCH);
        BigDecimal moved = movements(since, t).stream().filter(m -> m.method() == PaymentMethod.CASH)
                .map(Movement::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        return base.add(moved);
    }

    /** Recoge la caja: registra cuánto había y deja el sencillo indicado como nueva caja. */
    @Transactional
    public Pickup pickup(PickupReq req, AppUser user) {
        Instant now = Instant.now();
        CashPickup p = new CashPickup();
        p.setAt(now);
        p.setBalanceBefore(balanceAt(now));
        p.setLeftAmount(req.left().setScale(2, java.math.RoundingMode.HALF_UP));
        p.setNote(req.note() == null || req.note().isBlank() ? null : req.note().trim());
        p.setCreatedBy(user.getId());
        return pickupsOf(List.of(pickups.save(p))).get(0);
    }

    private List<Pickup> pickupsOf(List<CashPickup> list) {
        Set<Long> userIds = list.stream().map(CashPickup::getCreatedBy).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Long, String> names = users.findAllById(userIds).stream().collect(Collectors.toMap(AppUser::getId, AppUser::getName));
        return list.stream().map(p -> new Pickup(p.getId(), p.getAt(), p.getBalanceBefore(), p.collected(), p.getLeftAmount(),
                names.getOrDefault(p.getCreatedBy(), ""), p.getNote())).toList();
    }

    /**
     * Movimientos que pertenecen a un turno: los registrados por trabajadores de ese turno (aunque sea en su
     * tiempo expandido) y los del administrador hechos dentro del horario del turno.
     */
    private List<Movement> attributedTo(Shift shift, List<Movement> list) {
        Set<Long> ids = list.stream().map(Movement::by).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<Long, AppUser> byId = users.findAllById(ids).stream().collect(Collectors.toMap(AppUser::getId, Function.identity()));
        List<Shift> active = shifts.activeShifts();
        Instant min = list.stream().map(Movement::at).min(Comparator.naturalOrder()).orElse(Instant.now());
        Instant max = list.stream().map(Movement::at).max(Comparator.naturalOrder()).orElse(Instant.now());
        List<ShiftSession> worked = list.isEmpty() ? List.of() : sessionRepo.findByOpenedAtLessThanAndExpiresAtGreaterThan(max.plusSeconds(1), min);
        return list.stream().filter(m -> {
            AppUser u = m.by() == null ? null : byId.get(m.by());
            if (u != null && u.getRole() == Role.WORKER) {
                // Turno que el trabajador tenía abierto en ese momento (p. ej. la cobertura de un descansero)
                Optional<ShiftSession> ss = worked.stream().filter(x -> x.getUserId().equals(u.getId())
                        && !x.getOpenedAt().isAfter(m.at())
                        && m.at().isBefore(x.getClosedAt() != null ? x.getClosedAt().plusSeconds(1) : x.getExpiresAt())).findFirst();
                if (ss.isPresent()) return ss.get().getShift().getId().equals(shift.getId());
                if (u.getShift() != null) return u.getShift().getId().equals(shift.getId());
            }
            Shift at = shifts.shiftAt(m.at(), active);
            return at != null && at.getId().equals(shift.getId());
        }).toList();
    }

    /** Nombre de quien registró cada movimiento (incluye usuarios eliminados: sus registros se conservan). */
    private Map<Long, String> namesOf(List<Movement> list) {
        Set<Long> ids = list.stream().map(Movement::by).filter(Objects::nonNull).collect(Collectors.toSet());
        return users.findAllById(ids).stream().collect(Collectors.toMap(AppUser::getId, AppUser::getName));
    }

    private BigDecimal sumOf(List<Movement> list, Category c) {
        return list.stream().filter(m -> m.category() == c).map(Movement::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** Neto por forma de pago en un rango (lo usa también el dashboard). */
    @Transactional(readOnly = true)
    public Map<PaymentMethod, MethodTotal> totals(Instant from, Instant to) {
        return totals(movements(from, to));
    }

    public Map<PaymentMethod, MethodTotal> totalsOf(List<Movement> list) {
        return totals(list);
    }

    private Map<PaymentMethod, MethodTotal> totals(List<Movement> list) {
        Map<PaymentMethod, MethodTotal> out = new EnumMap<>(PaymentMethod.class);
        for (PaymentMethod m : PaymentMethod.values()) {
            BigDecimal in = BigDecimal.ZERO;
            BigDecimal outflow = BigDecimal.ZERO;
            for (Movement mv : list) {
                if (mv.method() != m) continue;
                if (mv.amount().signum() >= 0) in = in.add(mv.amount());
                else outflow = outflow.add(mv.amount().negate());
            }
            out.put(m, new MethodTotal(m, in, outflow, in.subtract(outflow)));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public List<Movement> movementsBetween(Instant from, Instant to) {
        return movements(from, to);
    }

    private List<Movement> movements(Instant from, Instant to) {
        List<Movement> list = new ArrayList<>();

        // Pago de la habitación al ingresar
        for (Stay s : stays.findByCheckInGreaterThanEqualAndCheckInLessThan(from, to)) {
            if (s.getEntryPaymentMethod() != null && s.getEntryPaidAmount().signum() > 0) {
                addPaid(list, s.getCheckIn(), "Ingreso de habitación", room(s), s.getEntryPaymentMethod(), s.getEntryPaymentMethod2(),
                        s.getEntryPaidAmount(), s.getEntryAmount2(), s.getId(), Category.ROOM, s.getCreatedBy());
            }
        }

        List<Sale> saleList = sales.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(from, to);
        List<StayExtra> extraList = extras.findByCreatedAtGreaterThanEqualAndCreatedAtLessThan(from, to);
        List<StayPayment> payList = payments.findByCreatedAtGreaterThanEqualAndCreatedAtLessThan(from, to);

        Set<Long> ids = new HashSet<>();
        saleList.forEach(x -> { if (x.getStayId() != null) ids.add(x.getStayId()); });
        extraList.forEach(x -> ids.add(x.getStayId()));
        payList.forEach(x -> ids.add(x.getStayId()));
        Map<Long, Stay> byId = stays.findAllById(ids).stream().collect(Collectors.toMap(Stay::getId, Function.identity()));

        // Productos (en habitación o venta suelta)
        for (Sale sale : saleList) {
            if (sale.getPaymentMethod() == null) continue;
            String items = sale.getItems().stream().map(i -> i.getQuantity() + "× " + i.getProductName()).collect(Collectors.joining(", "));
            Stay s = sale.getStayId() == null ? null : byId.get(sale.getStayId());
            addPaid(list, sale.getCreatedAt(), s == null ? "Venta de productos" : "Productos en habitación",
                    s == null ? items : room(s) + " · " + items, sale.getPaymentMethod(), sale.getPaymentMethod2(),
                    sale.getTotal(), sale.getAmount2(), sale.getStayId(), Category.PRODUCT, sale.getCreatedBy());
        }
        // Tiempo extra pagado en el momento
        for (StayExtra e : extraList) {
            if (e.getKind() != StayExtra.Kind.MANUAL || e.getPaymentMethod() == null) continue;
            String concept = e.getName() != null ? "Extra: " + e.getName() : "Tiempo extra +" + e.getMinutes() + " min";
            addPaid(list, e.getCreatedAt(), concept, room(byId.get(e.getStayId())), e.getPaymentMethod(), e.getPaymentMethod2(),
                    e.getAmount(), e.getAmount2(), e.getStayId(), Category.EXTRA, e.getCreatedBy());
        }
        // Cambios de habitación, cobros al salir y devoluciones
        for (StayPayment p : payList) {
            String concept = switch (p.getConcept()) {
                case ROOM_CHANGE -> p.getAmount().signum() >= 0 ? "Cambio de habitación" : "Devolución por cambio de habitación";
                case CHECKOUT -> "Cobro al salir";
                case REFUND -> "Devolución por cancelación";
                case BALANCE -> "Restante de reserva";
            };
            Category cat = switch (p.getConcept()) {
                case ROOM_CHANGE -> Category.ROOM;
                case CHECKOUT -> Category.EXTRA;
                case REFUND -> Category.REFUND;
                case BALANCE -> Category.ROOM;
            };
            addPaid(list, p.getCreatedAt(), concept, room(byId.get(p.getStayId())), p.getPaymentMethod(), p.getPaymentMethod2(),
                    p.getAmount(), p.getAmount2(), p.getStayId(), cat, p.getCreatedBy());
        }
        // Reservas: adelanto al reservar y, si se quitó con devolución, la salida del dinero
        for (Reservation r : reservations.findMoneyBetween(from, to)) {
            if (r.getPaymentMethod() == null || r.getAdvanceAmount().signum() <= 0) continue;
            String detail = "Hab. " + r.getRoom().getNumber() + " · " + r.getCustomerName();
            if (!r.getCreatedAt().isBefore(from) && r.getCreatedAt().isBefore(to)) {
                addPaid(list, r.getCreatedAt(), "Adelanto de reserva", detail, r.getPaymentMethod(), r.getPaymentMethod2(),
                        r.getAdvanceAmount(), r.getAmount2(), r.getStayId(), r.refunded() ? Category.ADVANCE_VOID : Category.ROOM, r.getCreatedBy());
            }
            if (r.refunded() && !r.getCancelledAt().isBefore(from) && r.getCancelledAt().isBefore(to)) {
                list.add(new Movement(r.getCancelledAt(), "Devolución de adelanto", detail, r.getRefundMethod(),
                        r.getAdvanceAmount().negate(), null, Category.ADVANCE_VOID, r.getCancelledBy()));
            }
        }
        // Vuelto entregado por Yape: el efectivo recibido de más queda en caja y sale por Yape.
        for (CashChange c : changes.findByCreatedAtGreaterThanEqualAndCreatedAtLessThan(from, to)) {
            if (c.getChangeMethod() != PaymentMethod.YAPE) continue;
            list.add(new Movement(c.getCreatedAt(), "Vuelto dado por Yape (efectivo recibido)",
                    "Recibido " + c.getReceived() + " por " + c.getCashAmount(), PaymentMethod.CASH, c.getChangeAmount(), c.getStayId(), Category.CHANGE, c.getCreatedBy()));
            list.add(new Movement(c.getCreatedAt(), "Vuelto enviado por Yape", "", PaymentMethod.YAPE, c.getChangeAmount().negate(), c.getStayId(), Category.CHANGE, c.getCreatedBy()));
        }

        list.sort(Comparator.comparing(Movement::at));
        return list;
    }

    /** Agrega un cobro; si se pagó en dos partes, lo separa en dos movimientos (uno por forma de pago). */
    private void addPaid(List<Movement> list, Instant at, String concept, String detail, PaymentMethod m, PaymentMethod m2,
                         BigDecimal amount, BigDecimal amount2, Long stayId, Category cat, Long by) {
        if (m2 != null && amount2 != null && amount2.signum() > 0 && amount.compareTo(amount2) > 0) {
            list.add(new Movement(at, concept, detail, m, amount.subtract(amount2), stayId, cat, by));
            list.add(new Movement(at, concept + " (2ª parte)", detail, m2, amount2, stayId, cat, by));
        } else {
            list.add(new Movement(at, concept, detail, m, amount, stayId, cat, by));
        }
    }

    private String room(Stay s) {
        return s == null ? "" : "Hab. " + s.getRoom().getNumber() + " · " + s.getCustomerName();
    }
}