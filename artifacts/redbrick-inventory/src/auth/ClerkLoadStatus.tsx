import { ClerkFailed, ClerkLoading } from '@clerk/react';

export function ClerkLoadStatus() {
  return (
    <>
      <ClerkLoading>
        <p role="status" className="rounded-xl border border-border bg-card p-5 text-center text-sm text-muted-foreground">
          Loading secure sign-in…
        </p>
      </ClerkLoading>
      <ClerkFailed>
        <section role="alert" className="max-w-md rounded-xl border border-destructive/25 bg-card p-5 text-center">
          <h2 className="text-sm font-bold">Secure sign-in couldn’t load</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Check your connection and try again. If this continues, ask the workspace owner to check the Clerk sign-in configuration.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Try again
          </button>
        </section>
      </ClerkFailed>
    </>
  );
}
