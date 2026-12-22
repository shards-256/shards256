/** Minimal ABIs for the SHARD256 contract calls the web app makes. */

export const jobMarketAbi = [
  {
    type: "function",
    name: "submitJob",
    stateMutability: "payable",
    inputs: [
      { name: "poolId", type: "bytes32" },
      { name: "template", type: "bytes32" },
      { name: "payloadHash", type: "bytes32" },
      { name: "payloadUri", type: "string" },
    ],
    outputs: [{ name: "jobId", type: "bytes32" }],
  },
  {
    type: "event",
    name: "JobSubmitted",
    inputs: [
      { name: "jobId", type: "bytes32", indexed: true },
      { name: "poolId", type: "bytes32", indexed: true },
      { name: "client", type: "address", indexed: true },
    ],
  },
] as const;

export const operatorRegistryAbi = [
  {
    type: "function",
    name: "registerOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "gpuSpecs", type: "string" },
      { name: "region", type: "string" },
      { name: "ecdsaPubKey", type: "bytes" },
      { name: "mldsaPubKeyHash", type: "bytes32" },
      { name: "mlkemPubKeyHash", type: "bytes32" },
      { name: "attestationReport", type: "bytes" },
    ],
    outputs: [],
  },
] as const;

export const poolFactoryAbi = [
  {
    type: "function",
    name: "createPool",
    stateMutability: "nonpayable",
    inputs: [
      { name: "name", type: "string" },
      { name: "runeTicker", type: "string" },
      { name: "template", type: "bytes32" },
    ],
    outputs: [{ name: "poolId", type: "bytes32" }],
  },
] as const;

export const bondingCurveAbi = [
  {
    type: "function",
    name: "buy",
    stateMutability: "payable",
    inputs: [{ name: "minAmountOut", type: "uint256" }],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
  {
    type: "function",
    name: "sell",
    stateMutability: "nonpayable",
    inputs: [
      { name: "amountIn", type: "uint256" },
      { name: "minEthOut", type: "uint256" },
    ],
    outputs: [{ name: "ethOut", type: "uint256" }],
  },
] as const;

export const revenueSplitterAbi = [
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [{ name: "poolId", type: "bytes32" }],
    outputs: [{ name: "amount", type: "uint256" }],
  },
] as const;

export const privacyPoolAbi = [
  {
    type: "function",
    name: "buyPrivately",
    stateMutability: "payable",
    inputs: [
      { name: "curve", type: "address" },
      { name: "minAmountOut", type: "uint256" },
    ],
    outputs: [{ name: "commitment", type: "bytes32" }],
  },
] as const;
