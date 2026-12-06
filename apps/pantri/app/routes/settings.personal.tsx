import { Home, ListChecks, LogOut } from "lucide-react";
import { Form } from "react-router";

import { BackHeader } from "~/components/back-header";
import {
  Initial,
  SettingsLinkRow,
  SettingsRow,
  SettingsSection,
} from "~/components/settings-section";
import { CardListItem } from "~/components/ui/card-list";
import { getPantriEnv } from "~/lib/context.server";
import { pantryPath } from "~/lib/pantry-path";
import { requirePantriService } from "~/services";

import type { Route } from "./+types/settings.personal";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Personal settings · Pantri" }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const { session, pantryId } = await requirePantriService(
    request,
    getPantriEnv(),
    params.pantryId,
  );

  return {
    pantryId,
    user: { name: session.user.name, email: session.user.email },
  };
}

export default function PersonalSettings({ loaderData }: Route.ComponentProps) {
  const { pantryId, user } = loaderData;

  return (
    <div className="flex flex-col gap-6">
      <BackHeader
        back={{ to: pantryPath(pantryId, "shopping"), label: "Menu" }}
        title="Personal settings"
      />

      <SettingsSection note="Pantri uses your Google sign-in." title="Account">
        <SettingsRow>
          <Initial text={user.name || user.email} />
          <div className="min-w-0 flex-1 text-sm">
            {user.name ? <p className="truncate font-medium">{user.name}</p> : null}
            <p className="truncate text-muted-foreground">{user.email}</p>
          </div>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Pantries">
        <SettingsLinkRow
          detail="Name, members, delete"
          icon={ListChecks}
          label="Pantry settings"
          to={pantryPath(pantryId, "settings/pantry")}
        />
        <SettingsLinkRow
          detail="Open or create a pantry"
          icon={Home}
          label="Switch pantry"
          to="/pantries"
        />
      </SettingsSection>

      <SettingsSection title="Session">
        <CardListItem>
          <Form action="/logout" method="post">
            <button
              className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-destructive hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              type="submit"
            >
              <LogOut aria-hidden className="size-4 shrink-0" />
              Sign out
            </button>
          </Form>
        </CardListItem>
      </SettingsSection>
    </div>
  );
}
