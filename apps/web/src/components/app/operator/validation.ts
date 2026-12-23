import { encodeAbiParameters, isHex, keccak256, sha256, size, stringToHex, type Hex } from "viem";
import { publicKeyToAddress } from "viem/utils";

/** Limits of OperatorRegistry and PoolFactory, in bytes. */
const MAX_GPU_BYTES = 128;
const MAX_REGION_BYTES = 64;
const MAX_POOL_NAME_BYTES = 64;
const HASH_BYTES = 32;
/** Uncompressed secp256k1 key, which starts with 04. */
const ECDSA_KEY = /^0x04[\da-f]{128}$/i;
const RUNE_TICKER = /^[A-Z]{12,26}$/;

export type FieldError = "required" | "invalidHex" | "invalidTicker" | "tooLong" | "tickerTaken";
export type FieldErrors<Values> = Partial<Record<keyof Values, FieldError>>;

export interface RegisterValues {
  gpu: string;
  region: string;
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

export const validateRegistration = (values: RegisterValues): FieldErrors<RegisterValues> =>
  compact<RegisterValues>({
    gpu: textField(values.gpu, MAX_GPU_BYTES),
    region: textField(values.region, MAX_REGION_BYTES),
    ecdsaKey: hexField(values.ecdsaKey, (hex) => ECDSA_KEY.test(hex)),
    mldsaHash: hexField(values.mldsaHash, isHash),
    mlkemHash: hexField(values.mlkemHash, isHash),
    attestation: hexField(values.attestation, (hex) => size(hex) > 0),
  });

export const validatePool = (values: PoolValues): FieldErrors<PoolValues> =>
  compact<PoolValues>({
    poolName: textField(values.poolName, MAX_POOL_NAME_BYTES),
    runeTicker: !values.runeTicker ? "required" : RUNE_TICKER.test(values.runeTicker) ? undefined : "invalidTicker",
  });

export interface NodeKeySet {
  ecdsaKey: Hex;
  mldsaHash: Hex;
  mlkemHash: Hex;
  attestation: Hex;
}

/** Same hash as OperatorRegistry.hashKeySet, which the approver confirms for one wallet. */
export const hashKeySet = ({ ecdsaKey, mldsaHash, mlkemHash, attestation }: NodeKeySet): Hex =>
  keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }],
      [publicKeyToAddress(ecdsaKey), mldsaHash, mlkemHash, sha256(attestation)],
    ),
  );
