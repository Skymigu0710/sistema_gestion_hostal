package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.domain.*;
import com.hostaldeluxe.api.repo.ProductRepository;
import com.hostaldeluxe.api.repo.SaleRepository;
import com.hostaldeluxe.api.web.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

@Service
public class SaleService {
    public record ItemReq(@NotNull Long productId, @Min(1) int quantity) {}

    public record CreateSale(@NotEmpty @Valid List<ItemReq> items, @NotNull PaymentMethod paymentMethod, @Valid CashInfo cash,
                             Payments.Split split) {}

    private final SaleRepository sales;
    private final ProductRepository products;
    private final ShiftService shifts;
    private final CashService cashService;

    public SaleService(SaleRepository sales, ProductRepository products, ShiftService shifts, CashService cashService) {
        this.cashService = cashService;
        this.sales = sales;
        this.products = products;
        this.shifts = shifts;
    }

    @Transactional
    public Sale createStandalone(CreateSale req, AppUser user) {
        shifts.scope(user); // valida que el trabajador tenga turno
        Sale built = build(req.items(), user, null, req.paymentMethod());
        Payments.Split split = Payments.check(req.split(), req.paymentMethod(), built.getTotal());
        built.setPaymentMethod2(split == null ? null : split.method());
        built.setAmount2(split == null ? null : split.amount());
        Sale sale = sales.save(built);
        cashService.record(req.cash(), Payments.cashPart(req.paymentMethod(), split, sale.getTotal()), null, sale.getId(), user);
        return sale;
    }

    /** Construye (sin guardar) una venta con sus líneas. Si stayId no es null, queda cargada a esa habitación. */
    Sale build(List<ItemReq> items, AppUser user, Long stayId, PaymentMethod method) {
        Sale sale = new Sale();
        sale.setStayId(stayId);
        sale.setCreatedBy(user.getId());
        sale.setShift(shifts.shiftFor(user));
        sale.setPaymentMethod(method);
        BigDecimal total = BigDecimal.ZERO;
        for (ItemReq it : items) {
            Product p = products.findById(it.productId())
                    .filter(Product::isActive)
                    .orElseThrow(() -> ApiException.badRequest("Producto no disponible: " + it.productId()));
            SaleItem item = new SaleItem();
            item.setSale(sale);
            item.setProductId(p.getId());
            item.setProductName(p.getName());
            item.setQuantity(it.quantity());
            item.setUnitPrice(p.getPrice());
            sale.getItems().add(item);
            total = total.add(p.getPrice().multiply(BigDecimal.valueOf(it.quantity())));
        }
        sale.setTotal(total);
        return sale;
    }

    /** Ventas sueltas (sin habitación), limitadas al turno del trabajador. */
    public List<Sale> listStandalone(AppUser user, LocalDate from, LocalDate to) {
        ShiftService.Window w = shifts.scope(user);
        Instant f;
        Instant t;
        if (w != null) {
            f = w.start();
            t = w.end();
        } else {
            java.time.LocalTime ds = shifts.dayStart();
            LocalDate today = shifts.businessDate(Instant.now(), ds);
            f = shifts.dayStartAt(from != null ? from : today, ds);
            t = shifts.dayStartAt((to != null ? to : today).plusDays(1), ds);
        }
        return sales.findByCreatedAtGreaterThanEqualAndCreatedAtLessThanOrderByCreatedAtDesc(f, t).stream()
                .filter(s -> s.getStayId() == null)
                .filter(s -> w == null || user.getId().equals(s.getCreatedBy())) // trabajador: solo sus ventas
                .toList();
    }
}
