# CarSarthi client

Run `npm ci` and `npm run dev` from this directory. Vite serves the application on port 3000 and proxies `/api` to the local server on port 8000. For deployment, serve the built client and API on the same origin where possible. The API base defaults to `/api`. For a separate API origin, set the public `VITE_API_BASE_URL` during the client build and configure CORS and session cookies on the server.

Run `npm run build` for the production bundle. The host must rewrite non-API client routes to `index.html`. See the root README for backend setup, seed commands, and integration testing.
