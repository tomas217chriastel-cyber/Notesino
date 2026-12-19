package com.notesino.app;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;

/**
 * The home-screen calculator's arithmetic: + − × ÷ %, brackets and decimals, with exact decimals
 * (0.1 + 0.2 = 0.3). It follows the web calculator (js/06-calculator.js): "200+10%" is 220,
 * "2(3+4)" multiplies, open brackets close themselves at the end, results keep 12 significant digits.
 * No Android classes here, so it can be tested on any computer.
 */
public final class CalcEngine {

    /** A calculation that has no answer; code is "div0", "syntax" or "empty". */
    public static final class CalcError extends Exception {
        public final String code;
        CalcError(String code) { super(code); this.code = code; }
    }

    private static final MathContext WORK = new MathContext(34, RoundingMode.HALF_EVEN);
    private static final MathContext SHOW = new MathContext(12, RoundingMode.HALF_EVEN);
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final String src;
    private int p;

    private CalcEngine(String src) { this.src = src; }

    /** Works out an expression written with + - * / % ( ) . (× ÷ − are accepted too). */
    public static BigDecimal evaluate(String expr) throws CalcError {
        String s = expr == null ? "" : expr.replace('×', '*').replace('÷', '/').replace('−', '-').replace(',', '.').replace(" ", "");
        if (s.isEmpty()) throw new CalcError("empty");
        int open = 0;
        for (int i = 0; i < s.length(); i++) { char c = s.charAt(i); if (c == '(') open++; else if (c == ')') open--; if (open < 0) throw new CalcError("syntax"); }
        StringBuilder b = new StringBuilder(s);
        while (open-- > 0) b.append(')');
        CalcEngine e = new CalcEngine(b.toString());
        BigDecimal v = e.expr();
        if (e.p < e.src.length()) throw new CalcError("syntax");
        return snap(v);
    }

    /** 12 significant digits for anything that is not a plain whole number. */
    static BigDecimal snap(BigDecimal v) {
        BigDecimal t = v.stripTrailingZeros();
        if (t.scale() <= 0 && t.precision() <= 16) return t.setScale(0);
        return v.round(SHOW).stripTrailingZeros();
    }

    /** How a number is shown: no trailing zeros, e-notation for very large or very small numbers, an optional decimal comma. */
    public static String format(BigDecimal v, boolean comma) {
        if (v == null || v.signum() == 0) return "0";
        BigDecimal a = v.abs();
        String s;
        if (a.compareTo(new BigDecimal("1e15")) >= 0 || a.compareTo(new BigDecimal("1e-6")) < 0) {
            BigDecimal r = v.round(SHOW).stripTrailingZeros();
            int exp = r.precision() - r.scale() - 1;
            BigDecimal mant = r.movePointLeft(exp).stripTrailingZeros();
            s = mant.toPlainString() + "e" + exp;
        } else {
            s = snap(v).toPlainString();
        }
        return comma ? s.replace('.', ',') : s;
    }

    private boolean at(char c) { return p < src.length() && src.charAt(p) == c; }
    private boolean startsPrimary() { if (p >= src.length()) return false; char c = src.charAt(p); return c == '(' || c == '.' || (c >= '0' && c <= '9'); }

    private static final class Term { BigDecimal v; boolean pct; Term(BigDecimal v, boolean pct) { this.v = v; this.pct = pct; } }

    private BigDecimal expr() throws CalcError {
        BigDecimal left = term().v;
        while (at('+') || at('-')) {
            boolean minus = src.charAt(p++) == '-';
            Term r = term();
            /* 200 + 10% means 200 + 10% of 200 */
            if (r.pct) left = left.multiply(BigDecimal.ONE.add(minus ? r.v.negate() : r.v), WORK);
            else left = minus ? left.subtract(r.v, WORK) : left.add(r.v, WORK);
        }
        return left;
    }

    private Term term() throws CalcError {
        Term f = unary();
        BigDecimal v = f.v;
        boolean pct = f.pct;
        int count = 1;
        for (;;) {
            if (at('*')) { p++; v = v.multiply(unary().v, WORK); count++; }
            else if (at('/')) { p++; BigDecimal d = unary().v; if (d.signum() == 0) throw new CalcError("div0"); v = v.divide(d, WORK); count++; }
            else if (startsPrimary()) { v = v.multiply(unary().v, WORK); count++; } /* 2(3+4) */
            else break;
        }
        return new Term(v, pct && count == 1);
    }

    private Term unary() throws CalcError {
        if (at('-')) { p++; Term u = unary(); return new Term(u.v.negate(), u.pct); }
        if (at('+')) { p++; return unary(); }
        BigDecimal v = primary();
        boolean pct = false;
        while (at('%')) { p++; v = v.divide(HUNDRED, WORK); pct = true; }
        return new Term(v, pct);
    }

    private BigDecimal primary() throws CalcError {
        if (at('(')) {
            p++;
            BigDecimal v = expr();
            if (!at(')')) throw new CalcError("syntax");
            p++;
            return v;
        }
        int start = p;
        boolean dot = false;
        while (p < src.length()) {
            char c = src.charAt(p);
            if (c >= '0' && c <= '9') p++;
            else if (c == '.' && !dot) { dot = true; p++; }
            else break;
        }
        if (p < src.length() && src.charAt(p) == '.') throw new CalcError("syntax"); /* 1.2.3 */
        String num = src.substring(start, p);
        if (num.isEmpty() || num.equals(".")) throw new CalcError("syntax");
        return new BigDecimal(num.startsWith(".") ? "0" + num : num);
    }
}
