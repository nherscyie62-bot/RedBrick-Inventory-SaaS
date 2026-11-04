export function accessErrorStatus(error: unknown): number | undefined {
  return error && typeof error === "object" && "status" in error && typeof error.status === "number"
    ? error.status : undefined;
}

export function workspaceAccessProblem(error: unknown) {
  const status = accessErrorStatus(error);
  if (status === 401) return {
    title: "Your session needs to be renewed",
    description: "Sign out and sign in again to reconnect your MALO account.",
  };
  if (status === 403) {
    const verificationRequired = error && typeof error === "object" && "data" in error &&
      error.data && typeof error.data === "object" && "error" in error.data &&
      error.data.error === "A verified email address is required";
    return verificationRequired ? {
      title: "Verify your email address",
      description: "Verify your sign-in email with Clerk, then check access again.",
    } : {
      title: "Workspace access is not enabled",
      description: "You are signed in, but this account is not authorized for MALO. Ask the workspace owner to invite this email. If you own the workspace, check that MALO_OWNER_EMAIL on the Railway API service matches your verified sign-in email.",
    };
  }
  return {
    title: "We could not connect to your workspace",
    description: "Your workspace access could not be checked. Try again. If this continues, the owner should check the API service and database connection.",
  };
}
