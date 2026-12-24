import { approvalMessage, hashKeySet, sha256Hex } from "@shards256/crypto";
import type { ApprovalRequest, Hex, NodeRegistration } from "@shards256/types";
import { isHex } from "viem";
import { networkConfig } from "@/config/network";

const FORMAT = "shards256-node-registration" satisfies NodeRegistration["format"];
const KEY_FIELDS = ["operator", "ecdsaPublicKey", "mldsaPublicKey", "mlkemPublicKey", "attestation"] as const satisfies readonly (keyof NodeRegistration)[];

/** Reads the file that `register-info` wrote. Null when it is another file. The API checks its signatures. */
export async function readRegistration(file: File): Promise<NodeRegistration | null> {
  try {
    const content = JSON.parse(await file.text()) as Partial<NodeRegistration> | null;
    const valid = content?.format === FORMAT && KEY_FIELDS.every((field) => isHex(content[field], { strict: true }));
    return valid ? (content as NodeRegistration) : null;
  } catch {
    return null;
  }
}

/** The values that OperatorRegistry takes. */
export const registrationKeys = ({ ecdsaPublicKey, mldsaPublicKey, mlkemPublicKey, attestation }: NodeRegistration) => ({
  ecdsaKey: ecdsaPublicKey,
  mldsaHash: sha256Hex(mldsaPublicKey),
  mlkemHash: sha256Hex(mlkemPublicKey),
  attestation,
});

/** Asks for the approval of the keys in the file. Throws when the wallet or the API refuses. */
export async function requestApproval(registration: NodeRegistration, sign: (message: string) => Promise<Hex>): Promise<void> {
  const { ecdsaKey, mldsaHash, mlkemHash, attestation } = registrationKeys(registration);
  const keySetHash = hashKeySet({ ecdsaPublicKey: ecdsaKey, mldsaKeyHash: mldsaHash, mlkemKeyHash: mlkemHash, attestation });
  const request: ApprovalRequest = { registration, walletSignature: await sign(approvalMessage(keySetHash)) };
  const response = await fetch(`${networkConfig.apiUrl}/approvals`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) throw new Error(`The API answered ${response.status}`);
}
