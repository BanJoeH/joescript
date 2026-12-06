import { ChevronRight, Star } from "lucide-react";
import { Form } from "react-router";

import { BackHeader } from "~/components/back-header";
import { Link } from "~/components/link";
import { PageNotice, SettingsRow, SettingsSection } from "~/components/settings-section";
import { Button } from "~/components/ui/button";
import { CardListItem } from "~/components/ui/card-list";
import { Input } from "~/components/ui/input";
import { pantryPath } from "~/lib/pantry-path";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/pantries";

export { action, loader } from "./pantries.server";

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Pantries · Pantri" }];
}

export default function PantriesPage({ loaderData, actionData }: Route.ComponentProps) {
  const { pantries, favoritePantryId } = loaderData;

  return (
    <div className="flex flex-col gap-6">
      <BackHeader title="Pantries" />

      {actionData?.error ? <PageNotice tone="error">{actionData.error}</PageNotice> : null}

      {pantries.length > 0 ? (
        <SettingsSection
          note="The starred pantry opens when you start Pantri."
          title="Your pantries"
        >
          {pantries.map((pantry) => {
            const isFavorite = favoritePantryId === pantry.id;
            return (
              <CardListItem className="flex items-stretch" key={pantry.id}>
                <Form className="flex shrink-0" method="post">
                  <input name="intent" type="hidden" value="toggle-favorite" />
                  <input name="pantryId" type="hidden" value={pantry.id} />
                  <Button
                    aria-label={
                      isFavorite
                        ? `Remove ${pantry.name} as favourite`
                        : `Set ${pantry.name} as favourite`
                    }
                    aria-pressed={isFavorite}
                    className="h-full min-h-14 w-12 rounded-none"
                    size="icon"
                    title={isFavorite ? "Remove favourite" : "Set as favourite"}
                    type="submit"
                    variant="ghost"
                  >
                    <Star
                      className={cn(
                        isFavorite ? "fill-primary text-primary" : "text-muted-foreground",
                      )}
                    />
                  </Button>
                </Form>
                <Link
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 pr-4 text-sm hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  to={pantryPath(pantry.id, "shopping")}
                >
                  <span className="min-w-0 flex-1 truncate font-medium">{pantry.name}</span>
                  {isFavorite ? (
                    <span className="shrink-0 text-xs text-muted-foreground">Favourite</span>
                  ) : null}
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </CardListItem>
            );
          })}
        </SettingsSection>
      ) : null}

      <SettingsSection
        note="Invite people from the pantry's settings once it's made."
        title="New pantry"
      >
        <SettingsRow>
          <Form className="flex w-full items-center gap-2" method="post">
            <input name="intent" type="hidden" value="create" />
            <Input
              aria-label="Pantry name"
              autoFocus={pantries.length === 0}
              className="flex-1"
              name="name"
              placeholder="Our pantry"
              required
            />
            <Button className="shrink-0" type="submit">
              Create
            </Button>
          </Form>
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}
