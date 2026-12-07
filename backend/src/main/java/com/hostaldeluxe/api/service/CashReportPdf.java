package com.hostaldeluxe.api.service;

import com.hostaldeluxe.api.config.AppProperties;
import com.hostaldeluxe.api.domain.PaymentMethod;
import com.hostaldeluxe.api.service.CashRegisterService.Register;
import com.lowagie.text.*;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/** Informe PDF del cierre de turno. */
@Service
public class CashReportPdf {
    private static final Color BLUE = new Color(30, 58, 138);
    private static final Color LIGHT = new Color(239, 246, 255);
    private static final Color GRAY = new Color(100, 116, 139);
    private static final Color RED = new Color(220, 38, 38);

    private final ZoneId zone;
    private final DateTimeFormatter dt = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private final DateTimeFormatter hm = DateTimeFormatter.ofPattern("dd/MM HH:mm");
    private final DecimalFormat num = new DecimalFormat("#,##0.00", DecimalFormatSymbols.getInstance(Locale.US));

    private final Font title = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16, BLUE);
    private final Font h2 = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11, BLUE);
    private final Font normal = FontFactory.getFont(FontFactory.HELVETICA, 9);
    private final Font bold = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9);
    private final Font small = FontFactory.getFont(FontFactory.HELVETICA, 8, GRAY);
    private final Font white = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9, Color.WHITE);

    public CashReportPdf(AppProperties props) {
        this.zone = ZoneId.of(props.timezone());
    }

    public byte[] render(Register r) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document doc = new Document(PageSize.A4, 36, 36, 36, 36);
        PdfWriter.getInstance(doc, out);
        doc.open();

        doc.add(new Paragraph("Hostal Deluxe Miraflores", title));
        doc.add(new Paragraph("Cierre de caja · " + r.shiftName(), h2));
        doc.add(new Paragraph("Del " + fmt(r.from(), dt) + " al " + fmt(r.to(), dt)
                + "   ·   " + (r.finished() ? "Turno finalizado" : "Turno en curso (parcial)")
                + "   ·   Generado el " + fmt(r.generatedAt(), dt), small));
        doc.add(spacer());

        // Caja física
        section(doc, "Caja (efectivo físico)");
        PdfPTable caja = table(new float[]{3, 1.4f});
        row(caja, "Caja inicial (" + fmt(r.cuadreFrom(), hm) + ")", money(r.openingCash()), true);
        row(caja, "+ Entradas de efectivo del turno", money(r.ownCashIn()), false);
        row(caja, "- Salidas de efectivo del turno (devoluciones)", money(r.ownCashOut().negate()), false);
        if (r.otherCash().signum() != 0) {
            row(caja, "+ Efectivo de otros turnos (cruce de horario)", money(r.otherCash()), false);
        }
        row(caja, "- Recogido en el turno", money(r.collectedTotal().negate()), false);
        row(caja, (r.finished() ? "Caja final (" : "Caja actual (") + fmt(r.cuadreTo(), hm) + ")", money(r.closingCash()), true);
        doc.add(caja);

        if (!r.pickups().isEmpty()) {
            doc.add(spacer());
            section(doc, "Recojos de caja");
            PdfPTable p = table(new float[]{1.3f, 1.3f, 1.3f, 1.3f, 1.6f, 2.2f});
            header(p, "Hora", "Había", "Recogido", "Se dejó", "Por", "Nota");
            for (var pk : r.pickups()) {
                cell(p, fmt(pk.at(), hm), false);
                cell(p, money(pk.balanceBefore()), false);
                cell(p, money(pk.collected()), true);
                cell(p, money(pk.left()), false);
                cell(p, pk.by(), false);
                cell(p, pk.note() == null ? "" : pk.note(), false);
            }
            doc.add(p);
        }

        // Ingresos
        doc.add(spacer());
        section(doc, "Ingresos del turno");
        PdfPTable ing = table(new float[]{3, 1.4f});
        row(ing, "Habitaciones", money(r.roomRevenue()), false);
        row(ing, "Horas extra", money(r.extraRevenue()), false);
        row(ing, "Productos", money(r.productRevenue()), false);
        row(ing, "Total ingresos", money(r.revenueTotal()), true);
        doc.add(ing);

        doc.add(spacer());
        section(doc, "Ingresos por forma de pago");
        PdfPTable pm = table(new float[]{3, 1.4f});
        for (var a : r.revenueByMethod()) {
            row(pm, label(a.method()), money(a.amount()), false);
        }
        row(pm, "Vuelto dado por Yape", money(r.yapeChange()), false);
        row(pm, "Devoluciones por cancelación", money(r.refunds()), false);
        doc.add(pm);

        // Movimientos
        doc.add(spacer());
        section(doc, "Movimientos");
        PdfPTable mv = table(new float[]{1.2f, 2.4f, 3.0f, 1.4f, 1.1f, 1.3f});
        header(mv, "Hora", "Concepto", "Detalle", "Usuario", "Pago", "Monto");
        for (var m : r.movements()) {
            cell(mv, fmt(m.at(), hm), false);
            cell(mv, m.concept(), false);
            cell(mv, m.detail(), false);
            cell(mv, m.by() == null ? "" : r.userNames().getOrDefault(m.by(), ""), false);
            cell(mv, label(m.method()), false);
            PdfPCell c = new PdfPCell(new Phrase(money(m.amount()), FontFactory.getFont(FontFactory.HELVETICA, 9,
                    m.amount().signum() < 0 ? RED : Color.BLACK)));
            c.setHorizontalAlignment(Element.ALIGN_RIGHT);
            c.setPadding(3);
            c.setBorderColor(new Color(226, 232, 240));
            mv.addCell(c);
        }
        if (r.movements().isEmpty()) {
            PdfPCell c = new PdfPCell(new Phrase("Sin movimientos", small));
            c.setColspan(6);
            c.setPadding(4);
            mv.addCell(c);
        }
        doc.add(mv);

        doc.add(spacer());
        doc.add(new Paragraph("Firma del responsable: ______________________________", normal));
        doc.close();
        return out.toByteArray();
    }

    private void section(Document doc, String text) {
        Paragraph p = new Paragraph(text, h2);
        p.setSpacingAfter(4);
        doc.add(p);
    }

    private Paragraph spacer() {
        Paragraph p = new Paragraph(" ", small);
        p.setSpacingAfter(2);
        return p;
    }

    private PdfPTable table(float[] widths) {
        PdfPTable t = new PdfPTable(widths);
        t.setWidthPercentage(100);
        return t;
    }

    private void header(PdfPTable t, String... cols) {
        for (String c : cols) {
            PdfPCell cell = new PdfPCell(new Phrase(c, white));
            cell.setBackgroundColor(BLUE);
            cell.setPadding(4);
            t.addCell(cell);
        }
    }

    private void row(PdfPTable t, String label, String value, boolean strong) {
        PdfPCell a = new PdfPCell(new Phrase(label, strong ? bold : normal));
        PdfPCell b = new PdfPCell(new Phrase(value, strong ? bold : normal));
        b.setHorizontalAlignment(Element.ALIGN_RIGHT);
        for (PdfPCell c : new PdfPCell[]{a, b}) {
            c.setPadding(4);
            c.setBorderColor(new Color(226, 232, 240));
            if (strong) c.setBackgroundColor(LIGHT);
            t.addCell(c);
        }
    }

    private void cell(PdfPTable t, String text, boolean strong) {
        PdfPCell c = new PdfPCell(new Phrase(text == null ? "" : text, strong ? bold : normal));
        c.setPadding(3);
        c.setBorderColor(new Color(226, 232, 240));
        t.addCell(c);
    }

    private String money(BigDecimal v) {
        return (v.signum() < 0 ? "- S/ " : "S/ ") + num.format(v.abs());
    }

    private String fmt(Instant t, DateTimeFormatter f) {
        return t.atZone(zone).format(f);
    }

    private String label(PaymentMethod m) {
        return switch (m) {
            case CASH -> "Efectivo";
            case YAPE -> "Yape";
            case CARD -> "Tarjeta";
        };
    }
}