import Link from "next/link";

export default function Site({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top"><div className="top-in">
        <Link href="/" className="brand">O-lot Ops</Link>
        <Link className="nav" href="/directory">Directory</Link>
        <Link className="nav" href="/forms">Forms</Link>
        <Link className="nav" href="/resources">Resources</Link>
        <Link className="nav" href="/notices">Notices</Link>
      </div></header>
      <main className="shell">{children}</main>
      <footer className="shell muted" style={{ paddingBlock: 0, fontSize: ".85rem" }}>
        Public information only. <Link href="/admin">Admin</Link>
      </footer>
    </>
  );
}
