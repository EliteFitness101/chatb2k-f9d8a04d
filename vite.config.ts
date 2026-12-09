// Lovable's shared config supplies TanStack Start, React, Tailwind and path aliases.
// Configure its built-in Nitro integration for Vercel Functions; do not add a
// second Nitro Vite plugin or route the production app through Cloudflare.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  nitro: {
    preset: "vercel",
  },
});
