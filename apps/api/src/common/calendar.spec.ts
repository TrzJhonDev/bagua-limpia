import { isRealCalendarDay } from "./calendar";

describe("isRealCalendarDay", () => {
  it("acepta días que existen y rechaza los que Date corregiría en silencio", () => {
    expect(isRealCalendarDay("2026-02-28")).toBe(true);
    expect(isRealCalendarDay("2028-02-29")).toBe(true); // bisiesto
    expect(isRealCalendarDay("2026-02-29")).toBe(false);
    expect(isRealCalendarDay("2026-02-31")).toBe(false);
    expect(isRealCalendarDay("2026-04-31")).toBe(false);
    expect(isRealCalendarDay("2026-13-01")).toBe(false);
    expect(isRealCalendarDay("2026-00-10")).toBe(false);
    expect(isRealCalendarDay("26-1-1")).toBe(false);
  });
});
