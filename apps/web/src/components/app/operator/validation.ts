import { isHex, size, stringToHex, type Hex } from "viem";

/** Limits of OperatorRegistry and PoolFactory, in bytes. */
export const MAX_GPU_BYTES = 128;
export const MAX_REGION_BYTES = 64;
const MAX_POOL_NAME_BYTES = 64;
const HASH_BYTES = 32;
/** Uncompressed secp256k1 key, which starts with 04. */
const ECDSA_KEY = /^0x04[\da-f]{128}$/i;
const RUNE_TICKER = /^[A-Z]{12,26}$/;

export type FieldError = "required" | "invalidHex" | "invalidTicker" | "tooLong" | "tickerTaken";
export type FieldErrors<Values> = Partial<Record<keyof Values, FieldError>>;

export interface ProfileValues {
  gpu: string;
  region: string;
}

export interface KeyValues {
  ecdsaKey: string;
  mldsaHash: string;
  mlkemHash: string;
  attestation: string;
}

export interface PoolValues {
  poolName: string;
  runeTicker: string;
}

const textField = (value: string, maximumBytes: number): FieldError | undefined =>
  !value.trim() ? "required" : size(stringToHex(value.trim())) > maximumBytes ? "tooLong" : undefined;

const hexField = (value: string, isValid: (hex: Hex) => boolean): FieldError | undefined => {
  const hex = value.trim();
  if (!hex) return "required";
  return isHex(hex, { strict: true }) && hex.length % 2 === 0 && isValid(hex) ? undefined : "invalidHex";
};

const isHash = (hex: Hex): boolean => size(hex) === HASH_BYTES;

/** Drops the fields without an error, so an empty object means that the form is valid. */
const compact = <Values>(errors: { [Field in keyof Values]: FieldError | undefined }): FieldErrors<Values> =>
  Object.fromEntries(Object.entries(errors).filter(([, error]) => error)) as FieldErrors<Values>;

export const validateKeys = (values: KeyValues): FieldErrors<KeyValues> =>
  compact<KeyValues>({
    ecdsaKey: hexField(values.ecdsaKey, (hex) => ECDSA_KEY.test(hex)),
    mldsaHash: hexField(values.mldsaHash, isHash),
    mlkemHash: hexField(values.mlkemHash, isHash),
    attestation: hexField(values.attestation, (hex) => size(hex) > 0),
  });

export const validateProfile = (values: ProfileValues): FieldErrors<ProfileValues> =>
  compact<ProfileValues>({
    gpu: textField(values.gpu, MAX_GPU_BYTES),
    region: textField(values.region, MAX_REGION_BYTES),
  });

export const validatePool = (values: PoolValues): FieldErrors<PoolValues> =>
  compact<PoolValues>({
    poolName: textField(values.poolName, MAX_POOL_NAME_BYTES),
    runeTicker: !values.runeTicker ? "required" : RUNE_TICKER.test(values.runeTicker) ? undefined : "invalidTicker",
  });
