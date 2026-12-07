package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.*;
import com.hostaldeluxe.api.repo.*;
import com.hostaldeluxe.api.web.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class StayService {
    public record CreateStay(
            @NotNull Long roomId,
            @Pattern(regexp = "\\d{8}", message = "El DNI debe tener 8 dígitos") String dni,
            @NotBlank String customerName,
            Long rateId,
            @Valid CustomRate custom,
            @NotNull PaymentMethod entryPaymentMethod,
            @Valid CashInfo cash,
            Long promotionId,
            Instant checkIn,
            String notes,
            boolean ignoreBlacklist) {}

    /** Tarifa a medida: modalidad, monto y (si es por horas) horas. */
    public record CustomRate(@NotNull RoomType.BillingMode mode, @NotNull @jakarta.validation.constraints.DecimalMin("0.00") BigDecimal price,
                             Integer hours) {}

    public record ItemCharge(@NotNull Long productId, @Min(1) int quantity, @NotNull PaymentMethod paymentMethod) {}

    public record ExtraCharge(@Min(1) int minutes, BigDecimal amount, @NotNull PaymentMethod paymentMethod) {}

    public record Charges(@Valid List<ItemCharge> items, @Valid List<ExtraCharge> extras, @Valid CashInfo cash) {}

    /** paymentMethod es obligatorio solo si queda un monto por cobrar. */
    /** refundMethod es obligatorio si el cliente ya había pagado algo. */
    public record Cancel(@NotBlank @jakarta.validation.constraints.Size(max = 300) String reason, PaymentMethod refundMethod) {}

    /** rateId = tarifa de la nueva habitación; si es null se mantiene la tarifa actual. */
    /** paymentMethod es obligatorio si el cambio deja un monto por cobrar o por devolver. */
    public record ChangeRoom(@NotNull Long roomId, Long rateId, PaymentMethod paymentMethod, @Valid CashInfo cash) {}

    /** Tiempo máximo, desde el ingreso, para cambiar de habitación. */
    public static final Duration CHANGE_ROOM_WINDOW = Duration.ofMinutes(10);

    public record Checkout(PaymentMethod paymentMethod, Instant checkOut, BigDecimal extraAmount, @Valid CashInfo cash) {}

    public record Quote(Instant expectedCheckOut, Instant at, long overMinutes, BigDecimal suggestedExtra,
                        BigDecimal currentTotal, BigDecimal totalIfCheckout) {}

    /** users = nombre de quien registró cada cargo o pago. */
    public record StayView(Stay stay, List<Sale> sales, List<StayExtra> extras, List<StayPayment> payments,
                           Map<Long, String> users) {}

    private final StayRepository stays;
    private final RoomRepository rooms;
    private final PromotionRepository promotions;
    private final BlacklistRepository blacklist;
    private final CustomerRepository customers;
    private final SaleRepository sales;
    private final StayExtraRepository extras;
    private final StayPaymentRepository payments;
    private final CashService cashService;
    private final UserRepository users;
    private final SaleService saleService;
    private final PricingService pricing;
    private final ShiftService shifts;

    public StayService(StayRepository stays, RoomRepository rooms, PromotionRepository promotions,
                       BlacklistRepository blacklist, CustomerRepository customers, SaleRepository sales,
                       StayExtraRepository extras, StayPaymentRepository payments, CashService cashService, UserRepository users, SaleService saleService, PricingService pricing, ShiftService shifts) {
        this.stays = stays;
        this.rooms = rooms;
        this.promotions = promotions;
        this.blacklist = blacklist;
        this.customers = customers;
        this.sales = sales;
        this.extras = extras;
        this.payments = payments;
        this.cashService = cashService;
        this.users = users;
        this.saleService = saleService;
        this.pricing = pricing;
        this.shifts = shifts;
    }

    // ---------- consultas ----------

    public List<Stay> list(AppUser user, Boolean activeOnly, LocalDate from, LocalDate to) {
        return withNames(listRaw(user, activeOnly, from, to), Map.of());
    }

    private List<Stay> listRaw(AppUser user, Boolean activeOnly, LocalDate from, LocalDate to) {
        ShiftService.Window w = shifts.scope(user);
        if (Boolean.TRUE.equals(activeOnly)) {
            return stays.findByStatusOrderByCheckInDesc(Stay.Status.ACTIVE);
        }
        if (w != null) {
            // Trabajador: las habitaciones en curso (para cobrarlas) y solo sus propios registros de su turno
            return stays.findVisible(w.start(), w.end()).stream()
                    .filter(s -> s.getStatus() == Stay.Status.ACTIVE || isMine(s, user))
                    .toList();
        }
        java.time.LocalTime ds = shifts.dayStart();
        LocalDate today = shifts.businessDate(Instant.now(), ds);
        Instant f = shifts.dayStartAt(from != null ? from : today, ds);
        Instant t = shifts.dayStartAt((to != null ? to : today).plusDays(1), ds);
        return stays.findInRange(f, t);
    }

    public StayView view(Long id, AppUser user) {
        Stay s = visible(id, user);
        List<Sale> saleList = sales.findByStayId(s.getId());
        List<StayExtra> extraList = extras.findByStayIdOrderById(s.getId());
        List<StayPayment> payList = payments.findByStayIdOrderById(s.getId());
        Set<Long> ids = new HashSet<>();
        Collections.addAll(ids, s.getCreatedBy(), s.getClosedBy(), s.getCancelledBy());
        saleList.forEach(x -> ids.add(x.getCreatedBy()));
        extraList.forEach(x -> ids.add(x.getCreatedBy()));
        payList.forEach(x -> ids.add(x.getCreatedBy()));
        ids.remove(null);
        Map<Long, String> names = users.findAllById(ids).stream().collect(Collectors.toMap(AppUser::getId, AppUser::getName));
        withNames(List.of(s), names);
        return new StayView(s, saleList, extraList, payList, names);
    }

    public Quote quote(Long id, Instant at, AppUser user) {
        Stay s = visible(id, user);
        Instant when = at != null ? at : Instant.now();
        long over = overMinutes(s, when);
        BigDecimal extra = pricing.extraFor(over);
        return new Quote(s.getExpectedCheckOut(), when, over, extra, s.currentTotal(), s.currentTotal().add(extra));
    }

    // ---------- operaciones ----------

    @Transactional
    public Stay create(CreateStay req, AppUser user) {
        shifts.scope(user);
        Room room = rooms.findById(req.roomId()).filter(Room::isActive)
                .orElseThrow(() -> ApiException.notFound("Habitación no encontrada"));
        if (room.getStatus() != Room.Status.AVAILABLE) {
            throw ApiException.conflict("La habitación no está disponible");
        }
        if (!req.ignoreBlacklist() && !blacklist.findByDniAndActiveTrue(req.dni()).isEmpty()) {
            throw ApiException.conflict("El cliente está en la lista negra");
        }
        RoomType type = room.getRoomType();
        if ((req.rateId() == null) == (req.custom() == null)) {
            throw ApiException.badRequest("Elige una tarifa o define una personalizada");
        }
        RoomType.BillingMode mode;
        BigDecimal base;
        Integer hoursIncluded = null;
        java.time.LocalTime nightTime = null;
        String rateName;
        boolean special = req.custom() != null;
        if (special) {
            CustomRate c = req.custom();
            mode = c.mode();
            base = c.price();
            if (mode == RoomType.BillingMode.HOURLY) {
                if (c.hours() == null || c.hours() < 1) {
                    throw ApiException.badRequest("Indica las horas de la tarifa personalizada");
                }
                hoursIncluded = c.hours();
                rateName = "Personalizada · " + c.hours() + (c.hours() == 1 ? " hora" : " horas");
            } else {
                // La noche sale a la hora fija de la tarifa por noche del tipo (12:00 si no tiene).
                nightTime = type.getRates().stream()
                        .filter(r -> r.getMode() == RoomType.BillingMode.NIGHT && r.getCheckoutTime() != null)
                        .map(RoomRate::getCheckoutTime).findFirst().orElse(java.time.LocalTime.NOON);
                rateName = "Personalizada · Noche";
            }
        } else {
            RoomRate rate = type.getRates().stream()
                    .filter(r -> r.getId().equals(req.rateId()) && r.isActive())
                    .findFirst()
                    .orElseThrow(() -> ApiException.badRequest("La tarifa no existe para esta habitación"));
            mode = rate.getMode();
            base = rate.getPrice();
            hoursIncluded = rate.getHours();
            nightTime = rate.getCheckoutTime();
            rateName = rate.label();
        }
        boolean night = mode == RoomType.BillingMode.NIGHT;

        Instant checkIn = req.checkIn() != null ? req.checkIn() : Instant.now();
        Instant expected = night
                ? nextCheckout(checkIn, nightTime, shifts.zone())
                : checkIn.plus(Duration.ofHours(hoursIncluded));

        Stay stay = new Stay();
        stay.setRoom(room);
        stay.setBillingMode(mode);
        stay.setRateName(rateName);
        stay.setSpecial(special);
        stay.setEntryPaymentMethod(req.entryPaymentMethod());
        stay.setDni(req.dni());
        stay.setCustomerName(req.customerName().trim());
        stay.setCheckIn(checkIn);
        stay.setExpectedCheckOut(expected);
        stay.setBaseAmount(base.setScale(2, RoundingMode.HALF_UP));
        stay.setNotes(req.notes());
        stay.setShift(shifts.shiftFor(user));
        stay.setCreatedBy(user.getId());
        applyPromotion(stay, req.promotionId(), type);
        stay.setTotalAmount(stay.currentTotal());
        stay.setPaidAmount(stay.getBaseAmount().subtract(stay.getDiscountAmount()));
        stay.setEntryPaidAmount(stay.getPaidAmount());

        room.setStatus(Room.Status.OCCUPIED);
        rooms.save(room);
        upsertCustomer(req.dni(), stay.getCustomerName());
        Stay saved = stays.save(stay);
        BigDecimal cashPaid = req.entryPaymentMethod() == PaymentMethod.CASH ? saved.getEntryPaidAmount() : BigDecimal.ZERO;
        cashService.record(req.cash(), cashPaid, saved.getId(), null, user);
        return saved;
    }

    /**
     * Guarda cargos hechos durante la estadía (productos y tiempo extra). Cada uno se paga en el momento
     * con su propia forma de pago, por lo que no quedan pendientes al salir.
     */
    @Transactional
    public Stay addCharges(Long id, Charges req, AppUser user) {
        Stay s = active(id, user);
        List<ItemCharge> items = req.items() == null ? List.of() : req.items();
        List<ExtraCharge> extraList = req.extras() == null ? List.of() : req.extras();
        if (items.isEmpty() && extraList.isEmpty()) {
            throw ApiException.badRequest("No hay cargos para guardar");
        }
        BigDecimal cashTotal = BigDecimal.ZERO; // total cobrado en efectivo en esta operación (para el vuelto)
        for (ItemCharge it : items) {
            Sale sale = saleService.build(List.of(new SaleService.ItemReq(it.productId(), it.quantity())),
                    user, s.getId(), it.paymentMethod());
            sales.save(sale);
            s.setProductsAmount(s.getProductsAmount().add(sale.getTotal()));
            s.setPaidAmount(s.getPaidAmount().add(sale.getTotal()));
            if (it.paymentMethod() == PaymentMethod.CASH) cashTotal = cashTotal.add(sale.getTotal());
        }
        for (ExtraCharge ex : extraList) {
            BigDecimal amount = ex.amount() != null ? ex.amount() : pricing.extraFor(ex.minutes());
            if (amount.signum() < 0) {
                throw ApiException.badRequest("Monto inválido");
            }
            s.setExtraAmount(s.getExtraAmount().add(amount));
            s.setExpectedCheckOut(s.getExpectedCheckOut().plus(Duration.ofMinutes(ex.minutes())));
            s.setPaidAmount(s.getPaidAmount().add(amount));
            saveExtra(s.getId(), StayExtra.Kind.MANUAL, ex.minutes(), amount, ex.paymentMethod(), user);
            if (ex.paymentMethod() == PaymentMethod.CASH) cashTotal = cashTotal.add(amount);
        }
        s.setTotalAmount(s.currentTotal());
        cashService.record(req.cash(), cashTotal, s.getId(), null, user);
        return stays.save(s);
    }
    /** Quita una ampliación de tiempo hecha por error: devuelve el monto y recorta la salida prevista. */
    @Transactional
    public Stay removeExtraTime(Long id, Long extraId, AppUser user) {
        Stay s = active(id, user);
        StayExtra e = extras.findById(extraId)
                .filter(x -> x.getStayId().equals(s.getId()) && x.getKind() == StayExtra.Kind.MANUAL)
                .orElseThrow(() -> ApiException.notFound("Tiempo extra no encontrado"));
        s.setExtraAmount(s.getExtraAmount().subtract(e.getAmount()).max(BigDecimal.ZERO));
        if (e.getPaymentMethod() != null) {
            s.setPaidAmount(s.getPaidAmount().subtract(e.getAmount()).max(BigDecimal.ZERO));
        }
        s.setExpectedCheckOut(s.getExpectedCheckOut().minus(Duration.ofMinutes(e.getMinutes())));
        s.setTotalAmount(s.currentTotal());
        extras.delete(e);
        return stays.save(s);
    }

    /** Quita un producto cargado a la habitación. */
    @Transactional
    public Stay removeItem(Long id, Long itemId, AppUser user) {
        Stay s = active(id, user);
        for (Sale sale : sales.findByStayId(s.getId())) {
            SaleItem item = sale.getItems().stream().filter(i -> i.getId().equals(itemId)).findFirst().orElse(null);
            if (item == null) {
                continue;
            }
            BigDecimal line = item.getUnitPrice().multiply(BigDecimal.valueOf(item.getQuantity()));
            sale.getItems().remove(item);
            if (sale.getItems().isEmpty()) {
                sales.delete(sale);
            } else {
                sale.setTotal(sale.getTotal().subtract(line));
                sales.save(sale);
            }
            s.setProductsAmount(s.getProductsAmount().subtract(line).max(BigDecimal.ZERO));
            if (sale.getPaymentMethod() != null) {
                s.setPaidAmount(s.getPaidAmount().subtract(line).max(BigDecimal.ZERO));
            }
            s.setTotalAmount(s.currentTotal());
            return stays.save(s);
        }
        throw ApiException.notFound("Producto no encontrado en esta habitación");
    }

    /** Completa los nombres de quien registró, cobró la salida y canceló. */
    private List<Stay> withNames(List<Stay> list, Map<Long, String> known) {
        Map<Long, String> names = new HashMap<>(known);
        Set<Long> missing = new HashSet<>();
        for (Stay s : list) {
            for (Long id : new Long[]{s.getCreatedBy(), s.getClosedBy(), s.getCancelledBy()}) {
                if (id != null && !names.containsKey(id)) missing.add(id);
            }
        }
        users.findAllById(missing).forEach(u -> names.put(u.getId(), u.getName()));
        for (Stay s : list) {
            s.setCreatedByName(s.getCreatedBy() == null ? null : names.get(s.getCreatedBy()));
            s.setClosedByName(s.getClosedBy() == null ? null : names.get(s.getClosedBy()));
            s.setCancelledByName(s.getCancelledBy() == null ? null : names.get(s.getCancelledBy()));
        }
        return list;
    }

    /** Registrado, cerrado o cancelado por este usuario. */
    private static boolean isMine(Stay s, AppUser user) {
        Long id = user.getId();
        return id.equals(s.getCreatedBy()) || id.equals(s.getClosedBy()) || id.equals(s.getCancelledBy());
    }

    private void savePayment(Long stayId, StayPayment.Concept concept, PaymentMethod method, BigDecimal amount, AppUser user) {
        StayPayment p = new StayPayment();
        p.setStayId(stayId);
        p.setConcept(concept);
        p.setPaymentMethod(method);
        p.setAmount(amount);
        p.setCreatedBy(user.getId());
        payments.save(p);
    }

    private void saveExtra(Long stayId, StayExtra.Kind kind, int minutes, BigDecimal amount,
                           PaymentMethod method, AppUser user) {
        StayExtra e = new StayExtra();
        e.setStayId(stayId);
        e.setKind(kind);
        e.setMinutes(minutes);
        e.setAmount(amount);
        e.setPaymentMethod(method);
        e.setCreatedBy(user.getId());
        extras.save(e);
    }
    /** Cancela una estadía en curso. No cuenta como ingreso. La habitación pasa a limpieza. */
    @Transactional
    public Stay cancel(Long id, Cancel req, AppUser user) {
        Stay s = active(id, user);
        s.setStatus(Stay.Status.CANCELLED);
        s.setCancelReason(req.reason().trim());
        s.setCancelledAt(Instant.now());
        s.setCancelledBy(user.getId());
        if (s.getPaidAmount().signum() > 0) {
            if (req.refundMethod() == null) {
                throw ApiException.badRequest("Indica con qué se devuelve el dinero al cliente");
            }
            savePayment(s.getId(), StayPayment.Concept.REFUND, req.refundMethod(), s.getPaidAmount().negate(), user);
            s.setPaidAmount(BigDecimal.ZERO);
        }
        Room room = s.getRoom();
        room.setStatus(Room.Status.CLEANING);
        rooms.save(room);
        return stays.save(s);
    }

    /** Cambia a otra habitación libre. Solo durante los primeros 10 minutos desde el ingreso. */
    @Transactional
    public Stay changeRoom(Long id, ChangeRoom req, AppUser user) {
        Stay s = active(id, user);
        if (Instant.now().isAfter(s.getCheckIn().plus(CHANGE_ROOM_WINDOW))) {
            throw ApiException.conflict("Ya pasaron más de 10 minutos desde el ingreso: no se puede cambiar de habitación");
        }
        Room target = rooms.findById(req.roomId()).filter(Room::isActive)
                .orElseThrow(() -> ApiException.notFound("Habitación no encontrada"));
        Room old = s.getRoom();
        if (target.getId().equals(old.getId())) {
            throw ApiException.badRequest("Elige una habitación distinta");
        }
        if (target.getStatus() != Room.Status.AVAILABLE) {
            throw ApiException.conflict("La habitación elegida no está disponible");
        }
        RoomType newType = target.getRoomType();
        Promotion promo = promotionOf(s);
        // Con promoción, solo se puede pasar a habitaciones que la promoción cubre.
        if (promo != null && promo.getRoomTypeId() != null && !promo.getRoomTypeId().equals(newType.getId())) {
            throw ApiException.conflict("La promoción \"" + promo.getName() + "\" no aplica a esa habitación");
        }

        if (req.rateId() != null) {
            RoomRate rate = newType.getRates().stream()
                    .filter(r -> r.getId().equals(req.rateId()) && r.isActive())
                    .findFirst()
                    .orElseThrow(() -> ApiException.badRequest("La tarifa no existe para la nueva habitación"));
            boolean night = rate.getMode() == RoomType.BillingMode.NIGHT;
            // Las ampliaciones manuales ya registradas se conservan sobre la nueva salida prevista.
            long manualMinutes = extras.findByStayIdOrderById(s.getId()).stream()
                    .filter(x -> x.getKind() == StayExtra.Kind.MANUAL).mapToLong(StayExtra::getMinutes).sum();
            Instant baseExpected = night
                    ? nextCheckout(s.getCheckIn(), rate.getCheckoutTime(), shifts.zone())
                    : s.getCheckIn().plus(Duration.ofHours(rate.getHours()));
            s.setBaseAmount(rate.getPrice().setScale(2, RoundingMode.HALF_UP));
            s.setBillingMode(rate.getMode());
            s.setRateName(rate.label());
            s.setSpecial(false);
            s.setExpectedCheckOut(baseExpected.plus(Duration.ofMinutes(manualMinutes)));
        }
        if (promo != null) {
            s.setDiscountAmount(discountFor(promo, s.getBaseAmount()));
        }
        s.setTotalAmount(s.currentTotal());

        // La diferencia se cobra (o se devuelve) en este momento, con la forma de pago elegida.
        BigDecimal diff = s.currentTotal().subtract(s.getPaidAmount());
        if (diff.signum() != 0) {
            if (req.paymentMethod() == null) {
                throw ApiException.badRequest(diff.signum() > 0
                        ? "Elige la forma de pago del monto restante"
                        : "Elige la forma de pago de la devolución");
            }
            savePayment(s.getId(), StayPayment.Concept.ROOM_CHANGE, req.paymentMethod(), diff, user);
            s.setPaidAmount(s.getPaidAmount().add(diff));
            if (diff.signum() > 0 && req.paymentMethod() == PaymentMethod.CASH) {
                cashService.record(req.cash(), diff, s.getId(), null, user);
            }
        }

        old.setStatus(Room.Status.CLEANING);
        target.setStatus(Room.Status.OCCUPIED);
        rooms.save(old);
        rooms.save(target);
        s.setPreviousRoom(old.getNumber());
        s.setRoom(target);        return stays.save(s);
    }
    @Transactional
    public Stay checkout(Long id, Checkout req, AppUser user) {
        Stay s = active(id, user);
        Instant out = req.checkOut() != null ? req.checkOut() : Instant.now();
        if (out.isBefore(s.getCheckIn())) {
            throw ApiException.badRequest("La salida no puede ser anterior al ingreso");
        }
        BigDecimal overtime = req.extraAmount() != null
                ? req.extraAmount()
                : pricing.extraFor(overMinutes(s, out));
        if (overtime.signum() < 0) {
            throw ApiException.badRequest("Monto extra inválido");
        }
        long overMin = overMinutes(s, out);
        s.setExtraAmount(s.getExtraAmount().add(overtime));
        if (overtime.signum() > 0) {
            saveExtra(s.getId(), StayExtra.Kind.OVERTIME, (int) overMin, overtime, req.paymentMethod(), user);
        }
        boolean somethingDue = s.amountDue().signum() > 0;
        if (somethingDue && req.paymentMethod() == null) {
            throw ApiException.badRequest("Selecciona la forma de pago del monto pendiente");
        }
        PaymentMethod method = somethingDue ? req.paymentMethod() : null;
        if (somethingDue) {
            BigDecimal due = s.amountDue();
            savePayment(s.getId(), StayPayment.Concept.CHECKOUT, method, due, user);
            if (method == PaymentMethod.CASH) {
                cashService.record(req.cash(), due, s.getId(), null, user);
            }
        }
        s.setCheckOut(out);
        s.setStatus(Stay.Status.CLOSED);
        s.setPaymentMethod(method);
        s.setClosedBy(user.getId());
        s.setPaidAmount(s.currentTotal());
        s.setTotalAmount(s.currentTotal());

        Room room = s.getRoom();
        room.setStatus(Room.Status.CLEANING);
        rooms.save(room);
        return stays.save(s);
    }

    // ---------- helpers ----------

    /** Próxima ocurrencia de la hora de salida fija después del ingreso (p. ej. 12:00). */
    static Instant nextCheckout(Instant checkIn, java.time.LocalTime at, java.time.ZoneId zone) {
        java.time.ZonedDateTime local = checkIn.atZone(zone);
        java.time.ZonedDateTime candidate = local.with(at);
        if (!candidate.isAfter(local)) {
            candidate = local.plusDays(1).with(at);
        }
        return candidate.toInstant();
    }

    private long overMinutes(Stay s, Instant when) {
        if (!when.isAfter(s.getExpectedCheckOut())) {
            return 0;
        }
        return Duration.between(s.getExpectedCheckOut(), when).toMinutes();
    }

    private void applyPromotion(Stay stay, Long promotionId, RoomType type) {
        if (promotionId == null) {
            return;
        }
        Promotion p = promotions.findById(promotionId).filter(Promotion::isActive)
                .orElseThrow(() -> ApiException.badRequest("Promoción no válida"));
        LocalDate today = LocalDate.now(shifts.zone());
        boolean inDates = (p.getValidFrom() == null || !today.isBefore(p.getValidFrom()))
                && (p.getValidTo() == null || !today.isAfter(p.getValidTo()));
        boolean forType = p.getRoomTypeId() == null || p.getRoomTypeId().equals(type.getId());
        if (!inDates || !forType) {
            throw ApiException.badRequest("La promoción no aplica a esta habitación o fecha");
        }
        stay.setDiscountAmount(discountFor(p, stay.getBaseAmount()));
        stay.setPromotionName(p.getName());
        stay.setPromotionId(p.getId());
    }

    /** Descuento de una promoción sobre un monto (porcentaje o monto fijo, sin pasar del monto). */
    static BigDecimal discountFor(Promotion p, BigDecimal base) {
        BigDecimal discount = p.getDiscountType() == Promotion.DiscountType.PERCENT
                ? base.multiply(p.getDiscountValue()).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP)
                : p.getDiscountValue();
        return discount.min(base);
    }

    /** Promoción aplicada a la estadía (por id; en estadías antiguas, por nombre). */
    private Promotion promotionOf(Stay s) {
        if (s.getPromotionId() != null) {
            return promotions.findById(s.getPromotionId()).orElse(null);
        }
        if (s.getPromotionName() != null) {
            return promotions.findAllByOrderByName().stream()
                    .filter(p -> p.getName().equals(s.getPromotionName())).findFirst().orElse(null);
        }
        return null;
    }

    private void upsertCustomer(String dni, String name) {
        if (customers.findByDni(dni).isEmpty()) {
            Customer c = new Customer();
            c.setDni(dni);
            c.setFullName(name);
            customers.save(c);
        }
    }

    private Stay active(Long id, AppUser user) {
        Stay s = visible(id, user);
        if (s.getStatus() != Stay.Status.ACTIVE) {
            throw ApiException.conflict("La estadía ya fue cerrada");
        }
        return s;
    }

    /** Un trabajador solo accede a estadías activas o de su turno actual. */
    private Stay visible(Long id, AppUser user) {
        Stay s = stays.findById(id).orElseThrow(() -> ApiException.notFound("Estadía no encontrada"));
        ShiftService.Window w = shifts.scope(user);
        if (w != null && s.getStatus() != Stay.Status.ACTIVE
                && (!isMine(s, user) || (!w.contains(s.getCheckIn()) && !w.contains(s.getCheckOut()) && !w.contains(s.getCancelledAt())))) {
            throw ApiException.forbidden("Este registro pertenece a otro turno");
        }
        return s;
    }
}
