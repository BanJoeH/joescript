import { index, layout, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  route("login", "routes/login.tsx"),
  route("logout", "routes/logout.tsx"),
  route("api/auth/*", "routes/api.auth.$.tsx"),
  route("export", "routes/export.ts"),
  route("search", "routes/search.ts"),
  layout("routes/app.tsx", [
    index("routes/home.tsx"),
    route("transactions", "routes/transactions.tsx"),
    route("recurring", "routes/recurring.tsx"),
    // The editor opens as a panel over the list.
    route("rules", "routes/rules.tsx", [route(":id", "routes/rules.$id.tsx")]),
    route("settings", "routes/settings.tsx"),
    route("sync", "routes/sync.tsx"),
    route("admin/allowed-emails", "routes/admin.allowed-emails.tsx"),
  ]),
] satisfies RouteConfig;
