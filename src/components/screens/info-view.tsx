/** A page of plain text with a list of what is in it: help, terms, privacy. */
export function InfoView({
  title,
  intro,
  parts,
  children,
}: {
  title: string;
  intro: React.ReactNode;
  parts: { id: string; title: string; body: React.ReactNode }[];
  /** After the last part. */
  children?: React.ReactNode;
}) {
  return (
    <div className="page grid items-start gap-x-16 gap-y-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <header className="lg:col-span-2">
        <h1 className="page-title">{title}</h1>
        <div className="mt-4 max-w-prose text-muted-foreground">{intro}</div>
      </header>
      <nav aria-label="On this page" className="lg:sticky lg:top-24">
        <ul className="border-l">
          {parts.map(({ id, title }) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="-ml-px block border-l border-transparent py-2 pl-4 text-sm leading-snug text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
              >
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 max-w-prose divide-y">
        {parts.map(({ id, title, body }) => (
          <section key={id} id={id} className="py-8 first:pt-0">
            <h2 className="text-2xl">{title}</h2>
            <div className="mt-3 space-y-3">{body}</div>
          </section>
        ))}
        {children && <div className="py-8">{children}</div>}
      </div>
    </div>
  );
}
