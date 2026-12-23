# ETHDILITHIUM (vendored)

ML-DSA-44 verifier by ZKNOX, copied without changes. Only the files `ZKNOX_dilithium` needs are here.

- `src/`: https://github.com/ZKNoxHQ/ETHDILITHIUM at `9b077b954f458b3fa403a1ad6d9e895b88ec8d5c`
- `sstore2/`: https://github.com/0xsequence/sstore2 at `0a28fe61b6e81de9a05b462a24b9f4ba8c70d5b7`
- `interface/`: https://github.com/ZKNOXHQ/InterfaceVerifier

The authors state that this code is experimental and not audited. It must pass an external audit before mainnet.
`PQEpochVerifier` reaches it through ERC-7913, so the timelock can replace it with another verifier or a precompile wrapper.
