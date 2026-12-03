export function Attribution({ className }: { className?: string }) {
  return (
    <p className={className}>
      Data by{" "}
      <a
        className="underline decoration-border underline-offset-4 hover:decoration-foreground"
        href="https://www.coingecko.com/en/api"
      >
        CoinGecko API
      </a>
    </p>
  );
}
