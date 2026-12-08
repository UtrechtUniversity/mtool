import type { Config } from "@react-router/dev/config";

// Everything runs client-side (clientLoader/clientAction).
export default {
  ssr: false,
} satisfies Config;
