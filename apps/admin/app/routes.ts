import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

// Paths of the reference version, without its "#/" prefix.
export default [
  index("routes/home.tsx"),
  route("login", "routes/login.tsx"),
  route("verification-resent-confirmed", "routes/verification-resent-confirmed.tsx"),
  route("registration", "routes/registration.tsx"),
  route("registration-confirmed", "routes/registration-confirmed.tsx"),
  route("reset-request", "routes/reset-request.tsx"),
  route("reset-password/:id/:token", "routes/reset-password.tsx"),
  route("verify-account/:id/:token", "routes/verify-account.tsx"),
  route("account-confirmed", "routes/account-confirmed.tsx"),
  layout("routes/authenticated.tsx", [
    route("cancellation", "routes/cancellation.tsx"),
    route("media/overview", "routes/media-overview.tsx"),
    route("media/upload", "routes/media-upload.tsx"),
    route("study/overview", "routes/study-overview.tsx"),
    route("study/creation", "routes/study-creation.tsx", { id: "study-creation" }),
    route("study/edit/:id", "routes/study-creation.tsx", { id: "study-edit" }),
    route("practice/overview", "routes/practice-overview.tsx"),
    route("practice/creation", "routes/practice-creation.tsx", { id: "practice-creation" }),
    route("practice/edit/:id", "routes/practice-creation.tsx", { id: "practice-edit" }),
  ]),
] satisfies RouteConfig;
