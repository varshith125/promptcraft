import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { realpathSync } from "node:fs"

// The project can be opened through a linked folder (OneDrive\Desktop\-ai-prompt-manager\CLIENT).
// Always work from the real folder so Vite's dependency cache sees one consistent path.
const realRoot = realpathSync(process.cwd())
process.chdir(realRoot)

export default defineConfig({
  root: realRoot,
  plugins: [
    react(),
    tailwindcss()
  ]
})
