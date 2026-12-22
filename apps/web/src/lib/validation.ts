/** Shape checks for ids that come from URLs or user input, applied before they reach the API. */

const BYTES32 = /^0x[0-9a-fA-F]{64}$/;

/** Length of a 0x-prefixed bytes32 hex string. */
export const BYTES32_LENGTH = 66;

/** Pool ids and job ids are bytes32 values. */
export const isBytes32 = (value: string): boolean => BYTES32.test(value);
