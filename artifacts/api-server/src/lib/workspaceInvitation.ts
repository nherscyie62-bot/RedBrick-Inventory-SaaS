import {
  canInviteWorkspaceAccount,
  type AssignableWorkspaceRole,
} from "./workspacePermissions";

type ExistingIdentity = {
  id: string;
  primaryEmailAddress: {
    emailAddress: string;
    verification?: { status: string } | null;
  } | null;
};

export class WorkspaceInvitationError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

type InvitationDependencies = {
  actorRole: string;
  actorEmail: string;
  role: AssignableWorkspaceRole;
  email: string;
  createInvitation: () => Promise<{ id: string }>;
  findUsers: (email: string) => Promise<ExistingIdentity[]>;
  saveProfile: (
    authProviderId: string | null,
    role: AssignableWorkspaceRole,
    accessStatus: "pending" | "active",
  ) => Promise<string>;
  revokeInvitation: (id: string) => Promise<unknown>;
  onRevokeFailure: (error: unknown) => void;
};

/**
 * Only an explicit authorized MALO action grants access. Clerk metadata and
 * the existence of a Clerk account are never authorization on their own.
 */
export async function inviteWorkspaceAccount(deps: InvitationDependencies) {
  if (!canInviteWorkspaceAccount(
    deps.actorRole,
    deps.role,
    deps.actorEmail,
    deps.email,
  )) {
    throw new WorkspaceInvitationError(
      403,
      "You cannot add this role or grant workspace access to your own account",
    );
  }
  let invitationId: string | null = null;
  let authProviderId: string | null = null;

  try {
    const invitation = await deps.createInvitation();
    invitationId = invitation.id;
  } catch (error) {
    const providerError = (error && typeof error === "object" ? error : {}) as {
      status?: number; errors?: Array<{ code?: string }>;
    };
    const codes = providerError.errors?.map((item) => item.code) ?? [];
    if (!codes.includes("form_identifier_exists")) {
      const conflict = codes.some((code) =>
        ["invitation_exists", "resource_already_exists"].includes(code ?? ""),
      );
      throw new WorkspaceInvitationError(
        conflict ? 409 : providerError.status === 422 ? 400 : 502,
        conflict
          ? "An invitation already exists for this email. Open the latest invitation or revoke it before retrying."
          : "The invitation could not be sent. Please try again.",
      );
    }

    let users: ExistingIdentity[];
    try {
      users = await deps.findUsers(deps.email);
    } catch {
      throw new WorkspaceInvitationError(502, "The existing account could not be verified. Please try again.");
    }
    const account = users.length === 1 ? users[0] : undefined;
    const primary = account?.primaryEmailAddress;
    if (!account?.id || !primary || primary.emailAddress.trim().toLowerCase() !== deps.email
      || primary.verification?.status !== "verified") {
      throw new WorkspaceInvitationError(
        409,
        "This Clerk account cannot be linked yet. Use its verified primary sign-in email, then try again.",
      );
    }
    authProviderId = account.id;
  }

  let profileId: string;
  try {
    profileId = await deps.saveProfile(
      authProviderId,
      deps.role,
      authProviderId ? "active" : "pending",
    );
  } catch (error) {
    // Only compensate an invitation created by this request. Never revoke an
    // existing user's identity or another request's invitation after a DB error.
    if (invitationId) {
      try {
        await deps.revokeInvitation(invitationId);
      } catch (revokeError) {
        deps.onRevokeFailure(revokeError);
      }
    }
    if (error instanceof WorkspaceInvitationError) throw error;
    throw new WorkspaceInvitationError(503, "Workspace access could not be saved. Please try again.");
  }
  return {
    id: invitationId ?? profileId,
    email: deps.email,
    status: invitationId ? "pending" : "active",
    role: deps.role,
  };
}
