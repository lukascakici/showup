# Showup

**Put a refundable deposit on showing up.** Showup turns event RSVPs into
on-chain deposits on [Stellar](https://stellar.org): reserve your spot with a
small deposit, check in at the event, and reclaim it. No-shows forfeit — so the
people who actually show up are the ones who get rewarded.

It's the anti-flake primitive for meetups, study groups, game nights, and calls —
a "skin in the game" layer that a group chat can never enforce.

> **Network:** Showup runs on **both** Stellar networks as of 27.11.2026, and the
> hostname decides which one you get. `showup.click` is **Mainnet, where the
> deposits are real XLM**; `testnet.showup.click` is Testnet, where they are free
> and worth nothing. See [*Two networks, one build*](docs/SOW3/deliverable-3.md#two-networks-one-build).

[![CI](https://github.com/lukascakici/showup/actions/workflows/ci.yml/badge.svg)](https://github.com/lukascakici/showup/actions/workflows/ci.yml)

- **Live demo:** **[showup.click](https://showup.click)** (Mainnet, real XLM) ·
  **[testnet.showup.click](https://testnet.showup.click)** (Testnet, free XLM and
  a faucet — start here)
- **What it does, in 15 seconds:** **[the overview](https://youtu.be/0s9vVx6JVSg)**
- **Demo video:** **[the full flow, start to finish](https://youtu.be/QaT61imDXkk)**

<p align="center">
  <img src="docs/screenshots/sow3/lead-desktop.png" alt="The Showup home page: the hero, the turnout comparison, and the next events with their deposits and gates" width="820" />
</p>

<p align="center">
  <sub>The live site on 05.12.2026. The one it replaced, from 15.07.2026, is still in
  <code>docs/screenshots/home.png</code> — amber, a floating glass bar, and "connect your
  Freighter wallet", none of which are true any more.</sub>
</p>

## The deliverables

Showup was built across three 30-day [Instawards](https://stellar.org) engagements
with the Stellar Türkiye chapter. **Each deliverable has its own page**, written
against that engagement's §6.1 and readable without a technical background —
addresses, transaction hashes, screenshots and the reasoning, in one place per
promise.

| | Deliverable 1 | Deliverable 2 | Deliverable 3 |
| :-- | :-- | :-- | :-- |
| **First** | [A deployed multi-wallet dApp, with CI](docs/SOW1/deliverable-1.md) | [The on-chain `reputation` contract](docs/SOW1/deliverable-2.md) | [One real event, and a demo video](docs/SOW1/deliverable-3.md) |
| **Second** | [Admission, enforced on-chain](docs/SOW2/deliverable-1.md) | [A record worth reading](docs/SOW2/deliverable-2.md) | [A guest list built by vouching](docs/SOW2/deliverable-3.md) |
| **Third** | [A deposit nobody can strand](docs/SOW3/deliverable-1.md) | [Audit readiness](docs/SOW3/deliverable-2.md) | [Mainnet, and the product around it](docs/SOW3/deliverable-3.md) |

**Reviewing?** Start at **[docs/SOW3](docs/SOW3/)** — the most recent engagement,
11.11.2026 to 10.12.2026, which put the contracts on Mainnet. It also carries the
[security report](docs/SOW3/security.md) and the
[organiser interview script](docs/SOW3/interview-script.md).

Each engagement grew the same contracts rather than starting new ones, and both
upgrades were done **in place**: every address in the first engagement's evidence
is still the address, and the fourteen scores earned then were compared before and
after and are unchanged.

The rest of this page is the engineering: how it is put together, how to run it,
and how it is tested.

---

## Deployed contracts

### Deployed contracts (Testnet)

| What | Address |
| :-- | :-- |
| **Event factory** | [`CD5AEMRB35FBZKO24562DRITAY337CMBXGF6HVSUDRKWHE4RKQLE7FCE`](https://stellar.expert/explorer/testnet/contract/CD5AEMRB35FBZKO24562DRITAY337CMBXGF6HVSUDRKWHE4RKQLE7FCE) |
| **Reputation ledger** | [`CDFGVEIJDNCTGN2F6VN47QFDWTGTKJMBNBEETAWGZ5RV7GDYPEOLA3DJ`](https://stellar.expert/explorer/testnet/contract/CDFGVEIJDNCTGN2F6VN47QFDWTGTKJMBNBEETAWGZ5RV7GDYPEOLA3DJ) |
| **Event wasm hash** | `5f5e0ec548c2142f6c64427c666ecef71bfa31589f43cd3e02d82659db7d5d03` |
| **Native XLM SAC** | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

### Deployed contracts (Mainnet)

**Deployed 27.11.2026.** The same three binaries, byte for byte — the hashes below
are the hashes above, which is the whole claim: what has been audited, analysed and
run on Testnet for three engagements is what now holds real XLM.

| What | Address |
| :-- | :-- |
| **Event factory** | [`CCJLDI57GNYKSMP75QTPLUYGJV6VXN2LBT2SEYWVDRLJSBMWWS6E5ZVJ`](https://stellar.expert/explorer/public/contract/CCJLDI57GNYKSMP75QTPLUYGJV6VXN2LBT2SEYWVDRLJSBMWWS6E5ZVJ) |
| **Reputation ledger** | [`CBFOLND667UO3XLHCSBYHGZ4KE45F5BBFTX425I3PPTBVUJJ2SISWS6M`](https://stellar.expert/explorer/public/contract/CBFOLND667UO3XLHCSBYHGZ4KE45F5BBFTX425I3PPTBVUJJ2SISWS6M) |
| **Event wasm hash** | `5f5e0ec548c2142f6c64427c666ecef71bfa31589f43cd3e02d82659db7d5d03` |
| **Native XLM SAC** | `CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA` |

**These tables verify themselves.**
[`scripts/check-wasm-hash.mjs`](scripts/check-wasm-hash.mjs) reads one per network
and asks that network's live factory what it actually deploys, on every push, so a
published hash cannot quietly drift out of date. A mismatch on either fails the
build — and when the deliverable sections were lifted out of this page on
05.12.2026, these tables went with them and CI said so within the minute.

**Testnet is verified on every push; Mainnet wherever a Mainnet RPC is
configured.** Mainnet has no free public endpoint, so on a runner without one the
script says in its output that the Mainnet row was *not* checked, rather than
passing silently.

Every address, what each deployment cost, and how to reproduce it:
**[docs/deployments.md](docs/deployments.md)**.

---

## Tech stack

- **[Next.js 16](https://nextjs.org)** (App Router) + **TypeScript**
- **[Tailwind CSS v4](https://tailwindcss.com)** (class-based dark mode)
- **[Soroban](https://developers.stellar.org/docs/build/smart-contracts) / Rust**
  with `soroban-sdk`, built for `wasm32v1-none` with the `stellar` CLI
- **[@stellar/stellar-sdk](https://github.com/stellar/js-stellar-sdk)** — Horizon
  queries, transaction building & submission
- **[StellarWalletsKit](https://github.com/Creit-Tech/Stellar-Wallets-Kit)** — wallet
  connection & signing across Freighter, xBull, Albedo, Hana and WalletConnect
- **Generated TypeScript bindings** via `stellar contract bindings typescript`,
  committed and checked against the contract source by CI
- **[Vitest](https://vitest.dev)** + jsdom + **[Testing Library](https://testing-library.com)**
  — frontend unit and component tests
- **[lucide-react](https://lucide.dev)** — line icons
- Deployed on **[Vercel](https://vercel.com)** (Root Directory = `web`)

---

## Getting started

### Prerequisites

- **Node.js 24** and npm (pinned in `web/package.json`, matching CI and Vercel)
- A Stellar wallet on the **Test SDF Network / Testnet**. Any of
  **[Freighter](https://www.freighter.app)**, **[xBull](https://xbull.app)**,
  **[Albedo](https://albedo.link)** or **[Hana](https://hanawallet.io)** — xBull and
  Albedo need nothing installed, they open in a pop-up.
- For the contracts only: **Rust** with the `wasm32v1-none` target and the
  **[`stellar` CLI](https://developers.stellar.org/docs/tools/developer-tools/cli/stellar-cli)**.
  You do not need either of these to run the app against the deployed contracts.

### Run the app

```bash
cd web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). It talks to the contracts
already deployed on Testnet, so there is nothing to deploy first.

1. **Connect wallet** (top right) — pick a wallet and approve the connection.
2. Open the wallet menu and hit **Request test XLM** if your account is new.
3. Go to **Create**, set a name, a deposit, a capacity and a forfeit policy, and
   create the event — the factory deploys it and funds its fee pool in one
   transaction.
4. Copy the **invite link** from the screen that follows and open it in another
   browser to reserve a spot as a guest.
5. Copy the **transaction hash** of any action, or open it on **Stellar Expert**,
   to verify it happened.

### Build the contracts

```bash
stellar contract build --locked
cargo test --workspace
```

Deploying your own copy — and why each step is in the order it is — is written
out in **[docs/deployments.md](docs/deployments.md)** under *Reproducing*.

---

## Testing

```bash
cargo test --workspace     # 166 contract tests
cd web && npm run test:run # 432 frontend tests
```

**Contracts — 166 tests.** 109 on the event contract (deposits, phases, capacity,
wrong codes, double check-in, forfeit splitting, the organizer-vanished fallback,
each of the four admission gates and every way they refuse, co-hosts, vouching,
and reclaiming a deposit the organizer never finalised), 23 on the factory
(deployment, fee funding, admin gating, the wasm-hash setter, the two-step admin
hand-over) and 34 on the reputation ledger (the factory gate, scoring in both
directions, the wider record decoded alongside scores written by the older wasm,
broken vouches, `renew` from a stranger, non-admin refusals).

**Frontend — 432 tests.** 254 over pure logic — stroop arithmetic, byte-counted
titles, the day-grouping the event list uses, the funding pre-flight's base-reserve
arithmetic, wallet-error mapping, link building, the wallet-proof challenge, the
network registry and the document keys that keep two networks apart — and 178 that
render components.
The component tests deliberately cover the states that are hard to reach by hand,
because reaching them means making the network fail on cue or owning a wallet
deliberately set to the wrong chain: loading versus empty versus broken, "this
event does not exist" versus "we could not ask", the wrong-network banner, and
both halves of the wallet picker's device-dependent advice.

---

## Network

Mainnet was out of scope for the first two engagements and is **in** scope for the
third. As of 27.11.2026 both networks are live, the app has a registry of two
rather than one compiled in, and which one you get is decided by the hostname you
arrived on — see [*Two networks, one build*](docs/SOW3/deliverable-3.md#two-networks-one-build).

| | `showup.click` | `testnet.showup.click` |
| :-- | :-- | :-- |
| Network | **Mainnet** (`Public Global Stellar Network ; September 2015`) | Testnet (`Test SDF Network ; September 2015`) |
| The deposit | **Real XLM** | Free, and worth nothing anywhere |
| Faucet | None, and the UI never offers one | Friendbot, 10,000 XLM |
| Before you reserve | A confirmation step naming the amount | One tap |

Every hostname that is not in the Mainnet allowlist serves Testnet, so the
failure of a misconfiguration is "this showed Testnet when it should have shown
Mainnet" rather than the reverse.

Non-XLM assets and fee sponsorship remain out of scope on both.

```
Wallet ──connect──▶ Showup ──loadAccount──▶ Horizon (per network)
    │                  │
    │                  └──friendbot?──▶ fund new account (Testnet only)
    │
    └──sign contract XDR──▶ Showup ──Soroban RPC──▶ event contract ──▶ tx hash
```

Balances and the faucet go through Horizon; everything that moves a deposit goes
through a Soroban contract call, signed in the connected wallet and submitted over
Soroban RPC. Either way the returned hash links straight to Stellar Explorer.

### Testnet gets reset, and the evidence outlives it

Stellar wipes Testnet periodically — every ledger, every contract, every
transaction. The first two engagements were graded entirely on Testnet evidence,
and this repository publishes **134 transaction hashes, 17 contract addresses and
34 accounts** as links a reviewer is expected to open. The day after a reset all
of them 404, and nothing about that is our mistake or theirs.

So they are archived, in
**[docs/archive/testnet-transactions.json](docs/archive/testnet-transactions.json)**
— not as screenshots, which prove nothing, but as each transaction's **signed
envelope XDR**. A Stellar transaction's hash is derived from the network
passphrase and the transaction body, so **every published hash can be recomputed
from that file alone**, with no network, no explorer, and no trust in us:

```bash
node scripts/archive-testnet-evidence.mjs --verify
# archived    : 134 transactions
# published   : 134 in the markdown
# ok     every published hash is present in the archive
```

CI runs that on every push, so a hash added to the docs and not archived fails
the build rather than becoming a link that quietly dies later.

**What the archive cannot do is prove inclusion** — that a validator accepted
these transactions is exactly the claim that dies with the network, and saying
otherwise would be the kind of overreach this file exists to avoid. What it does
prove is that each envelope was signed by the keys it names, carries the
operations it claims, and hashes to the value published beside it.

---

## Roadmap

Showup was built as a 30-day [Instawards](https://stellar.org) engagement with the
Stellar Türkiye chapter, in four weeks. Two more followed it, the third closing
on 10.12.2026. This README grows with all three — nothing that shipped ever
disappears from the record.

- [x] **Week 1** · four wallets via StellarWalletsKit, every failure mode in plain
      language, public deployment, GitHub Actions CI on every push
- [x] **Week 2** · on-chain `reputation` contract — a factory-gated show-up score,
      raised on check-in and lowered on a finalised no-show, written in the same
      transaction as the money it describes
- [x] **Week 3** · product pass: the post-create hand-off with invite and check-in
      links and QR codes, honest loading/empty/error states, a measured mobile
      pass, the whole path from a link to a reservation for someone with no wallet,
      a sorted event list, component tests, and these docs
- [x] **Week 4** · one real event with 10+ real attendees, every transaction hash
      recorded, and a demo video of the full flow — 12 reserved, 11 checked in,
      every hash [recorded](docs/SOW1/deliverable-3.md),
      and the flow [on video](https://youtu.be/QaT61imDXkk)

**Second engagement**

- [x] **Admission, enforced on-chain** — four gates fixed at creation and checked
      inside `rsvp`: open, by score, by the organizer's yes, by vouch. Plus co-hosts,
      so an event can be run by more than one wallet. Both contracts upgraded **in
      place**; every address stayed the address.
- [x] **A record worth reading** — the reputation contract grew from one number into
      `shows`, `no_shows`, `vouches_given`, `vouches_broken` and `events_organised`,
      without breaking a single score already in the ledger. Vouching puts a member's
      record behind a newcomer and **costs them** when it is misplaced. Every wallet
      has a page at `/u/<address>` that anybody can open.
- [x] **The product those mechanics need** — gates that say what they want before
      asking for a wallet, names attached to wallets by signature, a conversation per
      event gated on the contract's own guest list, and an explanation of the deposit
      before anybody signs for one.
- [x] **A second run** — a guest list built entirely by vouching: 12 reserved, 10
      checked in, 20 XLM split among them, and two vouchers charged for the people
      they backed. [The record](docs/SOW2/deliverable-3.md).

**Third engagement** — 11.11.2026 to 10.12.2026

- [x] **A deposit nobody can strand** — `reclaim` lets a guest take their own
      deposit back 48 hours after the start time with no organizer and no admin in
      the path, `finalize` was corrected to settle an event that was abandoned *and*
      partly reclaimed, and the organizer's abandonment is recorded on its own
      counter. [Proved on the live chain](docs/SOW3/deliverable-1.md).
- [x] **Bounded amounts and a settlement that refuses rather than guesses** — a
      ceiling fixed at creation, `checked_` arithmetic the whole way through the
      money path, and eight error codes that stopped falling through to "please try
      again".
- [x] **Audit readiness** — 73 Scout findings triaged, twelve fixed including every
      critical, the rest decided in writing; the analysis runs on every contract
      change and [blocks the build](docs/SOW3/deliverable-2.md).
- [x] **An admin no single key can move** — both contracts handed to a 2-of-3
      account, with the handover and the refusals
      [on the chain](docs/SOW3/deliverable-2.md), and
      `/trust` saying in the product what can and cannot be changed.
- [x] **Two networks from one build** — the hostname decides, Mainnet is an
      allowlist of exactly one, and a network with no contracts is not a network.
      [How it fails safe](docs/SOW3/deliverable-3.md#two-networks-one-build).
- [x] **Events in their host's own words** — a description written off-chain,
      authorised against the contract's own host list.
      [What that took](docs/SOW3/deliverable-3.md).
- [x] **Mainnet** — all three contracts deployed 27.11.2026 from the same wasm
      Testnet runs, byte for byte, under an admin no single key can move. CI
      re-reads both networks' addresses from their own factories on every push.
      [The deployment, and what it cost](docs/deployments.md).
- [x] **A wallet for somebody who has never held one** — one tap generates a
      Stellar keypair in the browser, on Testnet only and enforced in the
      library rather than in a screen. [Why it stops there](docs/SOW3/deliverable-3.md).
- [x] **The first event created the way an organiser creates one** — 08.12.2026,
      through the site, from an ordinary single-key wallet with no CLI in it, for
      **0.2193 XLM**. [What it cost and why](docs/SOW3/deliverable-3.md).
- [ ] **An event with a guest list** — attendees staking their own XLM, run to
      settlement, and the demo video of it. The mechanism is live and open to
      anyone; what this waits on is a gathering, not code.

---

## License

MIT
