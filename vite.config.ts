import { defineConfig, Plugin } from 'vite';

const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self' https://api.wheretheiss.at",
  "manifest-src 'self'",
  "worker-src 'self'",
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
});
