// Lovable's shared config supplies TanStack Start, React, Tailwind and path aliases.
// Vercel needs Nitro to package the server routes as Vercel Functions. Keep the
// Lovable preview path unchanged; Nitro is enabled only in Vercel builds.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { nitro } from "nitro/vite";

export default defineConfig({
  vite: {
    plugins: process.env.VERCEL ? [nitro()] : [],
  },
});
