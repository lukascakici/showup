"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { useWallet } from "@/lib/wallet";
import { Button, Chip, Skeleton } from "./ui";
import { useNetwork } from "@/lib/network-context";
import { WalletMenu } from "./WalletMenu";
import { Logo } from "./Logo";

export function TopBar() {
  const { status, openPicker } = useWallet();
  const network = useNetwork();
  const pathname = usePathname();
  const onEvents = pathname === "/" || pathname.startsWith("/e/");

  // Flat and opaque. The header used to be translucent with a 16px backdrop
  // blur — the one place a "liquid glass" treatment was allowed — and that
  // exception was withdrawn. A solid bar over scrolling content also means text
  // never passes under text, which is the practical half of the rule.
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-surface-2">
      {/* `min-w-0` on the left of the row and `shrink-0` on the wallet: the chip
          is a fixed-width mono address, so without this the lockup and the
          Create tab push it off the edge below ~340px instead of giving up
          room. */}
      {/* Tighter below `sm` than it was. Everything to the right of the lockup
          refuses to shrink, so at 360px the row needed 325px of a 320px content
          box; 12px gaps and 16px padding bring it back inside. Unchanged from
          `sm` up. */}
      <div className="mx-auto flex max-w-[1120px] items-center gap-3 px-4 py-3.5 sm:gap-5 sm:px-7 lg:gap-7">
        {/* The lockup is 26px tall, so the home link was a 26px target in a 57px
            bar. It fills the bar's height now; nothing moves.

            `shrink-0`, and this is the fix for a real defect: the lockup was the
            only item in the row that could give, so it gave everything. Measured
            disconnected — the state a first-time visitor is in — it was 36px wide
            at 390px, 6px at 360px and 0px at 320px, while the wordmark kept
            painting at its full width and ran across the Testnet chip. The
            wordmark already hides below 380px by design; what was missing was
            letting it keep its space above that. */}
        <Link
          href="/"
          aria-label="Showup home"
          className="mr-1 flex min-h-11 shrink-0 items-center"
        >
          <Logo />
        </Link>

        {/* Not a status dot and not a colour: green and red belong to
            attendance in this palette, so the word carries this on its own.
            `shrink-0` because the bar gives up room from the left at 280px. */}
        <Chip pill className="shrink-0">
          {network.label}
        </Chip>

        <nav className="hidden items-center gap-5 text-[14.5px] text-muted sm:flex">
          <NavItem href="/" label="Events" active={onEvents} />
        </nav>

        <div className="flex-1" />

        <Clock />

        {/* Hidden below 360px. Four non-shrinking controls need 309px of a 288px
            content box there, and this is the only one of them that is a
            shortcut rather than something the screen depends on: the network
            label is a safety claim, the connect button is the way in, and the
            lockup is the way home. Creating an event is still one tap from the
            home page. */}
        <Link
          href="/create"
          aria-current={pathname === "/create" ? "page" : undefined}
          className={`hidden shrink-0 text-sm transition-colors min-[360px]:inline ${
            pathname === "/create"
              ? "text-accent-soft"
              : "text-foreground hover:text-accent-soft"
          }`}
        >
          <span className="hidden sm:inline">Create event</span>
          <span className="sm:hidden">Create</span>
        </Link>

        {/* Same height and roughly the same width as the button it stands in
            for, so the bar doesn't jump when the kit finally answers whether a
            wallet was already connected. */}
        <div className="shrink-0">
          {status === "restoring" ? (
            <Skeleton className="h-11 w-28 rounded-xl sm:w-36" />
          ) : status === "connected" ? (
            <WalletMenu />
          ) : (
            <Button onClick={openPicker} loading={status === "connecting"}>
              <Wallet className="size-4" />
              <span className="hidden sm:inline">Connect wallet</span>
              <span className="sm:hidden">Connect</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}

function NavItem({
  href,
  label,
  active,
}: {
  href: string;
  label: string;
  active: boolean;
}) {
  return (
    // The active tab is the brighter word, and nothing else. It carried a 5px
    // accent dot beside the label until 25.11.2026 — which is the indicator dot
    // the design rules ban outright, sitting two elements away from a comment
    // congratulating itself for not using one on the network chip. Found by
    // looking at a screenshot rather than at the code.
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`py-1 transition-colors ${
        active ? "text-foreground" : "hover:text-foreground"
      }`}
    >
      {label}
    </Link>
  );
}

/**
 * The reader's own clock, with the offset spelled out.
 *
 * Every time on this site is rendered in the browser's zone, and an event in
 * another city is exactly when that stops being obvious — so the bar says which
 * zone it has been doing the arithmetic in. Mounted-only, because the server has
 * no idea what time it is where you are.
 */
function Clock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  if (!now) return null;

  const offset = -now.getTimezoneOffset() / 60;
  const zone = `GMT${offset >= 0 ? "+" : "−"}${Number.isInteger(offset) ? Math.abs(offset) : Math.abs(offset).toFixed(1)}`;
  const time = now.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  return (
    <span className="hidden font-mono text-[13.5px] text-muted lg:block">
      {time} {zone}
    </span>
  );
}
