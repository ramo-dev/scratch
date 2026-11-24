/**
 * PM2 process for the Scratch web app.
 *
 * The browser build is served by the Rust backend (`scratch-server`), which also
 * exposes the JSON/SSE API the frontend bridge talks to. Build it with:
 *
 *   npm run build          # frontend -> dist/
 *   npm run server:build   # Rust  -> .build/scratch-server
 *
 * Data (SQLite database + uploaded assets) lives in ./data and is gitignored.
 * Bind 127.0.0.1 so a reverse proxy remains the only public entry point.
 */
module.exports = {
  apps: [
    {
      name: "scratch",
      cwd: "./",
      script: ".build/scratch-server",
      args: [
        "--host", "127.0.0.1",
        "--port", "8788",
        "--dist-dir", "./dist",
        "--data-dir", "./data",
      ].join(" "),
      interpreter: "none",

      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "400M",

      env: {
        NODE_ENV: "production",
        RUST_LOG: "scratch_server=info,tower_http=warn",
        // Set SCRATCH_TOKEN here (and reload) to require a bearer token for
        // /api/invoke, /api/upload and /api/events. Leave unset for LAN-only use.
      },

      error_file: "./logs/error.log",
      out_file: "./logs/output.log",
      merge_logs: true,
      time: true,
    },
  ],
};
