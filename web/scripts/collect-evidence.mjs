/**
 * Collect Deliverable 3's evidence off the chain, as markdown.
 *
 *   node scripts/collect-evidence.mjs <EVENT_ID> [--network mainnet]
 *
 * **The network is named, and the factory follows it.** This was wired to
 * Testnet as a pair of constants, which would have been discovered on the night
 * of the Mainnet run — the one evening there is no time to fix tooling, and the
 * one run whose events expire from RPC retention within days.
 *
 * SOW §6.1 asks for 10+ attendee wallet addresses, each with its `rsvp` and
 * `check_in` transaction hashes, plus the finalised event's address. This prints
 * exactly that, in the shape the run sheet's tables want, ready to paste into
 * the README.
 *
 * Every row carries a transaction hash, because a hash is the only part a
 * reviewer can check. A row assembled from `get_reserved` alone would name a
 * guest with nothing behind them, which is not evidence.
 *
 * ## Two sources, because one of them expires
 *
 * Soroban RPC keeps roughly a week of ledgers and then drops them. Measured on
 * 04.12.2026 against an event from 27.11: the sweep returned **nothing at all**,
 * while the contract still listed both guests. Had that been the Mainnet run,
 * the attendee table — the centre of §6.1 — would have been unrecoverable.
 *
 * So the event log is the primary source and **Horizon is the backstop**:
 *
 * - the contract's own `get_reserved` / `get_checked_in` say *who*, long after
 *   the events that produced them have expired;
 * - Horizon keeps full history, and an `invoke_host_function` operation records
 *   the contract, the function name and the arguments — so each guest's `rsvp`
 *   and `check_in` hash can be read back off their own account.
 *
 * Verified by replaying a complete Testnet run with the event log forced empty:
 * every hash came back identical to the live sweep — create, three `rsvp`s, the
 * phase change, two `check_in`s and `finalize`. The one line that does not
 * survive is the forfeited total, which lives in the `finalized` event's payload
 * rather than in a call's parameters.
 *
 * Still run it the night of the event. The backstop is insurance, not a reason
 * to wait: it depends on the contract's state, which has its own TTL.
 */

import {
  Account,
  Contract,
  Networks,
  TransactionBuilder,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const NETWORKS = {
  testnet: {
    rpcUrl: () => "https://soroban-testnet.stellar.org",
    horizonUrl: "https://horizon-testnet.stellar.org",
    passphrase: Networks.TESTNET,
    factoryId: "CD5AEMRB35FBZKO24562DRITAY337CMBXGF6HVSUDRKWHE4RKQLE7FCE",
    explorer: "https://stellar.expert/explorer/testnet",
  },
  mainnet: {
    // Server-only, and with no fallback: Mainnet has no free public Soroban RPC.
    rpcUrl: () => {
      const url = process.env.MAINNET_RPC_URL;
      if (!url) {
        console.error(
          "\nMAINNET_RPC_URL is not set. Mainnet has no free public Soroban RPC,\n" +
            "so there is nothing to fall back to. Export the same value the\n" +
            "deployment uses — see web/.env.example.\n",
        );
        process.exit(1);
      }
      return url;
    },
    horizonUrl: "https://horizon.stellar.org",
    passphrase: Networks.PUBLIC,
    factoryId: "CCJLDI57GNYKSMP75QTPLUYGJV6VXN2LBT2SEYWVDRLJSBMWWS6E5ZVJ",
    explorer: "https://stellar.expert/explorer/public",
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

const FACTORY_ID = NETWORKS[chosen].factoryId;
const EXPLORER = NETWORKS[chosen].explorer;
const HORIZON = NETWORKS[chosen].horizonUrl;
const PASSPHRASE = NETWORKS[chosen].passphrase;

// To stderr, so redirecting the markdown to a file still shows it. Evidence
// pasted under the wrong network's heading is worse than no evidence.
console.error(`network: ${chosen}`);

const server = new rpc.Server(NETWORKS[chosen].rpcUrl());

const short = (s, head = 8, tail = 6) =>
  s.length <= head + tail + 1 ? s : `${s.slice(0, head)}…${s.slice(-tail)}`;

// Tables carry abbreviated text, and the full values follow underneath as plain
// text. A wallet address and two hashes side by side is ~190 characters, which no
// font size rescues — the table stops being readable and the page scrolls
// sideways. Splitting them keeps the table scannable while every value stays
// present, complete and selectable: the appendix is a code block, so it can be
// copied and compared rather than only clicked.
const txLink = (hash) => (hash ? `[\`${short(hash)}\`](${EXPLORER}/tx/${hash})` : "—");
const accountLink = (address) => `[\`${short(address, 6, 6)}\`](${EXPLORER}/account/${address})`;

const xlm = (stroops) => (Number(stroops) / 1e7).toFixed(2);

/**
 * Every event either contract published, oldest first.
 *
 * Paginated to exhaustion rather than to a lookback window. The app's feed
 * deliberately stops at ~24h because it is a feed; this is a record, so it takes
 * everything the RPC still holds.
 */
async function fetchEvents(contractIds) {
  const [latest, health] = await Promise.all([server.getLatestLedger(), server.getHealth()]);
  // The RPC's retained range moves while you read it, so the floor comes from
  // the server rather than from arithmetic on the latest sequence.
  const startLedger = health.oldestLedger;
  const filters = [{ type: "contract", contractIds }];

  const out = [];
  let cursor;
  let pages = 0;
  // Each call scans a bounded window of about ten thousand ledgers and returns
  // *whatever matched inside it* — which is usually nothing, since a single
  // event contract is silent for days at a time. So an empty page is not the
  // end of the results; only a cursor that has caught up with the head is.
  // Stopping on `events.length === 0` reported this event as having no
  // reservations while six were plainly on chain.
  const cap = Math.ceil((latest.sequence - startLedger) / 5_000) + 10;
  for (;;) {
    const res = await server.getEvents(
      cursor ? { cursor, filters, limit: 200 } : { startLedger, filters, limit: 200 },
    );
    out.push(...res.events);
    pages += 1;
    if (!res.cursor) break;
    cursor = res.cursor;
    if (cursorLedger(res.cursor) >= latest.sequence) break;
    if (pages >= cap) {
      console.error(
        `\nWARNING: stopped after ${pages} pages at ledger ${cursorLedger(cursor)}, short of ` +
          `${latest.sequence}. The table below is incomplete — re-run it.`,
      );
      break;
    }
  }
  return { events: out, oldestLedger: startLedger, latestLedger: latest.sequence, pages };
}

/** A getEvents cursor is "<toid>-<index>"; the ledger is the toid's high bits. */
function cursorLedger(cursor) {
  const [toid] = cursor.split("-");
  try {
    return Number(BigInt(toid) >> 32n);
  } catch {
    return 0;
  }
}

function decode(e) {
  const topic = e.topic.map((t) => scValToNative(t));
  return {
    name: String(topic[0] ?? ""),
    data: scValToNative(e.value),
    ledger: e.ledger,
    at: e.ledgerClosedAt,
    txHash: e.txHash,
    contractId: e.contractId?.toString?.() ?? String(e.contractId ?? ""),
  };
}

/* ------------------------------------------------------------------ *
 * The Horizon fallback
 *
 * Soroban RPC keeps roughly a week of ledgers and then drops them, so the
 * event log this script reads from is a wasting asset. **The contract's own
 * state is not**: `get_reserved` still answers correctly long after the
 * `reserved` events that produced it have expired — measured on 04.12.2026
 * against an event from 27.11, where the sweep found nothing and the contract
 * listed both guests.
 *
 * Horizon keeps full history, and an `invoke_host_function` operation records
 * the contract, the function name and the arguments. So the two together
 * reconstruct exactly what the event log would have said.
 *
 * **This does not weaken the rule that every row carries a hash.** The contract
 * read only supplies *which accounts to ask about*; the hash still comes off the
 * chain, from the operation that actually ran. A guest with no recoverable
 * transaction stays unlisted rather than appearing with a dash, because a row a
 * reviewer cannot check is not evidence.
 * ------------------------------------------------------------------ */

/** Simulate a read-only call. The contract's state outlives its event log. */
async function readContract(contractId, method) {
  const source = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const tx = new TransactionBuilder(source, { fee: "100", networkPassphrase: PASSPHRASE })
    .addOperation(new Contract(contractId).call(method))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}: ${sim.error}`);
  return scValToNative(sim.result.retval);
}

/** Who the contract says reserved and checked in, whatever the log remembers. */
async function readRoster(eventId) {
  const [reserved, checkedIn, config] = await Promise.all([
    readContract(eventId, "get_reserved"),
    readContract(eventId, "get_checked_in"),
    readContract(eventId, "get_config").catch(() => null),
  ]);
  return {
    reserved: (reserved ?? []).map(String),
    checkedIn: new Set((checkedIn ?? []).map(String)),
    organizer: config?.organizer ? String(config.organizer) : null,
    title: config?.title ?? null,
  };
}

/** Every contract call this account has ever made, newest first. */
async function horizonCalls(address) {
  const out = [];
  let url = `${HORIZON}/accounts/${address}/operations?limit=200&order=desc`;
  // Paged, because a busy organizer's account can hold more than one page and
  // `create_event` would be the one that fell off the end.
  for (let page = 0; page < 10 && url; page += 1) {
    const res = await fetch(url);
    if (!res.ok) {
      if (res.status === 404) return out; // never funded; nothing to find
      throw new Error(`Horizon ${res.status} for ${address}`);
    }
    const body = await res.json();
    const records = body._embedded?.records ?? [];
    for (const o of records) {
      if (o.type !== "invoke_host_function" || o.transaction_successful === false) continue;
      let params;
      try {
        params = (o.parameters ?? []).map((p) =>
          scValToNative(xdr.ScVal.fromXDR(p.value, "base64")),
        );
      } catch {
        continue; // not a shape we can read; it is not one of ours
      }
      out.push({
        txHash: o.transaction_hash,
        contractId: String(params[0] ?? ""),
        fn: String(params[1] ?? ""),
        args: params.slice(2),
        at: o.created_at,
      });
    }
    if (records.length < 200) break;
    url = body._links?.next?.href ?? null;
  }
  return out;
}

/**
 * Fill in whatever the event log has already lost, from Horizon.
 *
 * Only the gaps: an account is queried when its `rsvp` hash is missing, or when
 * the contract says it checked in and no `check_in` hash was found. A complete
 * sweep costs nothing here and this stays silent.
 */
async function recoverMissing(eventId, decoded, roster) {
  const mine = decoded.filter((d) => d.contractId === eventId);
  const haveRsvp = new Set(
    mine.filter((d) => d.name === "reserved").map((d) => String(d.data.guest)),
  );
  const haveCheckIn = new Set(
    mine.filter((d) => d.name === "checked_in").map((d) => String(d.data.guest)),
  );

  const gaps = roster.reserved.filter(
    (a) => !haveRsvp.has(a) || (roster.checkedIn.has(a) && !haveCheckIn.has(a)),
  );

  const rows = new Map();
  for (const address of gaps) {
    const calls = await horizonCalls(address);
    const ours = calls.filter((c) => c.contractId === eventId);
    // Oldest first, so the first `rsvp` is the one that took the spot.
    ours.reverse();
    const rsvp = ours.find((c) => c.fn === "rsvp" || c.fn === "vouch");
    const checkIn = ours.find((c) => c.fn === "check_in");
    if (rsvp || checkIn) {
      rows.set(address, { rsvp: rsvp?.txHash ?? null, checkIn: checkIn?.txHash ?? null });
    }
  }

  // The organizer's two bookends, from their own account: `create_event` lands
  // on the factory, `finalize` on the event.
  let created = null;
  let finalized = null;
  let phases = [];
  const needBookends =
    !decoded.some((d) => d.name === "event_created" && d.data?.event === eventId) ||
    !mine.some((d) => d.name === "finalized") ||
    !mine.some((d) => d.name === "phase_changed");
  if (needBookends && roster.organizer) {
    const calls = await horizonCalls(roster.organizer);
    calls.reverse();
    created =
      calls.find(
        (c) =>
          c.contractId === FACTORY_ID &&
          c.fn === "create_event" &&
          // The factory returns the address, which Horizon does not record, so
          // match on the one argument that is in the call: the title.
          (roster.title == null || c.args.some((a) => a === roster.title)),
      )?.txHash ?? null;
    finalized = calls.find((c) => c.contractId === eventId && c.fn === "finalize")?.txHash ?? null;
    // The phase moves the host drove by hand. `finalize` is listed on its own row
    // above, so it is not repeated here.
    const PHASE_OF = { open_checkin: "CheckingIn", reopen_rsvp: "Reserving" };
    phases = calls
      .filter((c) => c.contractId === eventId && PHASE_OF[c.fn])
      .map((c) => ({ to: PHASE_OF[c.fn], txHash: c.txHash }));
  }

  return { rows, created, finalized, phases, queried: gaps.length + (needBookends ? 1 : 0) };
}

function report(eventId, decoded, roster = null, recovered = null) {
  const mine = decoded.filter((d) => d.contractId === eventId);

  const created = decoded.find((d) => d.name === "event_created" && d.data?.event === eventId);
  const phases = mine.filter((d) => d.name === "phase_changed");
  const finalized = mine.find((d) => d.name === "finalized");

  // Insertion order is chain order, so the table comes out in the order people
  // actually reserved — which is also the order they will recognise.
  const guests = new Map();
  for (const d of mine) {
    if (d.name === "reserved") {
      const g = String(d.data.guest);
      if (!guests.has(g)) guests.set(g, { rsvp: d.txHash, checkIn: null, refunded: 0n });
    } else if (d.name === "checked_in") {
      const g = String(d.data.guest);
      const row = guests.get(g) ?? { rsvp: null, checkIn: null, refunded: 0n };
      row.checkIn = d.txHash;
      row.refunded = BigInt(String(d.data.refunded ?? 0));
      guests.set(g, row);
    }
  }

  // Anything Horizon recovered that the log had already dropped. Added in the
  // contract's own order, so a fully recovered table still reads in the order
  // people reserved.
  let recoveredRows = 0;
  if (roster && recovered) {
    for (const address of roster.reserved) {
      const found = recovered.rows.get(address);
      if (!found) continue;
      const row = guests.get(address) ?? { rsvp: null, checkIn: null, refunded: 0n };
      let changed = false;
      if (!row.rsvp && found.rsvp) {
        row.rsvp = found.rsvp;
        changed = true;
      }
      if (!row.checkIn && found.checkIn) {
        row.checkIn = found.checkIn;
        changed = true;
      }
      if (changed) {
        row.recovered = true;
        recoveredRows += 1;
        guests.set(address, row);
      }
    }
  }

  const showed = [...guests.values()].filter((g) => g.checkIn).length;

  const createdTx = created?.txHash ?? recovered?.created ?? null;
  const finalizeTx = finalized?.txHash ?? recovered?.finalized ?? null;

  const lines = [];
  lines.push("**Event**", "", "| | |", "| --- | --- |");
  lines.push(`| Event contract | [\`${eventId}\`](${EXPLORER}/contract/${eventId}) |`);
  // Title and organizer come from the log when it still has them and from the
  // contract when it does not — the contract is the authority on both anyway.
  const title = created?.data?.title ?? roster?.title ?? null;
  const organizer = created ? String(created.data.organizer) : roster?.organizer ?? null;
  if (title) lines.push(`| Title | ${title} |`);
  if (organizer) lines.push(`| Organizer | ${accountLink(organizer)} |`);
  lines.push(`| \`create_event\` tx | ${txLink(createdTx)} |`);
  // Listed rather than singular: `reopen_rsvp` means check-in can legitimately
  // be opened more than once, and hiding the second one would misdescribe the night.
  const phaseRows = phases.length
    ? phases.map((p) => ({
        to: Array.isArray(p.data.phase) ? p.data.phase[0] : p.data.phase,
        txHash: p.txHash,
      }))
    : recovered?.phases ?? [];
  for (const p of phaseRows) {
    lines.push(`| → \`${p.to}\` tx | ${txLink(p.txHash)} |`);
  }
  lines.push(`| \`finalize\` tx | ${txLink(finalizeTx)} |`);
  lines.push(`| Reserved / showed | ${guests.size} / ${showed} |`);
  if (finalized) {
    lines.push(`| Forfeited and split | ${xlm(finalized.data.forfeited ?? 0)} XLM |`);
  }

  lines.push("", "**Attendees**", "");
  lines.push("| # | Wallet address | `rsvp` tx | `check_in` tx | Showed |");
  lines.push("| --- | --- | --- | --- | --- |");
  let i = 0;
  for (const [address, row] of guests) {
    i += 1;
    lines.push(
      `| ${i} | ${accountLink(address)} | ${txLink(row.rsvp)} | ${txLink(row.checkIn)} | ${row.checkIn ? "yes" : "no"} |`,
    );
  }

  // Every value again, in full, where nothing has to fit a column.
  lines.push("", "<details>", "<summary>Full addresses and hashes, to copy</summary>", "");
  lines.push("```");
  i = 0;
  for (const [address, row] of guests) {
    i += 1;
    lines.push(`${i}. ${address}`);
    lines.push(`   rsvp     ${row.rsvp ?? "—"}`);
    lines.push(`   check_in ${row.checkIn ?? "—"}`);
  }
  lines.push("```", "", "</details>");

  return {
    markdown: lines.join("\n"),
    guests: guests.size,
    showed,
    finalized: Boolean(finalizeTx),
    recoveredRows,
    // What the contract says, so the caller can say plainly when the table is
    // still short of it rather than letting a count speak for itself.
    expected: roster?.reserved.length ?? null,
  };
}

// `argv`, with `--network` already removed — otherwise the flag would be read
// as the event id and fail the shape check below with a confusing message.
const eventId = argv[0];
if (!eventId || !/^C[A-Z2-7]{55}$/.test(eventId)) {
  console.error("usage: node scripts/collect-evidence.mjs <EVENT_ID>");
  process.exit(2);
}

const { events, oldestLedger, latestLedger, pages } = await fetchEvents([eventId, FACTORY_ID]);
const decoded = events.map(decode);

// The contract's own answer to "who reserved", which outlives its event log.
// Asked every run, not only when the sweep looks thin: a sweep that is short by
// three is indistinguishable from a complete one unless something independent
// knows the number.
const roster = await readRoster(eventId).catch((e) => {
  console.error(`\nCould not read the contract (${e.message}). Falling back to the event log alone.`);
  return null;
});

const recovered = roster
  ? await recoverMissing(eventId, decoded, roster).catch((e) => {
      console.error(`\nHorizon recovery failed (${e.message}).`);
      return null;
    })
  : null;

const result = report(eventId, decoded, roster, recovered);

console.log(result.markdown);
console.log("");
console.log(`<!-- ${result.guests} reserved, ${result.showed} checked in`);
console.log(
  `     read from ledgers ${oldestLedger}–${latestLedger} in ${pages} pages at ${new Date().toISOString()} -->`,
);

if (result.recoveredRows) {
  console.error(
    `\n${result.recoveredRows} row(s) rebuilt from Horizon because the RPC had already dropped ` +
      "the ledgers. Those hashes are real transactions, read off the chain — the only thing " +
      "lost was the event log that usually supplies them.",
  );
}

// The failure this script exists to prevent, now stated against a number rather
// than a hunch. The RPC keeps roughly a week of ledgers and then drops them; the
// contract still knows who reserved, so a table shorter than the contract's own
// count is a gap, not a quiet night.
if (result.expected !== null && result.guests < result.expected) {
  console.error(
    `\nWARNING: the contract lists ${result.expected} reserved but only ${result.guests} ` +
      "row(s) could be given a transaction hash — from the event log or from Horizon. The " +
      "missing guests are real; their hashes are not recoverable from here. Do not publish " +
      "this table as complete.",
  );
} else if (result.expected !== null) {
  console.error(`\nComplete: ${result.guests} of ${result.expected} reserved carry a hash.`);
}

if (!result.finalized) {
  console.error("\nNote: no finalized event yet, so this is a mid-run snapshot.");
}
