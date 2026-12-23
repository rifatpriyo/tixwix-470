/** Where people do things: their account, hosting, administration, the door. */
export function WorkspaceFrame({
  nav,
  children,
}: {
  nav: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    // As tall as the window from the start, so that the footer does not jump when
    // a page takes the place of its placeholder.
    <div
      data-workspace
      className="mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-(--site-width) gap-x-10 px-4 pb-14 sm:px-8 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)]"
    >
      <div className="lg:pt-10">{nav}</div>
      <div className="@container min-w-0 pt-7 lg:pt-10">{children}</div>
    </div>
  );
}
