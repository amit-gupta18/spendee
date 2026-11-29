const path = require("path");

/** @type {import('next').NextConfig} */
module.exports = {
  output: "standalone",
  // ../shared holds APP_NAME and types shared with the server.
  outputFileTracingRoot: path.join(__dirname, ".."),
  experimental: { externalDir: true },
  poweredByHeader: false,
};
