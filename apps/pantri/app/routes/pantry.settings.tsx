import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Form } from "react-router";

import { BackHeader } from "~/components/back-header";
import { DeletePantrySheet } from "~/components/delete-pantry-sheet";
import { Initial, PageNotice, SettingsRow, SettingsSection } from "~/components/settings-section";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { pantryPath } from "~/lib/pantry-path";

import type { Route } from "./+types/pantry.settings";

export { action, loader } from "./pantry.settings.server";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Pantry settings · Pantri" }];
}

function inviteInstructions(email: string, pantryName: string) {
  return `You're invited to join “${pantryName}” on Pantri.\n\nSign in with Google as ${email}, then open the app.`;
}

export default function PantrySettings({ loaderData, actionData }: Route.ComponentProps) {
  const { pantry, members, pantryId, currentUserId } = loaderData;
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const activeMembers = members.filter((member) => !member.pending);
  const pendingMembers = members.filter((member) => member.pending);
  const isLastMember = members.length === 1;
  const flash = actionData && "inviteFlash" in actionData ? actionData.inviteFlash : null;

  async function copyInvite(membershipId: string, email: string) {
    try {
      await navigator.clipboard.writeText(inviteInstructions(email, pantry.name));
      setCopiedId(membershipId);
      window.setTimeout(
        () => setCopiedId((current) => (current === membershipId ? null : current)),
        2000,
      );
    } catch {
      setCopiedId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <BackHeader
        back={{ to: pantryPath(pantryId, "shopping"), label: "Menu" }}
        title="Pantry settings"
      />

      {actionData && "error" in actionData && actionData.error ? (
        <PageNotice tone="error">{actionData.error}</PageNotice>
      ) : null}

      {flash ? (
        <PageNotice>
          {flash.status === "joined" ? (
            <>
              <span className="font-medium">{flash.email}</span> added to this pantry.
            </>
          ) : (
            <>
              Invited <span className="font-medium">{flash.email}</span>. Access starts when they
              sign in with Google. No email is sent.
            </>
          )}
        </PageNotice>
      ) : null}

      <SettingsSection title="Name">
        <SettingsRow>
          <Form className="flex w-full items-center gap-2" method="post">
            <input name="intent" type="hidden" value="update" />
            <Input
              aria-label="Pantry name"
              className="flex-1"
              defaultValue={pantry.name}
              name="name"
              required
            />
            <Button className="shrink-0" type="submit" variant="outline">
              Save
            </Button>
          </Form>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        note="No email is sent. People join when they sign in with Google using the address you invited."
        title={`Members · ${activeMembers.length}`}
      >
        {activeMembers.map((member) => {
          const isSelf = member.userId === currentUserId;
          return (
            <SettingsRow key={member.membershipId}>
              <Initial text={member.name || member.email} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">
                  {member.name}
                  {isSelf ? (
                    <span className="font-normal text-muted-foreground"> (you)</span>
                  ) : null}
                </p>
                <p className="truncate text-muted-foreground">{member.email}</p>
              </div>
              <Form method="post">
                <input name="intent" type="hidden" value="remove-member" />
                <input name="membershipId" type="hidden" value={member.membershipId} />
                <Button
                  className="text-destructive hover:text-destructive"
                  disabled={isLastMember}
                  size="sm"
                  title={isLastMember ? "Cannot remove the last member" : undefined}
                  type="submit"
                  variant="ghost"
                >
                  {isSelf ? "Leave" : "Remove"}
                </Button>
              </Form>
            </SettingsRow>
          );
        })}

        {pendingMembers.map((member) => (
          <SettingsRow className="flex-wrap" key={member.membershipId}>
            <Initial text={member.email} />
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">{member.email}</p>
              <p className="text-muted-foreground">Invited, not signed in yet</p>
            </div>
            {/* Own line on a phone, so the address isn't squeezed. */}
            <div className="flex basis-full justify-end gap-1 sm:basis-auto">
              <Button
                onClick={() => copyInvite(member.membershipId, member.email)}
                size="sm"
                type="button"
                variant="ghost"
              >
                {copiedId === member.membershipId ? <Check /> : <Copy />}
                {copiedId === member.membershipId ? "Copied" : "Copy invite"}
              </Button>
              <Form method="post">
                <input name="intent" type="hidden" value="cancel-invite" />
                <input name="membershipId" type="hidden" value={member.membershipId} />
                <Button
                  className="text-destructive hover:text-destructive"
                  size="sm"
                  type="submit"
                  variant="ghost"
                >
                  Cancel
                </Button>
              </Form>
            </div>
          </SettingsRow>
        ))}

        <SettingsRow>
          <Form className="flex w-full items-center gap-2" method="post">
            <input name="intent" type="hidden" value="add-member" />
            <Input
              aria-label="Invite by email"
              autoComplete="email"
              className="flex-1"
              name="email"
              placeholder="Invite by email"
              required
              type="email"
            />
            <Button className="shrink-0" type="submit">
              Invite
            </Button>
          </Form>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Delete">
        <SettingsRow className="flex-col items-stretch py-3 sm:flex-row sm:items-center">
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            Deletes this pantry with its recipes, shopping lists and odd bits. Can't be undone.
          </p>
          <Button
            className="shrink-0 border-destructive/40 text-destructive hover:text-destructive"
            onClick={() => setDeleteOpen(true)}
            type="button"
            variant="outline"
          >
            Delete pantry
          </Button>
        </SettingsRow>
      </SettingsSection>

      <DeletePantrySheet onOpenChange={setDeleteOpen} open={deleteOpen} pantryName={pantry.name} />
    </div>
  );
}
