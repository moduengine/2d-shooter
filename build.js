/**
 * Build script for 2D shooter game
 *
 * Features:
 * - Deterministic transform: converts Math.sqrt -> dSqrt, Math.random -> dRandom
 * - Bundles game code (engine loaded from CDN/localhost)
 * - Source maps for debugging
 *
 * Usage:
 *   node build.js                        # Build once
 *   node build.js --watch                # Watch mode
 *   node build.js --watch --serve        # Watch + dev server (local engine)
 *   node build.js --watch --serve --prod # Watch + prod server (CDN engine)
 */

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

/**
 * Transform code to use deterministic math functions.
 */
function deterministicTransform(code, filename, fullPath) {
    if (filename.includes('node_modules') || fullPath.includes('engine')) {
        return code;
    }

    console.log(`[deterministic] Transforming: ${filename}`);

    const neededImports = new Set();
    const existingImportMatch = code.match(/import\s*\{([^}]+)\}\s*from\s*['"]modu-engine['"]/s);
    const existingImportBlock = existingImportMatch ? existingImportMatch[1] : '';

    const hasDSqrt = /\bdSqrt\b/.test(existingImportBlock);
    const hasDRandom = /\bdRandom\b/.test(existingImportBlock);

    // Transform Math.sqrt(x) -> dSqrt(x)
    code = code.replace(/Math\.sqrt\s*\(/g, () => {
        if (!hasDSqrt) neededImports.add('dSqrt');
        return 'dSqrt(';
    });

    // Transform Math.random() -> dRandom()
    code = code.replace(/Math\.random\s*\(\s*\)/g, () => {
        if (!hasDRandom) neededImports.add('dRandom');
        return 'dRandom()';
    });

    // Add imports if needed
    if (neededImports.size > 0) {
        const imports = Array.from(neededImports).join(', ');
        const engineImportRegex = /import\s*\{([^}]+)\}\s*from\s*['"]modu-engine['"]/s;
        const match = code.match(engineImportRegex);

        if (match) {
            let existingImports = match[1].trim();
            if (existingImports.endsWith(',')) {
                existingImports = existingImports.slice(0, -1);
            }
            const newImports = `${existingImports}, ${imports}`;
            code = code.replace(engineImportRegex, `import { ${newImports} } from 'modu-engine'`);
        } else {
            code = `import { ${imports} } from 'modu-engine';\n` + code;
        }
    }

    return code;
}

const deterministicPlugin = {
    name: 'deterministic',
    setup(build) {
        build.onLoad({ filter: /\.(ts|js)$/ }, async (args) => {
            const source = await fs.promises.readFile(args.path, 'utf8');
            const transformed = deterministicTransform(source, path.basename(args.path), args.path);
            return {
                contents: transformed,
                loader: args.path.endsWith('.ts') ? 'ts' : 'js',
            };
        });
    },
};

// Plugin to map 'modu-engine' imports to the CDN global (window.Modu)
const cdnEnginePlugin = {
    name: 'cdn-engine',
    setup(build) {
        // Resolve 'modu-engine' to a virtual module
        build.onResolve({ filter: /^modu-engine$/ }, () => ({
            path: 'modu-engine',
            namespace: 'cdn-global',
        }));

        // Return a module that re-exports from the global
        build.onLoad({ filter: /.*/, namespace: 'cdn-global' }, () => ({
            contents: 'module.exports = window.Modu;',
            loader: 'js',
        }));
    },
};

const buildOptions = {
    entryPoints: ['src/game.ts'],
    bundle: true,
    outfile: 'dist/game.js',
    format: 'iife',
    globalName: 'ShooterGame',
    sourcemap: true,
    target: 'es2020',
    plugins: [deterministicPlugin, cdnEnginePlugin],
    define: {
        'process.env.NODE_ENV': '"development"',
    },
    logLevel: 'info',
};

async function build() {
    const args = process.argv.slice(2);
    const watch = args.includes('--watch');
    const serve = args.includes('--serve');
    const prod = args.includes('--prod');

    if (!fs.existsSync('dist')) {
        fs.mkdirSync('dist');
    }

    if (watch) {
        const ctx = await esbuild.context(buildOptions);
        await ctx.watch();
        console.log('[build] Watching for changes...');

        if (serve) {
            const http = require('http');
            const indexFile = prod ? '/index.html' : '/index-dev.html';
            const server = http.createServer((req, res) => {
                // Strip query string and serve appropriate file
                const urlPath = req.url.split('?')[0];
                let filePath = urlPath === '/' ? indexFile : urlPath;
                const fullPath = path.join('dist', filePath);
                const ext = path.extname(fullPath);
                const contentTypes = {
                    '.html': 'text/html',
                    '.js': 'text/javascript',
                    '.css': 'text/css',
                    '.map': 'application/json',
                };
                fs.readFile(fullPath, (err, data) => {
                    if (err) {
                        res.writeHead(404);
                        res.end('Not found');
                        return;
                    }
                    res.writeHead(200, { 'Content-Type': contentTypes[ext] || 'text/plain' });
                    res.end(data);
                });
            });
            server.listen(8083, () => {
                console.log(`[build] ${prod ? 'Prod' : 'Dev'} server: http://localhost:8083`);
                if (prod) console.log('[build] Using Modu engine from CDN');
            });
        }
    } else {
        await esbuild.build(buildOptions);
        console.log('[build] Done!');
    }
}

build().catch((err) => {
    console.error(err);
    process.exit(1);
});
