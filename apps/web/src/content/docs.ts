import type { AsciiSceneName } from "@/lib/ascii/scenes";
import type { ContentBlock } from "@/lib/content/blocks";
import {
  aboutFacts,
  aboutSummary,
  aboutThesis,
  architectureLayers,
  cryptoStackColumns,
  cryptoStackRows,
  epochRationale,
  hybridPrinciple,
  jobFlowSteps,
  meaningOf256,
} from "./protocol";
import {
  poolMechanics,
  poolTemplates,
  pqSecuredBadge,
  revenueNote,
  sdkExample,
  slashingConditions,
} from "./network";
import { readinessPledge } from "./transparency";

export interface DocsSection {
  id: string;
  title: string;
  blocks: readonly ContentBlock[];
}

export interface DocsChapter {
  slug: string;
  title: string;
  summary: string;
  sections: readonly DocsSection[];
}

export interface DocsGroup {
  title: string;
  chapters: readonly DocsChapter[];
}

const overview: DocsChapter = {
  slug: "overview",
  title: "Overview",
  summary: "What SHARDS256 is, who it is for and why it is post-quantum from day one.",
  sections: [
    { id: "what-it-is", title: "What SHARDS256 is", blocks: [{ kind: "text", text: aboutSummary }, { kind: "pairs", rows: aboutFacts }] },
    { id: "why-post-quantum", title: "Why post-quantum", blocks: [{ kind: "text", text: aboutThesis }] },
    { id: "meaning-of-256", title: "The meaning of 256", blocks: [{ kind: "pairs", rows: meaningOf256 }] },
  ],
};

const cryptography: DocsChapter = {
  slug: "cryptography",
  title: "Cryptography",
  summary: "The algorithms behind every signature, key exchange and proof.",
  sections: [
    {
      id: "stack",
      title: "Algorithm stack",
      blocks: [{ kind: "table", columns: cryptoStackColumns, rows: cryptoStackRows }],
    },
    { id: "hybrid", title: "The hybrid principle", blocks: [{ kind: "text", text: hybridPrinciple }] },
    {
      id: "governance",
      title: "Governance keys",
      blocks: [
        {
          kind: "text",
          text: "Upgrades and parameter changes go through a timelock that a multisig controls, and a guardian can pause the contracts. These keys are classical ECDSA. Post-quantum signatures for governance are not built yet.",
        },
      ],
    },
    {
      id: "transport",
      title: "Transport",
      blocks: [
        {
          kind: "text",
          text: "The web app is served through Cloudflare, which offers the hybrid X25519MLKEM768 key exchange to browsers that support it. Job data does not depend on it: a payload is encrypted with ML-KEM-768 + X25519 before it leaves the browser.",
        },
      ],
    },
  ],
};

const architecture: DocsChapter = {
  slug: "architecture",
  title: "Architecture",
  summary: "How Bitcoin, Robinhood Chain and the off-chain network fit together.",
  sections: [
    ...architectureLayers.map<DocsSection>((layer) => ({
      id: layer.name.toLowerCase().replace(/[^a-z]+/g, "-"),
      title: layer.name,
      blocks: [{ kind: "list", items: layer.components }],
    })),
    {
      id: "epoch-verification",
      title: "Why verification happens per epoch",
      blocks: [
        { kind: "text", text: epochRationale },
        {
          kind: "pairs",
          rows: [
            { label: "ML-DSA-44 (FIPS 204)", value: "About 8.4M gas per epoch, simulated on Robinhood Chain testnet" },
            { label: "Verifier", value: "ZKNOX Solidity implementation, not audited yet" },
          ],
        },
        {
          kind: "text",
          text: "PQEpochVerifier is modular: the timelock can replace the ML-DSA verifier, for example with the EIP-8051 precompile if it becomes available on Robinhood Chain.",
          tone: "muted",
        },
      ],
    },
  ],
};

const jobLifecycle: DocsChapter = {
  slug: "job-lifecycle",
  title: "Job lifecycle",
  summary: "Every step a job takes, from encryption in the browser to settlement on Bitcoin.",
  sections: [
    { id: "steps", title: "End-to-end flow", blocks: [{ kind: "steps", items: jobFlowSteps }] },
    {
      id: "receipt",
      title: "Anatomy of a receipt",
      blocks: [
        { kind: "text", text: "Each finished job produces a receipt signed with ML-DSA-44 and ECDSA by the node that ran it." },
        {
          kind: "pairs",
          rows: [
            { label: "jobId", value: "Unique job identifier" },
            { label: "inputHash", value: "Hash of the encrypted input" },
            { label: "outputHash", value: "Hash of the encrypted result" },
            { label: "gpuTime", value: "Metered GPU duration" },
            { label: "attestation", value: "Digest of the TEE attestation report" },
          ],
        },
      ],
    },
    {
      id: "settlement",
      title: "Settlement",
      blocks: [
        {
          kind: "text",
          text: "Escrow is released once the epoch root is verified by PQEpochVerifier and the dispute window has passed. The same root is written to Bitcoin, giving a public record that depends only on SHA-256.",
        },
      ],
    },
  ],
};

const operators: DocsChapter = {
  slug: "operators",
  title: "Node operators",
  summary: "Registering a node, earning a PQ-Secured badge and what gets slashed.",
  sections: [
    {
      id: "identity",
      title: "Post-quantum node identity",
      blocks: [
        { kind: "text", text: "The operator creates three keypairs on the node. They stay in an encrypted keystore file:" },
        {
          kind: "list",
          items: [
            "ML-DSA-44 for signing heartbeats, receipts and attestation",
            "ML-KEM-768 for receiving job decryption keys",
            "ECDSA for hybrid signatures and compatibility",
          ],
        },
        {
          kind: "code",
          code: "registerOperator(gpuSpecs, region, ecdsaPubKey, mldsaPubKeyHash, mlkemPubKeyHash, attestationReport)",
        },
        {
          kind: "text",
          text: "Only hashes of the post-quantum public keys are stored on-chain; an ML-DSA public key is about 1.3 KB. Full keys live in storage and are verified against their hash.",
          tone: "muted",
        },
      ],
    },
    {
      id: "node-agent",
      title: "Node agent",
      blocks: [
        {
          kind: "list",
          items: [
            "Docker daemon that detects and benchmarks the GPU",
            "Heartbeats signed with ML-DSA",
            "Generates TEE attestation and decrypts jobs only inside the enclave",
            "Signs hybrid receipts; private keys stay in sealed storage",
          ],
        },
        { kind: "text", text: "Keys, heartbeats, GPU detection and running jobs work today, with a container image that the operator chooses. The GPU benchmark, TEE attestation and official images are still in development.", tone: "muted" },
      ],
    },
    {
      id: "runner-image",
      title: "Runner image",
      blocks: [
        {
          kind: "text",
          text: "Set NODE_AGENT_RUNNER_IMAGE to an image with its digest, like ghcr.io/team/image@sha256:... The node starts one container per job, with all GPUs and without a network.",
        },
        {
          kind: "list",
          items: [
            "Read the client's data from /job/input",
            "Write the result to the single file /job/output/result",
            "JOB_TEMPLATE holds the workload of the pool, such as general-inference",
            "Exit with 0. Any other code reports the job as failed",
            "Put the model in the image, because nothing can be downloaded while a job runs",
          ],
        },
        {
          kind: "text",
          text: "Without an image the node only reports that it is online and takes no jobs. A finished job is kept on disk until the API has its result and receipt.",
          tone: "muted",
        },
      ],
    },
    {
      id: "register",
      title: "Create and register node keys",
      blocks: [
        {
          kind: "code",
          code: "npm run keys:testnet -- init\nnpm run keys:testnet -- register-info\nnpm run start:testnet",
        },
        {
          kind: "list",
          items: [
            "init creates the keystore. Back up the file and its passphrase: nobody can restore them for you",
            "register-info writes a registration file without secrets, and prints the values for the Operator page",
            "On testnet you choose the file on the Operator page and sign a message, and the keys are approved for your wallet automatically. On mainnet the SHARDS256 team reviews the file first",
            "Then you register the keys on the Operator page with the same wallet",
            "start sends the public keys and a signed heartbeat, so the dashboard shows the node as online",
            "rotate adds new keys. They need a new approval before they replace the old ones",
          ],
        },
        {
          kind: "text",
          text: "On testnet a node without a TEE can register. Its attestation is a plain statement that it has none. Mainnet requires a TEE report.",
          tone: "muted",
        },
      ],
    },
    {
      id: "docker",
      title: "Run the node on a GPU server",
      blocks: [
        {
          kind: "text",
          text: "The server needs Linux, the NVIDIA driver, Docker and the NVIDIA Container Toolkit. Build the image from the root of the repository, and keep the settings of the node in node.env.",
        },
        {
          kind: "code",
          code: `docker build -f services/node-agent/Dockerfile -t shards256-node .
mkdir -p "$HOME/shards256"
docker run -d --name shards256-node --init --restart unless-stopped --gpus all \\
  --user "$(id -u):$(id -g)" --group-add "$(stat -c %g /var/run/docker.sock)" \\
  -v /var/run/docker.sock:/var/run/docker.sock \\
  -v "$HOME/shards256:$HOME/shards256" \\
  --env-file node.env shards256-node`,
        },
        {
          kind: "list",
          items: [
            "NODE_AGENT_KEYSTORE_PATH must be a full path in the mounted folder, such as /home/ubuntu/shards256/node.json",
            "The folder has the same path inside and outside the container, because the server starts the job containers",
            "For the key commands, replace -d, --name and --restart with --rm, and add node src/keys.ts init after the image name",
            "Access to the Docker socket is as good as root access, so use a server that does nothing else",
          ],
        },
      ],
    },
    { id: "badge", title: "PQ-Secured badge", blocks: [{ kind: "text", text: pqSecuredBadge }] },
    {
      id: "slashing",
      title: "Slashing conditions",
      blocks: [
        { kind: "list", items: slashingConditions },
        {
          kind: "text",
          text: "A missed deadline costs what the job would have paid. A receipt with a wrong signature or attestation costs the required stake. The hash of the evidence is recorded onchain.",
        },
        {
          kind: "text",
          text: "The Operator page shows every case with its evidence, and you can contest it there. An arbiter with a separate wallet decides. Without a decision in time the case is dismissed. A deadline doesn't count when the node reported a failure in time, was busy with another job, or never got the input.",
          tone: "muted",
        },
      ],
    },
  ],
};

const economics: DocsChapter = {
  slug: "pools-and-holders",
  title: "Pools & holders",
  summary: "Rune-based pools, bonding curves and revenue.",
  sections: [
    { id: "pools", title: "GPU pools", blocks: [{ kind: "list", items: poolMechanics }] },
    { id: "templates", title: "Job templates", blocks: [{ kind: "pairs", rows: poolTemplates }] },
    {
      id: "revenue",
      title: "Revenue split",
      blocks: [
        { kind: "revenue" },
        { kind: "text", text: revenueNote, tone: "muted" },
      ],
    },
  ],
};

const sdk: DocsChapter = {
  slug: "client-sdk",
  title: "Client SDK",
  summary: "Encrypt for a node and verify what comes back, in TypeScript.",
  sections: [
    { id: "usage", title: "Usage", blocks: [{ kind: "code", code: sdkExample }] },
    {
      id: "functions",
      title: "Functions",
      blocks: [
        {
          kind: "pairs",
          rows: [
            { label: "sealPayload", value: "AES-256-GCM payload with the key wrapped by ML-KEM-768 + X25519" },
            { label: "verifyReceipt", value: "Checks ML-DSA + ECDSA signatures, the Merkle epoch proof and the Bitcoin anchor" },
          ],
        },
      ],
    },
    { id: "templates", title: "Job templates", blocks: [{ kind: "pairs", rows: poolTemplates }] },
  ],
};

const bitcoin: DocsChapter = {
  slug: "bitcoin-layer",
  title: "Bitcoin layer",
  summary: "What SHARDS256 does on Bitcoin, and the limits we state plainly.",
  sections: [
    {
      id: "what-we-do",
      title: "What happens on Bitcoin",
      blocks: [
        {
          kind: "list",
          items: [
            "Each pool is etched as a Rune before its curve opens",
            "Every epoch, the SHA-256 Merkle root and ML-DSA signature digest are written to OP_RETURN",
            "Treasury funds sit in fresh P2WSH outputs with no address reuse, so public keys stay hidden until spent",
            "Large balances avoid Taproot key-path outputs, which expose the public key immediately",
          ],
        },
      ],
    },
    {
      id: "bip-360",
      title: "Ready for BIP-360",
      blocks: [
        {
          kind: "text",
          text: "BIP-360 (P2MR, Pay-to-Merkle-Root) is merged into the BIP repository as a draft. When it activates, the treasury migrates to P2MR; the wallet module is built so the output type can be swapped.",
        },
      ],
    },
    {
      id: "limits",
      title: "Honest limits",
      blocks: [
        {
          kind: "list",
          items: [
            "Bitcoin does not support post-quantum signatures yet: this layer is PQ-ready, not quantum-proof",
            "Runes still move with the Schnorr/ECDSA signatures of the holder's wallet",
            "Quantum-proof claims apply only to job encryption, node identity, and receipts",
          ],
        },
      ],
    },
  ],
};

const readiness: DocsChapter = {
  slug: "quantum-readiness",
  title: "Quantum readiness",
  summary: "The post-quantum status of every layer, kept honest.",
  sections: [
    { id: "status", title: "Status by layer", blocks: [{ kind: "readiness" }] },
    { id: "pledge", title: "How we talk about it", blocks: [{ kind: "text", text: readinessPledge }] },
    {
      id: "tee",
      title: "TEE attestation",
      blocks: [
        {
          kind: "text",
          text: "Attestation chains from GPU and CPU vendors (NVIDIA, Intel, AMD) still use classical signatures. SHARDS256 wraps every attestation result with the node's ML-DSA signature, but the vendor root of trust itself is not yet post-quantum.",
        },
      ],
    },
  ],
};

const references: DocsChapter = {
  slug: "references",
  title: "References",
  summary: "Standards and implementations SHARDS256 builds on.",
  sections: [
    {
      id: "standards",
      title: "Standards",
      blocks: [
        {
          kind: "pairs",
          rows: [
            { label: "FIPS 203", value: "ML-KEM, module-lattice key encapsulation" },
            { label: "FIPS 204", value: "ML-DSA, module-lattice digital signatures" },
            { label: "EIP-8051 / 8052", value: "ML-DSA and Falcon precompiles (draft)" },
            { label: "BIP-360 / 361", value: "P2MR outputs and post-quantum migration (draft)" },
          ],
        },
      ],
    },
    {
      id: "implementations",
      title: "Implementations",
      blocks: [
        {
          kind: "list",
          items: [
            "noble-post-quantum for ML-DSA and ML-KEM in TypeScript",
            "ZKNOX ETHDILITHIUM, the Solidity ML-DSA verifier",
            "NIST ACVP test vectors for ML-DSA-44",
          ],
        },
      ],
    },
  ],
};

export const docsGroups: readonly DocsGroup[] = [
  { title: "Get started", chapters: [overview, cryptography, architecture] },
  { title: "Protocol", chapters: [jobLifecycle, operators, economics, sdk] },
  { title: "Transparency", chapters: [bitcoin, readiness, references] },
];

export const docsChapters: readonly DocsChapter[] = docsGroups.flatMap((group) => group.chapters);

export const findDocsChapter = (slug: string): DocsChapter | undefined =>
  docsChapters.find((chapter) => chapter.slug === slug);

export const docsHome = {
  eyebrow: "Documentation",
  title: "Build on post-quantum compute.",
  lede: "How SHARDS256 encrypts, verifies and settles GPU jobs for physical AI, and exactly where each layer stands on quantum readiness.",
} as const;

/** Labels for the docs index page. */
export const docsIndexCopy = {
  marker: "Docs index",
  title: "Docs index.",
  tagline: "Every part of the protocol, written down.",
  figure: { scene: "lattice" as AsciiSceneName, label: "Fig. 01", name: "Key lattice", from: "Plaintext", to: "Sealed", live: "Illustration" },
  introMarker: "Post-quantum / reference",
  all: "All",
  columns: { number: "No.", chapter: "Chapter", group: "Group", sections: "Sections" },
  listLabel: "Chapters",
  selected: "Selected chapter",
  contents: "In this chapter",
  previous: "Previous",
  next: "Next",
  status: {
    left: "Written against the SHARDS256 brief",
    center: "Robinhood Chain + Bitcoin",
    right: "Pick a chapter on the left to read it here",
  },
} as const;

/** ASCII drawing shown beside each chapter. */
export const docsChapterScene: Record<string, AsciiSceneName> = {
  overview: "globe",
  cryptography: "lattice",
  architecture: "layers",
  "job-lifecycle": "enclave",
  operators: "ripple",
  "pools-and-holders": "chip",
  "client-sdk": "helix",
  "bitcoin-layer": "blocks",
  "quantum-readiness": "meters",
  references: "interference",
};

export const sceneForChapter = (slug: string): AsciiSceneName => docsChapterScene[slug] ?? "lattice";

/** Position of a chapter in reading order, counted from 1. */
export const chapterNumber = (slug: string): number => docsChapters.findIndex((chapter) => chapter.slug === slug) + 1;

export const padNumber = (value: number): string => String(value).padStart(2, "0");
