import { type RouteConfig, index, route } from "@react-router/dev/routes";

// The participant link of the reference version: /studies/<study-id>.
// The offline app for tablets: /offline (studies on the device) and /offline/studies/<study-id>.
export default [
  index("routes/welcome.tsx"),
  route("studies/:id", "routes/study.tsx"),
  route("offline", "routes/offline.tsx"),
  route("offline/studies/:id", "routes/offline-study.tsx"),
] satisfies RouteConfig;
