import { describe, expect, it } from "vitest";
import { displayStatus } from "./status";
import { summarise, type InstalmentLine } from "./summary";

const line = (
  number: number,
  dueDate: string,
  expectedPaise: number,
  receivedPaise = 0,
): InstalmentLine => ({
  number,
  dueDate,
  expectedPaise,
  receivedPaise,
  penaltyPaise: 0,
});

describe("displayStatus", () => {
  const today = "2026-03-15";

  it("shows Active for a loan on time", () => {
    expect(displayStatus("ACTIVE", summarise([line(1, "2026-04-10", 1000)], today))).toBe("ACTIVE");
  });

  it("shows Overdue when an instalment is late", () => {
    expect(displayStatus("ACTIVE", summarise([line(1, "2026-03-01", 1000)], today))).toBe(
      "OVERDUE",
    );
  });

  it("shows Completed once nothing is left to pay", () => {
    expect(displayStatus("ACTIVE", summarise([line(1, "2026-03-01", 1000, 1000)], today))).toBe(
      "COMPLETED",
    );
  });

  it("shows Restructured for a restructured loan that is on time", () => {
    const onTime = summarise([line(1, "2026-04-10", 1000)], today);
    expect(displayStatus("ACTIVE", onTime, true)).toBe("RESTRUCTURED");
  });

  it("still shows Overdue or Completed for a restructured loan when that is the more important news", () => {
    expect(displayStatus("ACTIVE", summarise([line(1, "2026-03-01", 1000)], today), true)).toBe(
      "OVERDUE",
    );
    expect(
      displayStatus("ACTIVE", summarise([line(1, "2026-03-01", 1000, 1000)], today), true),
    ).toBe("COMPLETED");
  });

  it("keeps stored statuses such as Written off and Closed", () => {
    const summary = summarise([line(1, "2026-03-01", 1000)], today);
    expect(displayStatus("WRITTEN_OFF", summary, true)).toBe("WRITTEN_OFF");
    expect(displayStatus("CLOSED", summary)).toBe("CLOSED");
  });
});
