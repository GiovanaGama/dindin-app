/** Abas que ainda vão ser construídas. */
export function Soon({ title, text }: { title: string; text: string }) {
  return (
    <>
      <header className="hd">
        <h1 className="ttl">{title}</h1>
      </header>
      <main className="main">
        <section className="card dashed">
          <span className="badge b-proj">Em breve</span>
          <p>{text}</p>
        </section>
      </main>
    </>
  );
}
