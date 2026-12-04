/**
 * Move XLM out of the admin account, with as many signatures as it requires.
 *
 *   node scripts/admin-pay.mjs build <destination> <amount> [--network mainnet]
 *   node scripts/admin-pay.mjs sign  <xdr|@file> [--network mainnet]
 *   node scripts/admin-pay.mjs send  <xdr|@file> [--network mainnet]
 *
 * **Why this exists, when `admin-tx.mjs` already does build / sign / send.**
 * That one invokes contract functions and its argument parser only understands
 * addresses and hashes. This is a classic payment, which is a different
 * operation and — usefully — a simpler one: it needs **no Soroban RPC at all**,
 * so unlike every other Mainnet tool here it runs without `MAINNET_RPC_URL`.
 * Horizon is public and free on both networks.
 *
 * **What it is for.** The admin is a 2-of-3 account, which makes it a poor
 * organizer: a browser wallet signs once, the network wants two, and the site
 * would just get `txBadAuth` with nothing explaining why. So the admin funds an
 * ordinary single-key wallet, and that wallet creates the event through the site
 * like anybody else would — which is also the flow worth having evidence of.
 * This is the one step that needs two holders, and it happens once, in advance.
 *
 * **Create or pay, decided by looking.** A destination that does not exist yet
 * needs `createAccount`; one that does needs `payment`, and using the wrong one
 * fails after both holders have signed. `build` asks Horizon which it is and
 * says so in the summary.
 *
 * Mirrors `admin-tx.mjs` deliberately, down to the `@file` convention and the
 * stdout/stderr split: the envelope is the only thing on stdout, so every step
 * can be redirected to a file and handed on. Anything meant for a person goes
 * to stderr.
 */

import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";

const NETWORKS = {
  testnet: {
    horizonUrl: "https://horizon-testnet.stellar.org",
    passphrase: Networks.TESTNET,
    explorer: "https://stellar.expert/explorer/testnet",
    admin: "GBWMYPV6274EVO3MVQMEQWGRSEFGE7ZSEJSNWYGMBV4WF7OQLEAF5QQF",
  },
  mainnet: {
    horizonUrl: "https://horizon.stellar.org",
    passphrase: Networks.PUBLIC,
    explorer: "https://stellar.expert/explorer/public",
    admin: "GCHKQ5BIFT55QZMZFW5OMXN2MNWQP3GUFJWNHYV2PUEPOYI6RPYV2NOG",
  },
};

const argv = process.argv.slice(2);
const flag = argv.indexOf("--network");
const chosen = flag === -1 ? "testnet" : argv[flag + 1];
if (flag !== -1) argv.splice(flag, 2);
if (!NETWORKS[chosen]) {
  console.error(`\nUnknown network "${chosen}". Use testnet or mainnet.\n`);
  process.exit(1);
}

const NET = NETWORKS[chosen];
// Every step prints this, to stderr. Three commands run minutes apart by
// different people is exactly where a silent default goes unnoticed.
console.error(`network: ${chosen}`);

const horizon = new Horizon.Server(NET.horizonUrl);

function die(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

/** See `admin-tx.mjs` — the prompt goes to stderr so stdout stays the envelope. */
function askSecret(prompt) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
    rl._writeToOutput = function (chunk) {
      if (chunk.includes(prompt)) rl.output.write(chunk);
    };
    rl.question(prompt, (answer) => {
      rl.output.write("\n");
      rl.close();
      resolve(answer.trim());
    });
  });
}

/** An envelope, literal or `@path`, with any non-base64 noise reported. */
function envelopeFrom(value) {
  if (!value.startsWith("@")) return value;
  const path = value.slice(1);
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch (err) {
    die(`Couldn't read the envelope from ${path}: ${err.message}`);
  }
  const lines = raw.split("\n").map((l) => l.trim());
  const envelope = lines.filter((l) => l.length > 0 && /^[A-Za-z0-9+/=]+$/.test(l));
  const noise = lines.filter((l) => l.length > 0 && !/^[A-Za-z0-9+/=]+$/.test(l));
  if (noise.length) console.error(`ignored ${noise.length} non-base64 line(s) in ${path}`);
  if (!envelope.length) die(`${path} has no envelope in it.`);
  return envelope.join("");
}

async function exists(address) {
  try {
    await horizon.loadAccount(address);
    return true;
  } catch (err) {
    if (err?.response?.status === 404) return false;
    throw err;
  }
}

async function build(destination, amount) {
  if (!/^G[A-Z2-7]{55}$/.test(destination ?? "")) {
    die(`"${destination}" is not a Stellar account address.`);
  }
  // Stellar holds 7 decimals; more is silently truncated by the SDK, which on a
  // payment is the kind of silence worth refusing.
  if (!/^\d+(\.\d{1,7})?$/.test(amount ?? "") || Number(amount) <= 0) {
    die(`"${amount}" is not an amount. Use XLM with at most 7 decimals, e.g. 25 or 25.5`);
  }

  const source = await horizon.loadAccount(NET.admin).catch(() => {
    die(`The admin account ${NET.admin} does not exist on ${chosen}.`);
  });

  const native = source.balances.find((b) => b.asset_type === "native");
  console.error(`admin   : ${NET.admin}`);
  console.error(`balance : ${native?.balance ?? "0"} XLM`);

  const isNew = !(await exists(destination));
  const op = isNew
    ? Operation.createAccount({ destination, startingBalance: amount })
    : Operation.payment({ destination, asset: Asset.native(), amount });

  console.error(`action  : ${isNew ? "createAccount (destination is new)" : "payment"}`);
  console.error(`sending : ${amount} XLM -> ${destination}`);

  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: NET.passphrase,
  })
    .addOperation(op)
    .setTimeout(60 * 60 * 24) // a day, because two holders have to find time
    .build();

  console.error("\nUnsigned. Each holder runs `sign` on it, then anyone runs `send`.\n");
  console.log(tx.toXDR());
}

async function sign(envelope) {
  // Deliberately offline: parse, add a signature, print. A holder signs on their
  // own machine and nothing here reaches for the network or a credential.
  const tx = new Transaction(envelope, NET.passphrase);
  const secret = await askSecret("secret key (hidden): ");
  if (!/^S[A-Z2-7]{55}$/.test(secret)) die("That is not a Stellar secret key.");

  const keypair = Keypair.fromSecret(secret);
  tx.sign(keypair);
  console.error(`signed by: ${keypair.publicKey()}`);
  console.error(`signatures on the envelope: ${tx.signatures.length}`);
  console.log(tx.toXDR());
}

async function send(envelope) {
  const tx = new Transaction(envelope, NET.passphrase);
  console.error(`signatures on the envelope: ${tx.signatures.length}`);
  try {
    const res = await horizon.submitTransaction(tx);
    console.error(`\nsent: ${res.hash}`);
    console.error(`${NET.explorer}/tx/${res.hash}`);
    console.log(res.hash);
  } catch (err) {
    const codes = err?.response?.data?.extras?.result_codes;
    if (codes?.transaction === "tx_bad_auth") {
      die(
        "Refused: tx_bad_auth — not enough signatures for this account's medium\n" +
          "threshold. A 2-of-3 admin needs two. Have the second holder run `sign`\n" +
          "on the envelope the first one produced, not on the unsigned original.",
      );
    }
    if (codes?.transaction === "tx_bad_auth_extra") {
      die("Refused: tx_bad_auth_extra — one signature too many, or one that this account does not know.");
    }
    die(`Submit failed: ${JSON.stringify(codes ?? err?.message ?? err)}`);
  }
}

const [command, ...rest] = argv;
switch (command) {
  case "build":
    await build(rest[0], rest[1]);
    break;
  case "sign":
    if (!rest[0]) die("usage: admin-pay.mjs sign <xdr|@file>");
    await sign(envelopeFrom(rest[0]));
    break;
  case "send":
    if (!rest[0]) die("usage: admin-pay.mjs send <xdr|@file>");
    await send(envelopeFrom(rest[0]));
    break;
  default:
    die(
      "usage:\n" +
        "  admin-pay.mjs build <destination> <amount> [--network mainnet]\n" +
        "  admin-pay.mjs sign  <xdr|@file>            [--network mainnet]\n" +
        "  admin-pay.mjs send  <xdr|@file>            [--network mainnet]",
    );
}
