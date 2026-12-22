import { isHex } from "viem";

const BYTES32_HEX_LENGTH = 66;
const RUNE_TICKER = /^[A-Z]{12,26}$/;

export type FieldError = "required" | "invalidHex" | "invalidTicker";

export interface RegisterValues {
  gpu: string;
  region: string;
  ecdsaKey: string;
  mldsaHash: string;
  mlkemHash: string;
  attestation: string;
  poolName: string;
  runeTicker: string;
  template: string;
}

const hexField = (value: string, length?: number): FieldError | null => {
  if (!value.trim()) return "required";
  return isHex(value.trim(), { strict: true }) && (!length || value.trim().length === length) ? null : "invalidHex";
};

const textField = (value: string): FieldError | null => (value.trim() ? null : "required");

/** Field-level errors for the registration form; an empty object means the form is valid. */
export function validateRegistration(values: RegisterValues): Partial<Record<keyof RegisterValues, FieldError>> {
  const errors: Partial<Record<keyof RegisterValues, FieldError | null>> = {
    gpu: textField(values.gpu),
    region: textField(values.region),
    ecdsaKey: hexField(values.ecdsaKey),
    mldsaHash: hexField(values.mldsaHash, BYTES32_HEX_LENGTH),
    mlkemHash: hexField(values.mlkemHash, BYTES32_HEX_LENGTH),
    attestation: hexField(values.attestation),
    poolName: textField(values.poolName),
    runeTicker: values.runeTicker.trim() ? (RUNE_TICKER.test(values.runeTicker.trim()) ? null : "invalidTicker") : "required",
  };
  return Object.fromEntries(Object.entries(errors).filter(([, error]) => error)) as Partial<Record<keyof RegisterValues, FieldError>>;
}
