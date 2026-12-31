import { defineConfig, Plugin } from 'vite';

const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://tiles.maps.eox.at https://s3.amazonaws.com",
  "connect-src 'self' blob: data: https://api.wheretheiss.at https://tiles.maps.eox.at https://s3.amazonaws.com https://celestrak.org https://services.swpc.noaa.gov",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

function productionCspPlugin(): Plugin {
  return {
    name: 'sky-radar-prod-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const metaTag = `    <meta http-equiv="Content-Security-Policy" content="${PROD_CSP}" />`;
      return html.replace('<head>', `<head>\n${metaTag}`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [productionCspPlugin()],
  worker: {
    format: 'es',
  },
  build: {
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-core',
              test: /node_modules[\\/]three[\\/](build|src)[\\/]/,
              priority: 20,
            },
            {
              name: 'three-addons',
              test: /node_modules[\\/]three[\\/]examples[\\/]/,
              priority: 15,
            },
            {
              name: 'three-quarks',
              test: /node_modules[\\/]three\.quarks[\\/]/,
              priority: 12,
            },
            {
              name: 'astronomy-engine',
              test: /node_modules[\\/]astronomy-engine[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
