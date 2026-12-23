/** As tall as the window from the start, so that the footer does not jump when
    the page takes the place of its placeholder. */
export default function CheckoutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="min-h-[calc(100dvh-4rem)]">{children}</div>;
}
