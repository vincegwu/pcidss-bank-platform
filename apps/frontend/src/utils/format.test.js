import { formatDateFromEpoch, parseAmount, toEpochMillis } from "./format";

test.each([
  ["100", "100"],
  ["100.5", "100.5"],
  ["0.01", "0.01"],
  [" 25.00 ", "25.00"],
])("parseAmount accepts %p", (input, expected) => {
  expect(parseAmount(input)).toBe(expected);
});

test.each(["", "0", "0.00", "-5", "1.234", "abc", "1e3", null, undefined])(
  "parseAmount rejects %p",
  (input) => {
    expect(parseAmount(input)).toBeNull();
  }
);

test("toEpochMillis handles empty and invalid input", () => {
  expect(toEpochMillis("")).toBeNull();
  expect(toEpochMillis("not a date")).toBeNull();
  expect(toEpochMillis("2024-01-31T10:00")).toBe(new Date("2024-01-31T10:00").getTime());
});

test("formatDateFromEpoch tolerates missing values", () => {
  expect(formatDateFromEpoch(undefined)).toBe("");
  expect(formatDateFromEpoch("")).toBe("");
  expect(formatDateFromEpoch(0)).not.toBe("");
});
