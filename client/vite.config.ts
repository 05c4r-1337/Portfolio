import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 5173,
    // `dotnet run` in src/Portfolio.Api listens on 5080.
    proxy: { '/api': 'http://localhost:5080' },
  },
  build: {
    target: 'es2022',
    // Served by ASP.NET Core's static file middleware.
    outDir: '../src/Portfolio.Api/wwwroot',
    emptyOutDir: true,
    chunkSizeWarningLimit: 800, // three.js is most of it
  },
})
