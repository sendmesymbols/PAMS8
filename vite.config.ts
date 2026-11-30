import { fileURLToPath } from 'url';
import { createReadStream, existsSync, stat } from 'fs';
import { dirname, extname, resolve, sep } from 'path';
import { defineConfig, type Plugin } from 'vite';
import dts from 'vite-plugin-dts';
import terser from '@rollup/plugin-terser';
// Collaboration fan-out relay. Build-time tooling, so it lives in tools/ rather
// than in MS/ — MS/ stays purely client-side library code and no server file
// leaks into dist/. Mounting it here is what keeps collaboration free of a second
// process; the alternative is `npm run relay` plus a `collab.relayUrl` setting.
// Delete this import and the plugin entry below to unplug the server side.
import { collabRelayPlugin } from './tools/collabRelay.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Dev-only: serve the Ground Guide's terrain bundle at /terrain-bundle straight from MS/Data/terrain-bundle
// (where the pipeline writes it) unless the requested file exists under public/terrain-bundle. The real bundle is
// ~390k tiles, and Vite indexes everything under public/ (and watches it), which exhausts memory and hangs the
// server; the small synthetic bundle (node tools/terrain-synth.mjs) still goes in public/ as before and wins when
// present. That is decided per request, not once at startup: a server started while a synthetic bundle happened to
// be in public/ used to have no route to the real one at all, even after the synthetic folder was deleted.
function terrainBundleDev(): Plugin {
    const publicDir = resolve(__dirname, 'public/terrain-bundle');
    const outDir = resolve(__dirname, 'MS/Data/terrain-bundle');
    const types: Record<string, string> = {
        '.json': 'application/json', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
    };
    return {
        name: 'pams8-terrain-bundle-dev',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use('/terrain-bundle', (req, res, next) => {
                const rel = decodeURIComponent((req.url ?? '/').split('?')[0]);
                const file = resolve(outDir, '.' + rel);
                if (file !== outDir && !file.startsWith(outDir + sep)) return next();
                // A file of the same name under public/ (the synthetic dev bundle) is left to Vite's own static serving.
                if (existsSync(resolve(publicDir, '.' + rel))) return next();
                stat(file, (err, st) => {
                    if (err || !st.isFile()) return next();   // missing tile = no coverage; the client treats a non-image as such
                    res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
                    res.setHeader('Content-Length', st.size);
                    createReadStream(file).pipe(res);
                });
            });
        },
    };
}

// Dev proxy: give up on a server that does not even accept the connection within `ms`, so a request
// to an unreachable box (the RoadNetwork server on another machine's LAN) fails in a few seconds
// instead of the OS connect timeout (~21 s on Windows), which held the 3D view back at startup.
// Only the connect is timed: a slow answer from a server that is up (a full-country export takes
// ~30 s) is left alone, and a kept-alive socket that is already connected is never timed.
function connectTimeout(ms: number) {
    return (proxy: any) => {
        proxy.on('proxyReq', (proxyReq: any) => {
            const arm = (socket: any) => {
                if (!socket.connecting) return;
                const timer = setTimeout(() => proxyReq.destroy(new Error(`no connection within ${ms} ms`)), ms);
                socket.once('connect', () => clearTimeout(timer));
                socket.once('close', () => clearTimeout(timer));
            };
            // http-proxy emits 'proxyReq' from inside the request's own 'socket' event, so the socket is already there.
            if (proxyReq.socket) arm(proxyReq.socket);
            else proxyReq.once('socket', arm);
        });
    };
}

// `npm run dev`        → serves the harness against the MS/ TypeScript source.
// `npm run dev:dist`   → runs with `--mode dist`; the `@lib` alias is repointed at
//   the built dist/MS/*.min.js so the SAME harness exercises the shipped output
//   (catches terser `_`-property mangling, tree-shaking, missing-export divergences).
export default defineConfig(({ mode }) => {
    const useDist = mode === 'dist';
    return {
    resolve: {
        // Harness library imports use the `@lib/...` specifier; remap it per mode.
        alias: { '@lib': resolve(__dirname, useDist ? 'dist/MS' : 'MS') },
        // dist emits `*.min.js`; allow extensionless `@lib/...` specifiers to resolve it.
        extensions: useDist
            ? ['.min.js', '.mjs', '.js', '.ts', '.json']
            : ['.mjs', '.js', '.ts', '.json'],
    },
    build: {
        target: 'esnext',
        lib: {
            entry: resolve(__dirname, 'MS/Engines/SymbolEngine.ts'),
            formats: ['es'],
        },
        outDir: 'dist/MS',
        emptyOutDir: true,
        rollupOptions: {
            input: [
                resolve(__dirname, 'MS/Engines/SymbolEngine.ts'),
                resolve(__dirname, 'MS/ThirdParty/MilSymbols/UEITypes.ts'),
            ],
            output: {
                preserveModules: true,
                preserveModulesRoot: 'MS',
                entryFileNames: '[name].min.js',
            },
            external: [
                /^@arcgis\//,
            ],
            plugins: [
                terser({
                    compress: {
                        passes: 3,               // Multiple passes over the code for deeper optimization
                        // Strip debug chatter but KEEP console.warn/error — the shipped
                        // library must still be able to report failures to host apps
                        // (drop_console: true silenced those too).
                        pure_funcs: ['console.log', 'console.debug', 'console.info', 'console.trace'],
                        drop_debugger: true,     // Remove debugger statements
                        pure_getters: true,      // Treat getter functions as pure for better optimization
                        unsafe: true,            // Enable potentially unsafe optimizations
                        unsafe_comps: true,      // Optimize comparisons (e.g., 'a' == 'b' can be simplified)
                        unsafe_math: true,       // Perform aggressive math optimizations
                        unsafe_proto: true,      // Optimize prototype chain manipulation
                        unsafe_regexp: true,     // Enable unsafe regex optimizations
                        booleans: true,          // Simplify boolean expressions
                        loops: true,             // Optimize loops aggressively
                        dead_code: true,         // Remove dead code (code that's never executed)
                        keep_fargs: false,       // Remove unused function arguments
                        reduce_vars: true,       // Reduce variable references (for better compression)
                        toplevel: true           // Perform top-level optimizations
                    },
                    mangle: {
                        toplevel: true,          // Mangle top-level variable names (chunk-local, safe)
                        // Property mangling REMOVED. With preserveModules,
                        // @rollup/plugin-terser minifies each chunk with an independent
                        // name table, so `_`-prefixed methods/props shared across modules
                        // (e.g. GeoTools._2PtLen / _vertexAngle / _ptCollectionLen, called
                        // from MainAttack, PhaseLine, …) got DIFFERENT mangled names in the
                        // caller vs the definition → "not a function" at runtime, swallowed by
                        // try/catch + drop_console → symbols silently failed to draw in dist.
                        // Property mangling is incompatible with code-splitting; do not re-add.
                    },
                    format: {
                        comments: false,         // Remove all comments
                        beautify: false,         // Ensure no beautification for compact output
                        max_line_len: 32000,     // Prevent line breaking
                        indent_level: 0          // Remove unnecessary indentation
                    }
                })
            ],
        },
        minify: false, // handled by terser plugin instead
    },
    server: {
        host: "0.0.0.0",
        // Different port per mode so source (:6547) and dist (:6548) can run together.
        // PORT env override lets multiple concurrent dev-tool sessions each get an
        // auto-assigned free port instead of colliding on the fixed default.
        port: Number(process.env.PORT) || (useDist ? 6548 : 6547),
        // Vite's watcher crawls the whole project root. The Ground Guide's terrain bundle is ~390k
        // static tiles and the terrain pipeline's work/ and .venv/ hold GBs of rasters and packages;
        // watching them stalls the server at ~2.5 GB and they are never modules.
        watch: {
            ignored: [
                '**/public/terrain-bundle/**',
                '**/MS/Data/terrain-bundle/**',
                '**/tools/terrain-pipeline/out/**',
                '**/tools/terrain-pipeline/work/**',
                '**/tools/terrain-pipeline/.venv/**',
            ],
        },
        proxy: {
            // Road-network ArcGIS Server (RoadNetwork MapServer + NAServer).
            // A DIFFERENT box from the `/arcgis` basemap server below, so it
            // keeps its own prefix. Same constraints though — no CORS headers
            // and a self-signed cert — hence the same-origin proxy with
            // `secure:false`. The rewrite strips only the `/roadnet` prefix, so
            // `/roadnet/arcgis/rest/...` reaches the server as `/arcgis/rest/...`.
            // GeoCore (this repo's companion routing server, an ArcGIS NAServer with military
            // travel modes). Point roadNetwork.naServerUrl at
            // `/geocore/arcgis/rest/services/roads/NAServer` to use it; GEOCORE_URL picks another host.
            '/geocore': {
                target: process.env.GEOCORE_URL || 'http://localhost:8738',
                changeOrigin: true,
                rewrite: (p) => p.replace(/^\/geocore/, ''),
                configure: connectTimeout(4000),
            },
            // GeoCore's wargame service (a separate program, port 8748): the Wargame board's /wargame/v1/... calls,
            // passed through as they are (the service answers under /wargame/). The run stream is server-sent events.
            '/wargame/': {
                target: process.env.WARGAME_URL || 'http://localhost:8748',
                changeOrigin: true,
                configure: connectTimeout(4000),
            },
            '/roadnet': {
                target: 'https://192.168.0.15:6443',
                changeOrigin: true,
                secure: false,
                rewrite: (p) => p.replace(/^\/roadnet/, ''),
                configure: connectTimeout(4000),
            },
            // Local ArcGIS Server (Pakistan MapServer). It ships no CORS headers
            // and uses a self-signed cert, so the browser cannot fetch it directly.
            // Proxy it same-origin through Vite instead: `secure:false` accepts the
            // self-signed cert, and the `/arcgis` prefix maps 1:1 to the target so
            // no path rewrite is needed. main.ts points the layer at `/arcgis/...`.
            '/arcgis': {
                target: 'https://localhost:6443',
                changeOrigin: true,
                secure: false,
                configure: connectTimeout(4000),
            },
        },
    },
    plugins: [
        collabRelayPlugin(),
        terrainBundleDev(),
        dts({
            entryRoot: 'MS',
            outDir: 'dist/MS',
            tsconfigPath: 'tsconfig.build.json',
        }),
    ],
    };
});


